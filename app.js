/* Reading Practice PWA - vanilla JS
   Data is stored locally on this device (localStorage).
   Drop your sentences in ./sentences.csv (format: sentence,level)
*/

const STORAGE_KEY = "readingPwaProgressV1";

let SENTENCES = []; // [{ id, text, level }]
let CURRENT = null;

const el = (id) => document.getElementById(id);

function todayKey() {
  const d = new Date();
  // local day boundary
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

// Simple, stable hash for sentence IDs (so edits to ordering don't break tracking).
function hashStr(str) {
  let h = 2166136261; // FNV-1a 32-bit
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { sentences: {}, daily: {} };
    const parsed = JSON.parse(raw);
    if (!parsed.sentences) parsed.sentences = {};
    if (!parsed.daily) parsed.daily = {};
    return parsed;
  } catch {
    return { sentences: {}, daily: {} };
  }
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function ensureSentenceState(state, sid) {
  if (!state.sentences[sid]) state.sentences[sid] = { seen: 0, correct: 0 };
  return state.sentences[sid];
}

function ensureDailyState(state, day) {
  if (!state.daily[day]) state.daily[day] = { shown: 0, correct: 0 };
  return state.daily[day];
}

async function loadSentences() {
  const res = await fetch("./sentences.csv", { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load sentences.csv");
  const text = await res.text();

  // CSV format expected: sentence,level
  // Sentences may contain commas; we treat the last comma-separated token as the level.
  const lines = text
    .replace(/^\uFEFF/, "") // BOM
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l.length > 0);

  const items = [];
  for (const line of lines) {
    // If a line is quoted CSV, this won't fully parse; keep it barebones.
    const parts = line.split(",");
    if (parts.length === 1) continue;

    const levelRaw = parts[parts.length - 1].trim();
    const level = Number(levelRaw);
    const sentence = parts.slice(0, -1).join(",").trim();

    if (!sentence) continue;

    items.push({
      id: hashStr(sentence),
      text: sentence,
      level: Number.isFinite(level) ? level : null
    });
  }

  // de-dupe by id (in case duplicates exist)
  const seen = new Set();
  const deduped = [];
  for (const it of items) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    deduped.push(it);
  }

  return deduped;
}

// Pick a sentence with a bias toward ones seen less often.
function pickNextSentence(state) {
  if (SENTENCES.length === 0) return null;

  const counts = SENTENCES.map(s => ({
    s,
    seen: (state.sentences[s.id]?.seen ?? 0)
  }));

  let minSeen = Infinity;
  for (const c of counts) minSeen = Math.min(minSeen, c.seen);

  // Candidate pool: least seen and near-least seen.
  const pool = counts.filter(c => c.seen <= minSeen + 1).map(c => c.s);

  // 75% pick from pool, 25% from all (keeps it feeling random).
  const roll = Math.random();
  const source = (roll < 0.75) ? pool : SENTENCES;
  const choice = source[Math.floor(Math.random() * source.length)];

  return choice;
}

function updateUI(state) {
  const day = todayKey();
  const daily = ensureDailyState(state, day);

  const allTimeShown = Object.values(state.sentences).reduce((a, v) => a + (v.seen || 0), 0);
  const allTimeCorrect = Object.values(state.sentences).reduce((a, v) => a + (v.correct || 0), 0);

  el("todayShown").textContent = String(daily.shown || 0);
  el("todayCorrect").textContent = String(daily.correct || 0);

  el("allTimeShown").textContent = String(allTimeShown);
  el("allTimeCorrect").textContent = String(allTimeCorrect);
  el("uniqueCount").textContent = String(Object.keys(state.sentences).length);

  // least seen among loaded sentences
  let minSeen = 0;
  if (SENTENCES.length > 0) {
    minSeen = SENTENCES.reduce((m, s) => Math.min(m, state.sentences[s.id]?.seen ?? 0), Infinity);
  }
  el("leastSeen").textContent = String(minSeen === Infinity ? 0 : minSeen);

  if (CURRENT) {
    const ss = ensureSentenceState(state, CURRENT.id);
    el("seenCount").textContent = String(ss.seen || 0);
    el("correctCount").textContent = String(ss.correct || 0);
  }
}

function renderSentenceTable(state) {
  const tbody = el("sentenceTable").querySelector("tbody");
  tbody.innerHTML = "";

  const rows = SENTENCES.map(s => {
    const st = state.sentences[s.id] || { seen: 0, correct: 0 };
    return { text: s.text, seen: st.seen || 0, correct: st.correct || 0 };
  }).sort((a, b) => (a.seen - b.seen) || (a.correct - b.correct) || a.text.localeCompare(b.text));

  for (const r of rows) {
    const tr = document.createElement("tr");
    const tdText = document.createElement("td");
    tdText.textContent = r.text;

    const tdSeen = document.createElement("td");
    tdSeen.textContent = String(r.seen);
    tdSeen.className = "num";

    const tdCorrect = document.createElement("td");
    tdCorrect.textContent = String(r.correct);
    tdCorrect.className = "num";

    tr.appendChild(tdText);
    tr.appendChild(tdSeen);
    tr.appendChild(tdCorrect);
    tbody.appendChild(tr);
  }
}

function renderDailyTable(state) {
  const tbody = el("dailyTable").querySelector("tbody");
  tbody.innerHTML = "";

  const keys = Object.keys(state.daily).sort().reverse().slice(0, 14);
  for (const k of keys) {
    const d = state.daily[k];
    const tr = document.createElement("tr");

    const tdDate = document.createElement("td");
    tdDate.textContent = k;

    const tdShown = document.createElement("td");
    tdShown.textContent = String(d.shown || 0);
    tdShown.className = "num";

    const tdCorrect = document.createElement("td");
    tdCorrect.textContent = String(d.correct || 0);
    tdCorrect.className = "num";

    tr.appendChild(tdDate);
    tr.appendChild(tdShown);
    tr.appendChild(tdCorrect);
    tbody.appendChild(tr);
  }
}

function showSentence(s) {
  CURRENT = s;
  el("sentence").textContent = s ? s.text : "No sentences loaded.";
}

function bumpShown(state) {
  if (!CURRENT) return;
  const ss = ensureSentenceState(state, CURRENT.id);
  ss.seen = (ss.seen || 0) + 1;

  const day = todayKey();
  const ds = ensureDailyState(state, day);
  ds.shown = (ds.shown || 0) + 1;

  saveState(state);
}

function bumpCorrect(state) {
  if (!CURRENT) return;
  const ss = ensureSentenceState(state, CURRENT.id);
  ss.correct = (ss.correct || 0) + 1;

  const day = todayKey();
  const ds = ensureDailyState(state, day);
  ds.correct = (ds.correct || 0) + 1;

  saveState(state);
}

function nextSentence() {
  const state = loadState();
  const next = pickNextSentence(state);
  showSentence(next);
  bumpShown(state);
  updateUI(state);
  // If stats panel is open, keep it fresh.
  if (!el("statsPanel").classList.contains("hidden")) {
    renderSentenceTable(state);
    renderDailyTable(state);
  }
}

function toggleStats() {
  const panel = el("statsPanel");
  const btn = el("btnStats");
  const willShow = panel.classList.contains("hidden");
  panel.classList.toggle("hidden");
  panel.setAttribute("aria-hidden", willShow ? "false" : "true");
  btn.setAttribute("aria-expanded", willShow ? "true" : "false");

  if (willShow) {
    const state = loadState();
    updateUI(state);
    renderSentenceTable(state);
    renderDailyTable(state);
  }
}

function resetProgress() {
  const ok = confirm("Reset all progress on this device?");
  if (!ok) return;
  localStorage.removeItem(STORAGE_KEY);
  nextSentence();
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", async () => {
    try {
      await navigator.serviceWorker.register("./sw.js", { scope: "./" });
    } catch (e) {
      console.warn("SW registration failed:", e);
    }
  });
}

async function init() {
  registerServiceWorker();

  try {
    SENTENCES = await loadSentences();
  } catch (e) {
    console.error(e);
    showSentence(null);
    return;
  }

  el("btnRight").addEventListener("click", () => {
    const state = loadState();
    bumpCorrect(state);
    updateUI(state);
    // auto-advance after correct
    nextSentence();
  });

  el("btnNext").addEventListener("click", () => nextSentence());
  el("btnStats").addEventListener("click", () => toggleStats());
  el("btnReset").addEventListener("click", () => resetProgress());

  // First sentence
  nextSentence();
}

init();
