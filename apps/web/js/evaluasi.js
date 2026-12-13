import { API } from "./config.js";
import { createTracker } from "./tracker.js";
import { buildFeatureVector } from "./features.js";
import { classify } from "./knn.js";
import { Verifier } from "./verifier.js";

const $ = (id) => document.getElementById(id);
const pct = (a, b) => (b ? (100 * a) / b : 0);
const p95 = (arr) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(0.95 * s.length))];
};

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

function statBox(value, label, cls) {
  const d = el("div", null, "stat");
  d.append(el("b", String(value), cls), el("span", label));
  return d;
}

function makeTable(head, rows) {
  const wrap = el("div", null, "table-wrap");
  const t = document.createElement("table");
  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  head.forEach((h) => hr.append(el("th", h)));
  thead.append(hr);
  const tb = document.createElement("tbody");
  rows.forEach((r) => {
    const tr = document.createElement("tr");
    r.forEach((c) => tr.append(el("td", String(c))));
    tb.append(tr);
  });
  t.append(thead, tb);
  wrap.append(t);
  return wrap;
}

const settings = () => ({
  k: Number($("k").value) || 5,
  maxDist: Number($("maxDist").value) || 2,
});

let dataset = [];

async function loadData() {
  try {
    const res = await fetch(`${API}/dataset`);
    dataset = await res.json();
    const labels = [...new Set(dataset.map((d) => d.label))];
    $("target").replaceChildren(
      ...labels.map((l) => Object.assign(document.createElement("option"), { value: l, textContent: l }))
    );
    $("dataInfo").textContent = `Dataset: ${dataset.length} sampel, ${labels.length} gestur.`;
  } catch {
    $("dataInfo").textContent = "Gagal memuat data. Pastikan backend berjalan.";
  }
}

/* ---------- 1. Uji data tersimpan ---------- */
function runOffline() {
  const { k, maxDist } = settings();
  const frac = (Number($("frac").value) || 30) / 100;
  const out = $("offlineOut");
  out.replaceChildren();

  const byLabel = new Map();
  for (const d of dataset) {
    if (!byLabel.has(d.label)) byLabel.set(d.label, []);
    byLabel.get(d.label).push(d);
  }

  const train = [], test = [];
  for (const items of byLabel.values()) {
    if (items.length < 2) { train.push(...items); continue; }
    const nTest = Math.max(1, Math.round(items.length * frac));
    train.push(...items.slice(0, items.length - nTest));
    test.push(...items.slice(items.length - nTest));
  }
  if (test.length === 0 || new Set(train.map((d) => d.label)).size < 2) {
    out.append(el("p", "Data belum cukup. Rekam minimal 2 gestur dengan banyak sampel.", "hint"));
    return;
  }

  const labels = [...byLabel.keys()];
  const cols = [...labels, "tidak dikenali"];
  const m = {};
  labels.forEach((l) => (m[l] = Object.fromEntries(cols.map((c) => [c, 0]))));

  let correct = 0;
  for (const t of test) {
    const r = classify(t.fitur, train, { k, maxDist });
    const pred = r && r.label ? r.label : "tidak dikenali";
    m[t.label][pred]++;
    if (pred === t.label) correct++;
  }

  const acc = pct(correct, test.length);
  const stats = el("div", null, "stats");
  stats.append(
    statBox(acc.toFixed(1) + "%", "Akurasi (target ≥ 85%)", acc >= 85 ? "ok" : "bad"),
    statBox(test.length, "data uji"),
    statBox(train.length, "data latih")
  );

  const perClass = labels.map((l) => {
    const total = Object.values(m[l]).reduce((a, b) => a + b, 0);
    return [l, total, m[l][l], pct(m[l][l], total).toFixed(1) + "%"];
  });

  const confusions = [];
  for (const a of labels) for (const b of labels) {
    if (a !== b && m[a][b] > 0) confusions.push([`${a} terbaca ${b}`, m[a][b]]);
  }
  confusions.sort((x, y) => y[1] - x[1]);

  out.append(
    stats,
    el("h3", "Akurasi per gestur"),
    makeTable(["Gestur", "Data uji", "Benar", "Akurasi"], perClass),
    el("h3", "Matriks kebingungan (baris = gestur sebenarnya, kolom = hasil terbaca)"),
    makeTable(["", ...cols], labels.map((l) => [l, ...cols.map((c) => m[l][c])]))
  );
  if (confusions.length) {
    out.append(
      el("p", "Paling sering tertukar: " + confusions.slice(0, 3).map(([n, c]) => `${n} (${c}×)`).join(", "), "hint")
    );
  }
}

