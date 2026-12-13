// Normalisasi satu tangan: geser pergelangan (titik 0) ke pusat,
// bagi dengan jarak pergelangan ke pangkal jari tengah (titik 9).
function normalizeHand(lm, w, h) {
  const wx = lm[0].x * w;
  const wy = lm[0].y * h;
  const pts = lm.map((p) => [p.x * w - wx, p.y * h - wy]);
  let scale = Math.hypot(pts[9][0], pts[9][1]);
  if (scale < 1e-6) scale = 1;
  return pts.flatMap(([x, y]) => [x / scale, y / scale]); // 42 nilai
}

// Gabungkan hingga 2 tangan menjadi 84 nilai.
// Tangan diurutkan dari kiri ke kanan di frame; slot kosong diisi 0.
export function buildFeatureVector(landmarks, w, h) {
  const hands = landmarks
    .map((lm) => ({ x: lm[0].x, vec: normalizeHand(lm, w, h) }))
    .sort((a, b) => a.x - b.x);

  const out = new Array(84).fill(0);
  hands.slice(0, 2).forEach((hand, i) => {
    out.splice(i * 42, 42, ...hand.vec);
  });
  return out;
}