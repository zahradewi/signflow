import { API } from "./config.js";
import { drawHands } from "./preview.js";

const $ = (id) => document.getElementById(id);
let semua = [];

function render() {
  const q = $("cari").value.trim().toLowerCase();
  const kat = $("filter").value;

  const data = semua.filter(
    (g) =>
      g.status === "aktif" &&
      g.jumlah_sampel > 0 &&
      (!kat || g.kategori === kat) &&
      (!q || g.label.toLowerCase().includes(q) || g.teks.toLowerCase().includes(q))
  );

  const grid = $("grid");
  grid.replaceChildren();
  $("info").textContent = `${data.length} isyarat`;

  for (const g of data) {
    const card = document.createElement("div");
    card.className = "card";

    const cv = document.createElement("canvas");
    cv.width = 240;
    cv.height = 180;

    const h = document.createElement("h3");
    h.textContent = g.teks;

    const meta = document.createElement("p");
    meta.className = "meta";
    meta.textContent = `${g.kategori} · label ${g.label}`;

    card.append(cv, h, meta);
    if (g.deskripsi) {
      const d = document.createElement("p");
      d.className = "desc";
      d.textContent = g.deskripsi;
      card.append(d);
    }
    grid.append(card);
    if (g.preview) drawHands(cv, g.preview);
  }
}

async function init() {
  try {
    const res = await fetch(`${API}/gestures`);
    semua = await res.json();
    render();
  } catch {
    $("info").textContent = "Gagal memuat data. Pastikan backend berjalan.";
  }
}

$("cari").addEventListener("input", render);
$("filter").addEventListener("change", render);
init();