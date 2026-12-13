// Menerima hasil klasifikasi per frame, menyimpan N frame terakhir,
// dan menerima label hanya bila stabil dan skor rata-ratanya cukup tinggi.
export class Verifier {
  constructor({ n = 10, stable = 0.7, minScore = 0.8 } = {}) {
    this.n = n;
    this.stable = stable;
    this.minScore = minScore;
    this.buf = [];
  }

  reset() {
    this.buf = [];
  }

  push(result) {
    this.buf.push(result);
    if (this.buf.length > this.n) this.buf.shift();
    if (this.buf.length < this.n) return { status: "mengumpulkan" };

    const counts = new Map();
    for (const r of this.buf) {
      if (r.label) counts.set(r.label, (counts.get(r.label) || 0) + 1);
    }
    if (counts.size === 0) return { status: "tidak_dikenali" };

    const [label, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    const frames = this.buf.filter((r) => r.label === label);
    const avgScore = frames.reduce((s, r) => s + r.score, 0) / frames.length;

    if (count / this.n >= this.stable && avgScore >= this.minScore) {
      const last = frames[frames.length - 1];
      return { status: "diterima", label, teks: last.teks, gestureId: last.gestureId, score: avgScore };
    }
    return { status: "belum_stabil" };
  }
}