// k-NN dengan jarak Euclidean dan voting tertimbang (bobot = 1/jarak).
// Mengembalikan label = null bila sampel terdekat terlalu jauh (tidak dikenali).
export function classify(vec, dataset, { k = 5, maxDist = 2.0 } = {}) {
  if (dataset.length === 0) return null;

  const dists = dataset.map((d) => {
    let s = 0;
    for (let i = 0; i < vec.length; i++) {
      const diff = vec[i] - d.fitur[i];
      s += diff * diff;
    }
    return { dist: Math.sqrt(s), item: d };
  });
  dists.sort((a, b) => a.dist - b.dist);

  const top = dists.slice(0, k);
  const nearest = top[0].dist;
  if (nearest > maxDist) {
    return { label: null, score: 0, distance: nearest };
  }

  const votes = new Map();
  let total = 0;
  for (const { dist, item } of top) {
    const w = 1 / (dist + 0.05);
    total += w;
    const cur = votes.get(item.gesture_id) || { w: 0, item };
    cur.w += w;
    votes.set(item.gesture_id, cur);
  }

  let best = null;
  for (const v of votes.values()) {
    if (!best || v.w > best.w) best = v;
  }
  return {
    label: best.item.label,
    teks: best.item.teks,
    gestureId: best.item.gesture_id,
    score: best.w / total,
    distance: nearest,
  };
}