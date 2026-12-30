import * as T from "three";
import { ExplainerStage } from "/core/runtime/stage.js";
import { clamp, lerp, Easing, spring, smoothstep } from "/core/runtime/motion.js";
import { buildSets, ss } from "./scenes.js";
import { C } from "./models.js";
import REF from "./clock_ref.js";   // story clock: word starts of the reference read the scenes were staged against
import CUES from "./cues.js";       // subtitles + word starts of the narration actually used
import NOW from "./clock_now.js";
import EVENTS from "./events.js";

const LEAD = .6, F = '"Baloo 2", sans-serif', DUR = NOW[NOW.length - 1] + LEAD + 3.6;
// film time -> story clock, piecewise linear between sentence starts, so any narrator can drive the same staging
const warpFrom = (a, b, x) => { if (x <= a[0]) return b[0] + (x - a[0]); for (let i = 1; i < a.length; i++) if (x < a[i]) return lerp(b[i - 1], b[i], (x - a[i - 1]) / (a[i] - a[i - 1])); return b[b.length - 1] + x - a[a.length - 1]; };
const toStory = t => warpFrom(NOW, REF, t - LEAD), toFilm = v => warpFrom(REF, NOW, v) + LEAD;

const st = new ExplainerStage({ id: "hawai-jahaz", title: "हवाई जहाज़ कैसे बनता है", duration: Math.round(DUR * 30) / 30, fps: 30, lang: "hi", bg: "#101820",
  captions: CUES.map(c => ({ start: c[0][1] + LEAD, end: c[c.length - 1][2] + LEAD, text: c.map(w => w[0]).join(" ") })), events: EVENTS.map(([v, sfx, gain]) => ({ t: toFilm(v), sfx, gain })) });
window.TOFILM = toFilm;
await Promise.all([600, 800].flatMap(w => [document.fonts.load(`${w} 60px "Baloo 2"`, "मीरा"), document.fonts.load(`${w} 60px "Baloo 2"`, "37 AB")]));

const R = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(st.W, st.H, false); R.localClippingEnabled = true; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.0;
Object.assign(R.domElement.style, { width: "100%", height: "100%", display: "block" }); st.glContainer.appendChild(R.domElement);
const env = (() => { const c = document.createElement("canvas"); c.width = 512; c.height = 256; const g = c.getContext("2d"), q = g.createLinearGradient(0, 0, 0, 256); [[0, "#cfe3f2"], [.45, "#ffffff"], [.52, "#c9b79c"], [1, "#6b6258"]].forEach(a => q.addColorStop(...a)); g.fillStyle = q; g.fillRect(0, 0, 512, 256); g.fillStyle = "#fff"; g.fillRect(60, 40, 130, 40); g.fillRect(320, 30, 110, 46); const t = new T.CanvasTexture(c); t.mapping = T.EquirectangularReflectionMapping; t.colorSpace = T.SRGBColorSpace; return new T.PMREMGenerator(R).fromEquirectangular(t).texture; })();
const S = buildSets(env), g = st.ctx, W = st.W, H = st.H;

const SHOTS = [[-9, "roof"], [15.4, "flyer"], [28.1, "blue"], [37.8, "fact"], [53.5, "foil"], [64.2, "fuel"], [68.3, "eng"], [83.05, "test"], [96.42, "toff"], [106.9, "roof"]];
const HARD = new Set([53.5, 64.2]);

