import { createTracker } from "./tracker.js";
import { buildFeatureVector } from "./features.js";
import { API } from "./config.js";
import { adminHeaders, resetKey } from "./auth.js";


const $ = (id) => document.getElementById(id);
const video = $("video");
const canvas = $("overlay");
const statusEl = $("status");
const handInfo = $("handInfo");
const countEl = $("count");

let latest = null; // { lms, w, h } frame terbaru yang ada tangannya
let gestureId = null;
let gestureKey = "";
let busy = false;

const setStatus = (msg) => (statusEl.textContent = msg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function countdown() {
  let detik = Number($("timer").value);
  while (detik > 0) {
    $("countdown").textContent = detik;
    setStatus(`Siapkan isyarat... mulai dalam ${detik} detik`);
    await sleep(1000);
    detik--;
  }
  $("countdown").textContent = "";
}

statusEl.textContent = "Memuat model MediaPipe...";
const tracker = await createTracker({
  video,
  canvas,
  onFrame: (lms, w, h) => {
    latest = lms.length ? { lms, w, h } : null;
    handInfo.textContent = `Tangan terdeteksi: ${lms.length}`;
  },
});
setStatus("Model siap. Klik Mulai Kamera.");

async function ensureGesture() {
  const label = $("label").value.trim();
  const kategori = $("kategori").value;
  const terjemahan = $("terjemahan").value.trim() || label;
  if (!label) throw new Error("Label wajib diisi.");

  const key = `${label}|${kategori}|${terjemahan}`;
  if (gestureId && key === gestureKey) return gestureId;

  const res = await fetch(`${API}/gestures`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...adminHeaders() },
    body: JSON.stringify({ label, kategori, terjemahan }),
  });
  if (res.status === 401) { resetKey(); throw new Error("Kunci admin salah."); }
  if (!res.ok) throw new Error("Gagal menyimpan gestur.");
  gestureId = (await res.json()).gesture_id;
  gestureKey = key;
  return gestureId;
}

async function saveSample() {
  if (!latest) return false;
  const gid = await ensureGesture();
  const fitur = buildFeatureVector(latest.lms, latest.w, latest.h);
  const landmarks = latest.lms.map((hand) => hand.map((p) => [p.x, p.y, p.z]));

  const res = await fetch(`${API}/gestures/${gid}/samples`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...adminHeaders() },
    body: JSON.stringify({ landmarks, fitur }),
  });
  if (res.status === 401) { resetKey(); throw new Error("Kunci admin salah."); }
  if (!res.ok) throw new Error("Gagal menyimpan sampel.");
  countEl.textContent = (await res.json()).jumlah_sampel;
  return true;
}

$("btnStart").addEventListener("click", async () => {
  try {
    await tracker.start();
    setStatus("Kamera aktif.");
  } catch (e) {
    setStatus("Gagal: izin kamera ditolak atau kamera tidak tersedia.");
  }
});

$("btnStop").addEventListener("click", () => {
  tracker.stop();
  setStatus("Kamera dihentikan.");
});

$("btnFlip").addEventListener("click", async () => {
  try {
    await tracker.switchCamera();
  } catch (e) {
    setStatus("Gagal mengganti kamera.");
  }
});

navigator.mediaDevices.enumerateDevices().then((devices) => {
  const kamera = devices.filter((d) => d.kind === "videoinput").length;
  if (kamera < 2) $("btnFlip").hidden = true;
});

$("btnOne").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  try {
    await countdown();
    setStatus((await saveSample()) ? "Sampel tersimpan." : "Tidak ada tangan terdeteksi.");
  } catch (e) {
    setStatus(e.message);
  }
  busy = false;
});

$("btnAuto").addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  try {
    await countdown();
    let saved = 0;
    while (saved < 20) {
      setStatus(`Merekam... ${saved}/20 (variasikan posisi tangan sedikit)`);
      if (await saveSample()) saved++;
      await sleep(250);
    }
    setStatus("Selesai: 20 sampel tersimpan.");
  } catch (e) {
    setStatus(e.message);
  }
  busy = false;
});