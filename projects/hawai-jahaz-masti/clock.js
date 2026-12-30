// Narration edits: Viraj is sped up a little, with short comic pauses let in at the crashes.
// story clock v = lead + raw voice time + pauses so far;  film time t = lead + raw / TEMPO + pauses so far
export const TEMPO = 1.18, LEAD = .5, PAUSES = [[28.78, 1.3], [52.2, .9], [71.9, .7], [92.6, .5], [98.55, 1.4]], END = 105.6, TAIL = 2.6;
const V = [0, LEAD], F = [0, LEAD]; let n = 0; for (const [p, d] of [...PAUSES, [END, TAIL]]) { V.push(V.at(-1) + p - n, V.at(-1) + p - n + d); F.push(F.at(-1) + (p - n) / TEMPO, F.at(-1) + (p - n) / TEMPO + d); n = p; }
const map = (a, b, x) => { for (let i = 1; i < a.length; i++) if (x <= a[i]) return b[i - 1] + (x - a[i - 1]) * (b[i] - b[i - 1]) / ((a[i] - a[i - 1]) || 1); return b.at(-1) + x - a.at(-1); };
export const toStory = t => map(F, V, t), toFilm = v => map(V, F, v), DUR = Math.round(F.at(-1) * 30) / 30;
export const rawToFilm = r => { let s = 0; for (const [p, d] of PAUSES) if (r > p) s += d; return LEAD + r / TEMPO + s; };
