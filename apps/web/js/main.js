import { createTracker } from "./tracker.js";
import { buildFeatureVector } from "./features.js";
import { classify } from "./knn.js";
import { Verifier } from "./verifier.js";
import { API } from "./config.js";


const CONFIG = { k: 5, maxDist: 2.0 }; // naikkan maxDist bila terlalu sering "tidak dikenali"
const verifier = new Verifier({ n: 10, stable: 0.7, minScore: 0.8 });

const $ = (id) => document.getElementById(id);
const statusEl = $("status");
const hasilEl = $("hasil");
const infoEl = $("info");
const riwayatEl = $("riwayat");

let dataset = [];
let history = [];
let lastAcceptedAt = 0;

async function loadDataset() {
  const res = await fetch(`${API}/dataset`);
  dataset = await res.json();
  const kelas = new Set(dataset.map((d) => d.label)).size;
  statusEl.textContent = `Model siap. Dataset: ${dataset.length} sampel, ${kelas} gestur.`;
}

function onFrame(landmarks, w, h) {
  if (landmarks.length === 0) {
    verifier.reset();
    hasilEl.textContent = "...";
    infoEl.textContent = "Arahkan tangan ke kamera.";
    return;
  }

  const vec = buildFeatureVector(landmarks, w, h);
  const r = classify(vec, dataset, CONFIG);
  if (!r) {
    infoEl.textContent = "Dataset kosong. Rekam gestur dulu di halaman Latih Gestur.";
    return;
  }

  const v = verifier.push(r);
  const dist = r.distance.toFixed(2);

  if (v.status === "diterima") {
    hasilEl.textContent = v.teks;
    infoEl.textContent = `Skor ${v.score.toFixed(2)} | jarak ${dist}`;

    const now = performance.now();
    const last = history[history.length - 1];
    if (v.teks !== last || now - lastAcceptedAt > 1500) {
      history.push(v.teks);
      riwayatEl.textContent = history.join(" ");
      fetch(`${API}/recognitions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gesture_id: v.gestureId, skor: v.score }),
      }).catch(() => {});
    }
    lastAcceptedAt = now;
    verifier.reset();
  } else if (v.status === "tidak_dikenali") {
    hasilEl.textContent = "Isyarat tidak dikenali";
    infoEl.textContent = `Jarak ${dist} (di atas batas ${CONFIG.maxDist}). Coba ulangi isyarat.`;
  } else {
    infoEl.textContent = `Menganalisis... (${v.status.replace("_", " ")}) | jarak ${dist}`;
  }
}

statusEl.textContent = "Memuat model MediaPipe...";
const tracker = await createTracker({ video: $("video"), canvas: $("overlay"), onFrame });
await loadDataset();

$("btnStart").addEventListener("click", async () => {
  try {
    await tracker.start();
    $("btnStart").disabled = true;
    $("btnStop").disabled = false;
  } catch (e) {
    statusEl.textContent = "Gagal: izin kamera ditolak atau kamera tidak tersedia.";
  }
});

$("btnStop").addEventListener("click", () => {
  tracker.stop();
  verifier.reset();
  $("btnStart").disabled = false;
  $("btnStop").disabled = true;
});

$("btnFlip").addEventListener("click", async () => {
  try {
    await tracker.switchCamera();
    verifier.reset();
  } catch (e) {
    statusEl.textContent = "Gagal mengganti kamera.";
  }
});

navigator.mediaDevices.enumerateDevices().then((devices) => {
  const kamera = devices.filter((d) => d.kind === "videoinput").length;
  if (kamera < 2) $("btnFlip").hidden = true;
});

$("btnClear").addEventListener("click", () => {
  history = [];
  riwayatEl.textContent = "";
});