const txt = (s, x, y, size, o = {}) => st.drawText(s, x, y, { family: F, size, weight: 800, color: "#fff", ...o });
const pop = (v, a, b, f = .3) => clamp((v - a) / f) * clamp((b - v) / f);
// headline: large words, flush left, with a soft local shade behind for contrast
function head(v, a, b, big, small, o = {}) {
  const k = pop(v, a, b); if (k <= 0) return; const e = Easing.easeOutCubic(clamp((v - a) / .55)), x = (o.x ?? 110), y = (o.y ?? 190) + (1 - e) * 26, al = o.align ?? "left", ink = o.ink ?? "#fff", sh = ink === "#fff" ? { shadowBlur: 26, shadowColor: "rgba(8,16,28,.75)" } : {};
  txt(big, x, y, o.size ?? 104, { alpha: k, align: al, color: ink, ...sh }); if (small) txt(small, x, y + (o.gap ?? 66), o.sub ?? 46, { alpha: k * clamp((v - a - .2) / .3), align: al, weight: 600, color: o.tint ?? ink, ...sh });
}
const proj = (p, cam) => { const q = p.clone().project(cam); return [(q.x * .5 + .5) * W, (-q.y * .5 + .5) * H]; };
function dim(a, b, k, col, w = 6) { // dimension line that draws itself
  const x = lerp(a[0], b[0], k), y = lerp(a[1], b[1], k); g.save(); g.strokeStyle = col; g.lineWidth = w; g.lineCap = "round"; g.shadowColor = "rgba(0,0,0,.4)"; g.shadowBlur = 8; g.beginPath(); g.moveTo(...a); g.lineTo(x, y); const n = [-(b[1] - a[1]), b[0] - a[0]], l = Math.hypot(...n) || 1; for (const [px, py] of [a, [x, y]]) { g.moveTo(px - n[0] / l * 20, py - n[1] / l * 20); g.lineTo(px + n[0] / l * 20, py + n[1] / l * 20); } g.stroke(); g.restore();
}
function arrow(x0, y0, x1, y1, k, col, w = 14) { if (k <= 0) return; const x = lerp(x0, x1, k), y = lerp(y0, y1, k), a = Math.atan2(y1 - y0, x1 - x0), h = w * 2.7; g.save(); g.strokeStyle = g.fillStyle = col; g.lineWidth = w; g.lineCap = "round"; g.shadowColor = "rgba(10,30,50,.3)"; g.shadowBlur = 10; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x - Math.cos(a) * h * .8, y - Math.sin(a) * h * .8); g.stroke(); g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.cos(a - .55) * h * 1.25, y - Math.sin(a - .55) * h * 1.25); g.lineTo(x - Math.cos(a + .55) * h * 1.25, y - Math.sin(a + .55) * h * 1.25); g.closePath(); g.fill(); g.restore(); }

