import { API } from "./config.js";
import { adminHeaders, resetKey } from "./auth.js";

const $ = (id) => document.getElementById(id);
const msg = $("msg");

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

function sel(opts, val) {
  const s = el("select");
  for (const o of opts) s.append(el("option", { value: o, textContent: o, selected: o === val }));
  return s;
}

async function call(path, method, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { "Content-Type": "application/json",
  ...(method === "GET" ? {} : adminHeaders()),
},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) { resetKey(); throw new Error("Kunci admin salah."); }
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(typeof e.detail === "string" ? e.detail : "Input tidak valid.");
  }
  return res.json();
}

async function run(fn, okText) {
  try {
    await fn();
    msg.textContent = okText;
    await load();
  } catch (e) {
    msg.textContent = `Gagal: ${e.message}`;
  }
}

async function load() {
  const data = await call("/gestures", "GET");
  const body = $("tbody");
  body.replaceChildren();

  for (const g of data) {
    const label = el("input", { value: g.label });
    const kat = sel(["huruf", "kata"], g.kategori);
    const teks = el("input", { value: g.teks });
    const stat = sel(["aktif", "nonaktif"], g.status);

    const btnSave = el("button", { textContent: "Simpan" });
    const btnReset = el("button", { textContent: "Reset sampel" });
    const btnDel = el("button", { textContent: "Hapus", className: "danger" });

    btnSave.onclick = () =>
      run(
        () =>
          call(`/gestures/${g.gesture_id}`, "PUT", {
            label: label.value.trim(),
            kategori: kat.value,
            terjemahan: teks.value.trim(),
            status: stat.value,
          }),
        `Gestur "${label.value.trim()}" tersimpan.`
      );

    btnReset.onclick = () => {
      if (!confirm(`Hapus semua sampel gestur "${g.label}"? Gesturnya tetap ada.`)) return;
      run(() => call(`/gestures/${g.gesture_id}/samples`, "DELETE"), "Sampel direset.");
    };

    btnDel.onclick = () => {
      if (!confirm(`Hapus gestur "${g.label}" beserta semua sampelnya?`)) return;
      run(() => call(`/gestures/${g.gesture_id}`, "DELETE"), "Gestur dihapus.");
    };

    body.append(
      el("tr", {},
        el("td", {}, label),
        el("td", {}, kat),
        el("td", {}, teks),
        el("td", {}, stat),
        el("td", { textContent: String(g.jumlah_sampel) }),
        el("td", {}, btnSave, btnReset, btnDel)
      )
    );
  }

  if (data.length === 0) msg.textContent = "Belum ada gestur. Rekam dulu di halaman Latih.";
}

load().catch(() => (msg.textContent = "Gagal memuat. Pastikan backend berjalan."));