/* ---------- 2. Uji langsung ---------- */
const verifier = new Verifier({ n: 10, stable: 0.7, minScore: 0.8 });
let tracker = null;
let live, armed, lastT, intervals, procs, timer;

function resetLive() {
  live = { ok: 0, bad: 0, salah: {} };
  armed = true;
  lastT = 0;
  intervals = [];
  procs = [];
  verifier.reset();
  renderLive();
}

function renderLive() {
  const total = live.ok + live.bad;
  const mean = intervals.length ? intervals.reduce((a, b) => a + b, 0) / intervals.length : 0;
  const fps = mean ? 1000 / mean : 0;
  const lat = p95(intervals);
  const proc = p95(procs);

  $("liveStats").replaceChildren(
    statBox(total ? pct(live.ok, total).toFixed(1) + "%" : "-", "Akurasi langsung", total ? (pct(live.ok, total) >= 85 ? "ok" : "bad") : ""),
    statBox(`${live.ok}/${total}`, "benar / percobaan"),
    statBox(fps ? fps.toFixed(1) : "-", "FPS (target ≥ 15)", fps ? (fps >= 15 ? "ok" : "bad") : ""),
    statBox(lat ? lat.toFixed(0) + " ms" : "-", "Selang antar frame, P95", lat ? (lat < 300 ? "ok" : "bad") : ""),
    statBox(proc ? proc.toFixed(1) + " ms" : "-", "Waktu fitur + k-NN, P95")
  );

  const salah = Object.entries(live.salah).sort((a, b) => b[1] - a[1]);
  $("liveSalah").textContent = salah.length
    ? "Salah terbaca: " + salah.map(([n, c]) => `${n} (${c}×)`).join(", ")
    : "";
}

function onFrame(lms, w, h) {
  const now = performance.now();
  if (lastT) {
    intervals.push(now - lastT);
    if (intervals.length > 300) intervals.shift();
  }
  lastT = now;

  if (lms.length === 0) {
    verifier.reset();
    armed = true; // tangan diturunkan, siap percobaan berikutnya
    return;
  }

  const t1 = performance.now();
  const r = classify(buildFeatureVector(lms, w, h), dataset, settings());
  const v = r ? verifier.push(r) : { status: "kosong" };
  procs.push(performance.now() - t1);
  if (procs.length > 300) procs.shift();

  if (v.status === "diterima" && armed) {
    armed = false;
    verifier.reset();
    const target = $("target").value;
    if (v.label === target) {
      live.ok++;
    } else {
      live.bad++;
      const key = `${target} terbaca ${v.label}`;
      live.salah[key] = (live.salah[key] || 0) + 1;
    }
    $("liveStatus").textContent = `Terbaca: ${v.teks}. Turunkan tangan, lalu ulangi.`;
  }
}

$("btnLive").addEventListener("click", async () => {
  if (dataset.length === 0) {
    $("liveStatus").textContent = "Dataset kosong.";
    return;
  }
  $("btnLive").disabled = true;
  try {
    if (!tracker) {
      $("liveStatus").textContent = "Memuat model MediaPipe...";
      tracker = await createTracker({ video: $("video"), canvas: $("overlay"), onFrame });
    }
    await tracker.start();
    $("btnLiveStop").disabled = false;
    $("liveStatus").textContent = "Kamera aktif. Tunjukkan isyarat target.";
    timer = setInterval(renderLive, 500);
  } catch {
    $("btnLive").disabled = false;
    $("liveStatus").textContent = "Gagal: izin kamera ditolak atau kamera tidak tersedia.";
  }
});

$("btnLiveStop").addEventListener("click", () => {
  tracker.stop();
  clearInterval(timer);
  $("btnLive").disabled = false;
  $("btnLiveStop").disabled = true;
});

$("btnReset").addEventListener("click", resetLive);
$("target").addEventListener("change", resetLive);
$("btnOffline").addEventListener("click", runOffline);

resetLive();
loadData();