const overlay = {
  roof(v) {
    if (v < 60) { head(v, 12.0, 15.2, "हवाई जहाज़", "आख़िर बनता कैसे है?", { x: 1010, y: 300, size: 138, sub: 74, gap: 98, tint: "#FFE29A" }); }
    else head(v, 114.1, 124, "हर बड़ी उड़ान", "एक छोटी कोशिश से शुरू होती है", { x: 110, y: 220, size: 128, sub: 66, gap: 92, tint: "#FFE29A" });
  },
  flyer(v) {
    const { a, b, wa, wb } = S.flyer.anchors, cam = S.flyer.cam, A = proj(a, cam), B = proj(b, cam);
    head(v, 16.9, 18.7, "सन 1903", "राइट ब्रदर्स की पहली उड़ान", { ink: "#3A2A18", y: 200, size: 128, gap: 74 });
    head(v, 20.5, 24.2, "12 सेकंड", null, { ink: "#3A2A18", y: 190, size: 118 });
    if (v > 22.3 && v < 28.4) { const k = Easing.easeOutCubic((v - 22.3) / .9); dim(A, B, k, C.red, 8); txt("37 मीटर", (A[0] + B[0]) / 2, Math.max(A[1], B[1]) + 74, 66, { align: "center", alpha: pop(v, 22.9, 28.4), color: "#fff", shadowBlur: 16, shadowColor: "rgba(70,35,10,.95)" }); }
    if (v > 26.1 && v < 28.4) { const P = proj(wa, cam), Q = proj(wb, cam), k = Easing.easeOutCubic((v - 26.1) / .8); dim([P[0], P[1] - 185], [Q[0], Q[1] - 185], k, "#0C5F8F", 8); txt("60 मीटर से भी ज़्यादा", (P[0] + Q[0]) / 2, P[1] - 215, 76, { align: "center", alpha: pop(v, 26.4, 28.4), color: "#fff", shadowBlur: 18, shadowColor: "rgba(20,50,80,.95)" }); }
  },
  blue(v) {
    head(v, 29.4, 31.3, "लाखों पुर्ज़े", null, { y: 200, size: 128 }); head(v, 32.9, 37.7, "डिज़ाइन", "पहले पूरा जहाज़ कंप्यूटर पर", { y: 190, size: 118, tint: "#BFE6FF" });
    const k = ss(34.2, 35.4, v); if (k > 0) { const cam = S.blue.cam, G = S.blue.group; G.updateMatrixWorld(); const q = n => proj(S.blue.anchors[n].clone().applyMatrix4(G.matrixWorld), cam), a = q("tail"), b = q("nose"); g.globalAlpha = .9; dim([a[0], a[1] + 90], [b[0], b[1] + 90], k, "#FFB45A", 4); g.globalAlpha = 1; txt("लंबाई", (a[0] + b[0]) / 2 + 30, (a[1] + b[1]) / 2 + 152, 42, { align: "center", weight: 600, color: "#FFD9A6", alpha: k }); }
  },
  fact(v) {
    head(v, 38.7, 42.0, "ढाँचा", null, { ink: "#16324F", size: 128 }); head(v, 42.5, 44.9, "विशाल मछली की पसलियाँ", null, { ink: "#16324F", size: 88, y: 170 }); head(v, 46.0, 49.3, "एल्युमिनियम", "या कार्बन फ़ाइबर", { ink: "#16324F", size: 104, y: 180 });
    if (v > 49.7 && v < 51.5) { const p = proj(S.fact.edge, S.fact.cam), k = pop(v, 49.7, 51.5); g.globalAlpha = k; arrow(p[0] - 330, p[1] - 250, p[0] - 14, p[1] - 12, ss(49.7, 50.3, v), C.red, 11); g.globalAlpha = 1; txt("बस कुछ मिलीमीटर", p[0] - 350, p[1] - 285, 76, { align: "center", color: "#16324F", alpha: k }); }
    head(v, 52.0, 53.4, "पंख", null, { ink: "#16324F", size: 140, y: 210 });
  },
  foil(v) {
    const cam = S.foil.cam, show = ss(55.4, 56.6, v), P = (x, y) => proj(new T.Vector3(x, y, .06), cam);
    if (show > 0) S.foil.lanes.forEach((L, i) => { const pts = L.map(q => P(...q)); g.save(); g.lineJoin = "round"; g.lineWidth = 5; const top = L.top; g.strokeStyle = top ? "rgba(255,255,255,.62)" : "rgba(20,86,140,.42)"; const n = Math.floor(pts.length * show); g.beginPath(); pts.slice(0, n).forEach((q, j) => j ? g.lineTo(...q) : g.moveTo(...q)); g.stroke();
      g.fillStyle = top ? "#fff" : "#0F5C93"; for (let d = 0; d < 9; d++) { const j = ((v * 34 + d * 27) % 243); if (j >= n - 2) continue; const a = pts[Math.floor(j)], b = pts[Math.floor(j) + 1], q = [lerp(a[0], b[0], j % 1), lerp(a[1], b[1], j % 1)]; g.beginPath(); g.arc(q[0], q[1], 8, 0, 7); g.fill(); } g.restore(); });
    head(v, 53.9, 56.0, "आकार ही जादू है", null, { ink: "#123B5C", size: 112, y: 190 });
    const dn = ss(57.0, 57.9, v), al = 1; void al; if (dn > 0) { const a = P(2.35, .0), b = P(2.95, -.95); arrow(a[0], a[1], b[0], b[1], dn, "#0F5C93", 18); const c = P(3.3, .45); void c; txt("हवा नीचे", b[0] + 10, b[1] + 66, 58, { align: "center", color: "#0F4470", alpha: clamp(dn * 2 - 1), strokeColor: "rgba(255,255,255,.85)", strokeWidth: 10 }); }
    const up = ss(60.1, 61.2, v); if (up > 0) { const a = P(-.45, .62), b = P(-.45, 1.95 + .04 * Math.sin(v * 4)); arrow(a[0], a[1], b[0], b[1], up, "#F26A12", 30); }
    const lf = spring(v - 63.1, { stiffness: 210, damping: 16 }); if (v > 63.1) { const b = P(-.45, 1.75); txt("लिफ़्ट", b[0] + 70, b[1] + 60, Math.max(20, 150 * lf), { color: "#E85A08", strokeColor: "#fff", strokeWidth: 14 }); }
    else if (up > .6) { const b = P(-.45, 1.75); txt("पंख ऊपर", b[0] + 70, b[1] + 50, 70, { color: "#C94E08", alpha: clamp(up * 2.5 - 1.5), strokeColor: "rgba(255,255,255,.85)", strokeWidth: 10 }); }
  },
  fuel(v) { head(v, 65.4, 68.3, "ईंधन", "पंखों के अंदर", { ink: "#5A3208", size: 140, y: 210, gap: 84, sub: 60 }); },
  eng(v) {
    const q = g.createRadialGradient(300, 180, 0, 300, 180, 900); q.addColorStop(0, 'rgba(10,18,28,.78)'); q.addColorStop(.45, 'rgba(10,18,28,.5)'); q.addColorStop(1, 'rgba(10,18,28,0)'); g.fillStyle = q; g.fillRect(0, 0, W, H);
    head(v, 70.4, 73.4, "इंजन", "जहाज़ का दिल", { size: 140, y: 200, gap: 78, sub: 54, tint: "#FFD29A" });
    head(v, 73.9, 75.6, "ईंधन जलता है", null, { size: 104, y: 180 });
    head(v, 76.0, 78.5, "करीब 1500°C", "धातु को पिघला देने वाली गर्मी", { size: 128, y: 190, gap: 76, tint: "#FFC08A" });
    head(v, 80.4, 83.0, "हवा से ठंडक", "ब्लेड के बारीक छेदों से", { size: 112, y: 190, tint: "#A9E8FF" });
  },
  test(v) {
    head(v, 84.8, 86.5, "इम्तिहान", null, { size: 140, y: 210 });
    const cam = S.test.cam; if (v > 87.2 && v < 95.6) { g.save(); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 4; g.setLineDash([14, 12]); for (const sd of [-1, 1]) { g.beginPath(); for (let i = 1; i <= 12; i++) { const z = i / 12 * 32, q = proj(new T.Vector3(-6, 9 - 1.55 + z * .085, sd * z), cam); i > 1 ? g.lineTo(...q) : g.moveTo(...q); } g.stroke(); } g.restore(); }
    if (v > 88.6 && v < 96.8) { const pc = Math.round(lerp(0, 150, ss(86.6, 91.6, v))), k = pop(v, 88.6, 97); txt(`${pc}%`, 110, 200, 150, { alpha: k, color: pc >= 150 ? "#FFB347" : "#fff", shadowBlur: 24, shadowColor: "rgba(0,0,0,.7)" }); txt("भार", 112, 262, 50, { alpha: k, weight: 600, color: "#C9D6E2" }); }
    // three-second hold
    if (v > 92.45 && v < 95.6) { const u = clamp((v - 92.5) / 2.9), x = W / 2, y = 250, r = 92; g.save(); g.lineWidth = 16; g.strokeStyle = "rgba(255,255,255,.2)"; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.strokeStyle = "#FFB347"; g.lineCap = "round"; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + u * Math.PI * 2); g.stroke(); g.restore(); txt(String(Math.min(3, 1 + Math.floor(u * 3))), x, y + 40, 118, { align: "center" }); }
    if (v > 95.45) { const k = clamp((v - 95.45) / .16), z = lerp(2.4, 1, Easing.easeOutCubic(k)); g.save(); g.translate(W / 2, 300); g.rotate(-.09); g.scale(z, z); g.globalAlpha = k; g.fillStyle = "#1E9E57"; g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 26; g.beginPath(); g.roundRect(-230, -125, 460, 220, 26); g.fill(); g.shadowBlur = 0; g.strokeStyle = "#fff"; g.lineWidth = 9; g.beginPath(); g.roundRect(-212, -107, 424, 184, 18); g.stroke(); txt("पास!", 0, 42, 170, { align: "center" }); g.restore(); }
  },
  toff(v) { head(v, 97.2, 99.3, "उड़ान का दिन", null, { ink: "#fff", size: 118 }); if (v > 101.4 && v < 104.9) { const sp = Math.round(lerp(0, 290, Easing.easeOutQuad((v - 100.3) / 4.4)) / 5) * 5; txt(`${sp}`, 110, 200, 140, { alpha: pop(v, 101.4, 104.9), shadowBlur: 24, shadowColor: "rgba(40,30,20,.7)" }); txt("किमी/घंटा", 112, 262, 48, { weight: 600, alpha: pop(v, 101.4, 104.9), shadowBlur: 16, shadowColor: "rgba(40,30,20,.8)" }); } },
};

