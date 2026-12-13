const CONN = [
  [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17],
];

// hands: daftar tangan, tiap tangan berisi 21 titik [x, y, z] (koordinat asli 0-1)
export function drawHands(canvas, hands) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!hands || hands.length === 0) return;

  // Ubah ke piksel dengan rasio video 4:3 supaya bentuk tangan tidak melar
  const pts = hands.map((h) => h.map((p) => [p[0] * 640, p[1] * 480]));
  const all = pts.flat();
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);

  // Satu skala untuk semua tangan, jadi jarak antar tangan tetap seperti aslinya
  const pad = 14;
  const s = Math.min(
    (canvas.width - 2 * pad) / (maxX - minX || 1),
    (canvas.height - 2 * pad) / (maxY - minY || 1)
  );
  const ox = (canvas.width - (maxX - minX) * s) / 2;
  const oy = (canvas.height - (maxY - minY) * s) / 2;
  const P = ([x, y]) => [ox + (x - minX) * s, oy + (y - minY) * s];

  for (const hand of pts) {
    ctx.strokeStyle = "#00FF88";
    ctx.lineWidth = 2;
    for (const [a, b] of CONN) {
      const [x1, y1] = P(hand[a]);
      const [x2, y2] = P(hand[b]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.fillStyle = "#FF3366";
    for (const p of hand) {
      const [x, y] = P(p);
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}