function captions(t) {
  const n = t - LEAD, i = CUES.findIndex((c, j) => n >= c[0][1] - .08 && n < (CUES[j + 1]?.[0][1] ?? 1e9) - .08); if (i < 0) return; const c = CUES[i], end = c[c.length - 1][2]; if (n > end + .7) return;
  const size = 58, y = 1000; g.font = `600 ${size}px ${F}`; const sp = g.measureText(" ").width, ws = c.map(w => g.measureText(w[0]).width), tot = ws.reduce((a, b) => a + b, 0) + sp * (c.length - 1); let x = W / 2 - tot / 2;
  const k = clamp((n - c[0][1] + .08) / .14); g.save(); g.globalAlpha = k * .5; const gr = g.createLinearGradient(0, 880, 0, 1080); gr.addColorStop(0, "rgba(6,12,20,0)"); gr.addColorStop(1, "rgba(6,12,20,.95)"); g.globalAlpha = .62; g.fillStyle = gr; g.fillRect(0, 880, W, 200); g.restore();
  c.forEach((w, j) => { txt(w[0], x, y, size, { weight: 600, alpha: k, color: n >= w[1] - .03 && n < (c[j + 1]?.[1] ?? w[2] + .1) - .03 ? "#FFC24A" : "#fff", shadowBlur: 12, shadowColor: "rgba(0,0,0,.85)", role: "caption" }); x += ws[j] + sp; });
}
// chapter change: a sheet of paper sweeps across, led by the paper plane
function sweep(v) { for (const [c] of SHOTS.slice(1)) { if (HARD.has(c)) continue; const p = (v - c + .34) / .68; if (p <= 0 || p >= 1) continue; const e = Easing.easeInOutCubic, L = lerp(-900, W + 900, e(clamp(p / .72))), Q = lerp(-900, W + 900, e(clamp((p - .28) / .72))), sl = 260, quad = (a, b, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(a + sl, 0); g.lineTo(b + sl, 0); g.lineTo(b - sl, H); g.lineTo(a - sl, H); g.closePath(); g.fill(); }; quad(Q - 90, L + 60, C.saffron); quad(Q, L, "#FFF6E4"); g.save(); g.translate(L + 150, H * .5); g.fillStyle = "#fff"; g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 20; for (const [q, col] of [[[[190, 0], [-150, -95], [-95, 0]], "#fff"], [[[190, 0], [-150, 95], [-95, 0]], "#E9DCC2"], [[[190, 0], [-95, 0], [-120, 44]], "#C9B892"]]) { g.fillStyle = col; g.beginPath(); q.forEach((a, i) => i ? g.lineTo(...a) : g.moveTo(...a)); g.closePath(); g.fill(); } g.restore(); } }

st.start(t => {
  const v = toStory(t); let shot = SHOTS[0]; for (const q of SHOTS) if (v >= q[0]) shot = q; const set = S[shot[1]];
  set.update(v); R.toneMappingExposure = shot[1] === "test" ? 1.15 : shot[1] === "fact" ? .86 : shot[1] === "fuel" ? .92 : 1; R.render(set.scene, set.cam);
  overlay[shot[1]](v); captions(t); sweep(v);
  const fade = Math.max(1 - clamp(t / .5), clamp((t - DUR + 1.1) / 1)); if (fade > 0) { g.fillStyle = `rgba(8,10,20,${fade})`; g.fillRect(0, 0, W, H); }
});
