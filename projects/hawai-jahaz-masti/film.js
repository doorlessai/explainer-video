import * as T from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { ExplainerStage } from "/core/runtime/stage.js";
import { clamp, lerp, Easing, spring, createRng, noise2D } from "/core/runtime/motion.js";
import { buildSets, ss } from "./scenes.js";
import { buildPlay } from "./play.js";
import CUES from "./cues.js";
import EVENTS from "./events.js";
import { toStory, toFilm, rawToFilm, DUR } from "./clock.js";

const F = '"Baloo 2", sans-serif';
const st = new ExplainerStage({ id: "hawai-jahaz-masti", title: "मीरा का हवाई जहाज़", duration: DUR, fps: 30, lang: "hi", bg: "#101820",
  captions: CUES.map(c => ({ start: rawToFilm(c[0][1]), end: rawToFilm(c.at(-1)[2]), text: c.map(w => w[0]).join(" ") })), events: EVENTS.map(([v, sfx, gain]) => ({ t: toFilm(v), sfx, gain })) });
window.TOFILM = toFilm;
await Promise.all([600, 800].flatMap(w => [document.fonts.load(`${w} 60px "Baloo 2"`, "मीरा"), document.fonts.load(`${w} 60px "Baloo 2"`, "37 AB")]));

const R = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); R.setSize(st.W, st.H, false); R.localClippingEnabled = true; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.toneMapping = T.NeutralToneMapping;
Object.assign(R.domElement.style, { width: "100%", height: "100%", display: "block" }); st.glContainer.appendChild(R.domElement);
const env = (() => { const c = document.createElement("canvas"); c.width = 512; c.height = 256; const g = c.getContext("2d"), q = g.createLinearGradient(0, 0, 0, 256); [[0, "#cfe3f2"], [.45, "#ffffff"], [.52, "#c9b79c"], [1, "#6b6258"]].forEach(a => q.addColorStop(...a)); g.fillStyle = q; g.fillRect(0, 0, 512, 256); g.fillStyle = "#fff"; g.fillRect(60, 40, 130, 40); g.fillRect(320, 30, 110, 46); const t = new T.CanvasTexture(c); t.mapping = T.EquirectangularReflectionMapping; t.colorSpace = T.SRGBColorSpace; return new T.PMREMGenerator(R).fromEquirectangular(t).texture; })();
const S = { ...buildSets(env), ...buildPlay(env) }, g = st.ctx, W = st.W, H = st.H;

// ---- light and lens: contact shadows, glow, grade ----
const rt = new T.WebGLRenderTarget(W, H, { type: T.HalfFloatType, samples: 4 }), comp = new EffectComposer(R, rt); comp.setPixelRatio(1); comp.setSize(W, H);
const rp = new RenderPass(S.roof.scene, S.roof.cam), ao = new GTAOPass(S.roof.scene, S.roof.cam, W, H), bloom = new UnrealBloomPass(new T.Vector2(W / 2, H / 2), .22, .55, .92);
ao.updateGtaoMaterial({ radius: .5, distanceExponent: 1.5, thickness: 1.2, scale: 1.1, samples: 8 }); ao.blendIntensity = .85;
const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uVig: { value: .2 }, uSat: { value: 1.08 }, uBlur: { value: 0 } }, vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: `varying vec2 vUv;uniform sampler2D tDiffuse;uniform float uVig,uSat,uBlur;void main(){vec2 d=vUv-.5;vec4 c=texture2D(tDiffuse,vUv);if(uBlur>0.){vec3 a=vec3(0.);for(int i=0;i<10;i++)a+=texture2D(tDiffuse,.5+d*(1.-uBlur*float(i)/10.*smoothstep(.12,.6,length(d)))).rgb;c.rgb=a/10.;}float l=dot(c.rgb,vec3(.299,.587,.114));c.rgb=mix(vec3(l),c.rgb,uSat);c.rgb=mix(c.rgb,c.rgb*c.rgb*(3.-2.*c.rgb),.22);c.rgb*=1.-uVig*smoothstep(.35,.95,length(d*vec2(1.,.82))*1.35);gl_FragColor=c;}` });
[rp, ao, bloom, new OutputPass(), grade].forEach(p => comp.addPass(p));
const LOOK = { roof: { ao: .35 }, shop: { ao: .55, e: 1.12 }, field: { ao: .7, e: .95 }, foil: { ao: 0 }, eng: { ao: 0, bl: .5 }, test: { ao: 0, e: 1.2 }, toff: { ao: 0 }, deck: { ao: .25, bl: .4 } };

// story clock -> clock of the sets kept from the first film
const pw = (...k) => v => { for (let i = 1; i < k.length; i++) if (v < k[i][0]) return lerp(k[i - 1][1], k[i][1], clamp((v - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))); return k.at(-1)[1] + (v - k.at(-1)[0]) * .6; };
const r0 = pw([0, .4], [3.55, 4], [6.1, 6.75], [7.1, 7.7], [10.3, 10.7], [16.5, 15.5]), r1 = pw([103.9, 108.2], [107.4, 111.3], [113.5, 117.6]);
const M = { roof: v => v < 50 ? r0(v) : r1(v), foil: pw([36.25, 55.5], [37.2, 56.7], [38.3, 58.2], [38.6, 60.1], [39.8, 61.2], [41.5, 63.12], [42.3, 64]), eng: pw([60.1, 71.6], [61.7, 73.8], [63.6, 76], [65.3, 78.4]), test: pw([83.75, 83.3], [85, 84.6], [88.2, 86.6], [92.2, 91.6], [92.6, 92.5], [95.24, 95.42], [96.7, 96.8]), toff: pw([96.7, 98.5], [98.1, 101], [99.95, 103.1], [101.55, 104.6], [103.9, 107.1]) };
const SHOTS = [[-9, "roof"], [16.5, "shop"], [24.6, "field"], [33.5, "shop"], [36.25, "foil"], [42.3, "shop"], [47, "field"], [56.5, "shop"], [60.1, "eng"], [65.2, "shop"], [67.95, "field"], [75.45, "shop"], [81.6, "field"], [83.75, "test"], [96.7, "toff"], [98.1, "deck"], [99.95, "toff"], [103.9, "roof"]];
const SWEEP = [16.5, 47, 67.95, 103.9], WHIP = [24.6, 33.5, 36.25, 42.3, 56.5, 60.1, 65.2, 75.45, 81.6, 83.75, 96.7];

function roofActing(v) {
  const { girl: G, cam } = S.roof, late = v > 50, go = !late && v > 14.75;
  G.face({ v, kit: late || go, gog: go && v > 15.05 ? 1 : 0, open: late ? (v > 107.5 ? .7 : .12) : v > 3.3 && v < 5.9 ? .55 : v > 6.05 && v < 7 ? .5 : v > 7.8 && v < 10.3 ? .8 : go ? .55 + .35 * Math.abs(Math.sin(v * 7)) : 0, wide: late ? .3 : v > 6 && v < 10.3 ? .8 : go ? .4 : 0, look: !late && v > 10.4 && v < 14.7 ? [.9 * ss(10.6, 11.4, v), .8 * Math.sin(v * 1.1)] : [0, 0], brow: v > 10.4 ? .8 : 0, worry: v > 6.05 && v < 7 ? 1 : 0, wind: late ? .25 : 0 });
  if (late || v <= 10.3) return; const k = go ? spring(v - 14.75) : 0, u = ss(10.3, 14.6, v);
  cam.position.set(lerp(.75, .42, u) - .2 * k, 1.12, lerp(3.35, 2.75, u) - .35 * k); cam.fov = 32; cam.lookAt(-.42, 1.36, 0); cam.updateProjectionMatrix();
  G.head.rotation.z = go ? .06 * Math.sin(v * 12) : .22 * Math.sin((v - 10) * 1.3); G.armR.rotation.z = go ? 2.75 - .5 * Math.abs(Math.sin(v * 8)) : lerp(.3, 2.2, ss(11, 11.6, v)); G.group.position.y = go ? .13 * Math.abs(Math.sin((v - 14.75) * 8)) : 0;
}
const between = (v, a, b) => v >= a && v < b ? 1 : 0;
function render(v, final = true) {
  let n = "roof"; for (const q of SHOTS) if (v >= q[0]) n = q[1]; const set = S[n], L = LOOK[n]; set.update(M[n] ? M[n](v) : v); if (n === "roof") roofActing(v);
  R.toneMappingExposure = L.e ?? 1; rp.scene = ao.scene = set.scene; rp.camera = ao.camera = set.cam; ao.enabled = L.ao > 0 && !(n === "shop" && (v < 24.6 || between(v, 42.2, 47.1))); if (ao.enabled) { const u = ao.gtaoMaterial.uniforms; u.radius.value = L.ao; u.cameraNear.value = set.cam.near; u.cameraFar.value = set.cam.far; }
  let b = 0; if (final) { b = Math.max(0, ...WHIP.map(c => 1 - Math.abs(v - c) / .16)) * .5; if (n === "field") b += .16 * Math.max(ss(28.6, 29, v) * between(v, 28, 29.4), ss(69.4, 69.8, v) * between(v, 69, 71) * (1 - ss(70.6, 71, v)), ss(82.4, 83.6, v)); if (n === "shop") b += .35 * ss(66.8, 67.6, v) * between(v, 66, 68); if (n === "toff") b += .12; }
  bloom.strength = L.bl ?? .2; grade.uniforms.uBlur.value = b; comp.render(); return n;
}

// ---- lettering ----
const NAVY = "#16324F", txt = (s, x, y, size, o = {}) => st.drawText(s, x, y, { family: F, size, weight: 800, color: "#fff", ...o });
const bk = (v, a) => v < a ? 0 : spring(v - a, { stiffness: 330, damping: 17 }), life = (v, a, b) => v < a || v > b ? 0 : bk(v, a) * (v > b - .14 ? (b - v) / .14 : 1);
function word(v, a, b, s, x, y, size, o = {}) { const k = life(v, a, b); if (k <= .01) return; g.save(); g.translate(x, y); g.rotate((o.rot ?? -.05) + .02 * Math.sin(v * 7)); g.scale(k, k); txt(s, 0, 0, size, { align: "center", color: o.col ?? "#FFD43A", strokeColor: o.edge ?? NAVY, strokeWidth: o.w ?? 22 }); g.restore(); }
function boom(v, a, b, s, x, y, r, c1 = "#FFD43A", c2 = "#E8412B", rot = -.08) { const k = life(v, a, b); if (k <= .01) return; g.save(); g.translate(x, y); g.rotate(rot + .03 * Math.sin(v * 20) * Math.exp(-(v - a) * 3)); g.scale(k, k); for (const [q, col] of [[1.16, NAVY], [1.08, "#fff"], [1, c2], [.8, c1]]) { g.fillStyle = col; g.beginPath(); const rr = createRng(5); for (let i = 0; i < 32; i++) { const A = i / 32 * Math.PI * 2, d = r * q * (i % 2 ? .7 : 1 + rr() * .22); g[i ? "lineTo" : "moveTo"](Math.cos(A) * d * 1.5, Math.sin(A) * d * .86); } g.closePath(); g.fill(); } txt(s, 0, r * .17, r * .62, { align: "center", strokeColor: NAVY, strokeWidth: 24 }); g.restore(); }
function badge(v, a, b, n) { const k = life(v, a, b); if (k <= .01) return; g.save(); g.translate(330, 170); g.rotate(-.04); g.scale(k, k); g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 24; g.fillStyle = NAVY; g.beginPath(); g.roundRect(-240, -86, 480, 172, 40); g.fill(); g.shadowBlur = 0; g.fillStyle = "#FFD43A"; g.beginPath(); g.roundRect(-226, -72, 452, 144, 30); g.fill(); txt(`कोशिश ${n}`, 0, 30, 100, { align: "center", color: NAVY }); g.restore(); }
function fails(v) { // running tally, top right
  if (!between(v, 31.2, 81.7) || between(v, 33.5, 47) || between(v, 56.5, 67.95) || v > 75.45 || between(v, 69.35, 70.35)) return; const inK = clamp((v - 31.2) / .2);
  [31.4, 54.6, 75.12].forEach((t0, i) => { const k = bk(v, t0), z = lerp(2.2, 1, clamp(k)); g.save(); g.translate(1610 + i * 105, 100); g.globalAlpha = inK; g.fillStyle = "rgba(16,34,52,.62)"; g.beginPath(); g.arc(0, 0, 43, 0, 7); g.fill(); g.fillStyle = "#fff"; g.globalAlpha = inK * (k > 0 ? 1 : .4); g.rotate(-.35); g.beginPath(); g.moveTo(27, 0); g.lineTo(-22, -20); g.lineTo(-12, 0); g.lineTo(-22, 20); g.closePath(); g.fill(); g.rotate(.35); if (k > 0) { g.scale(z, z); g.strokeStyle = "#FF3B28"; g.lineWidth = 13; g.lineCap = "round"; g.beginPath(); g.moveTo(-24, -24); g.lineTo(24, 24); g.moveTo(24, -24); g.lineTo(-24, 24); g.stroke(); } g.restore(); });
}
function lines(k, v) { if (k <= 0) return; g.save(); g.globalAlpha = k; g.fillStyle = "#fff"; const r = createRng(Math.floor(v * 20) + 7), cx = W / 2, cy = H / 2; for (let i = 0; i < 46; i++) { const a = r() * Math.PI * 2, d = 760 + r() * 260, w = .005 + r() * .01; g.beginPath(); g.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d * .72); g.lineTo(cx + Math.cos(a - w) * 1500, cy + Math.sin(a - w) * 1500); g.lineTo(cx + Math.cos(a + w) * 1500, cy + Math.sin(a + w) * 1500); g.fill(); } g.restore(); }
const proj = (p, cam) => { const q = p.clone().project(cam); return [(q.x * .5 + .5) * W, (-q.y * .5 + .5) * H]; };
function arrow(x0, y0, x1, y1, k, col, w = 14) { if (k <= 0.02) return; const x = lerp(x0, x1, k), y = lerp(y0, y1, k), a = Math.atan2(y1 - y0, x1 - x0), h = w * 2.7; for (const [c, e] of [["#fff", 12], [col, 0]]) { g.save(); g.strokeStyle = g.fillStyle = c; g.lineWidth = w + e; g.lineCap = g.lineJoin = "round"; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x - Math.cos(a) * h * .8, y - Math.sin(a) * h * .8); g.stroke(); g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.cos(a - .55) * h * 1.25, y - Math.sin(a - .55) * h * 1.25); g.lineTo(x - Math.cos(a + .55) * h * 1.25, y - Math.sin(a + .55) * h * 1.25); g.closePath(); g.fill(); if (e) { g.lineWidth = e; g.stroke(); } g.restore(); } }
function speed(v) { if (!between(v, 97.2, 101.4)) return; const sp = Math.round(v < 98.2 ? lerp(0, 100, ss(97.2, 98.2, v)) : v < 99.1 ? lerp(100, 200, ss(98.2, 99.1, v)) : lerp(200, 250, ss(99.1, 99.95, v))), a = q => Math.PI * (.8 + 1.4 * q / 300); g.save(); g.translate(1700 + noise2D(v * 30, 2, 2) * 6, 215 + noise2D(v * 30, 8, 2) * 6); g.scale(.85, .85); g.fillStyle = "rgba(12,22,34,.86)"; g.beginPath(); g.arc(0, 0, 210, 0, 7); g.fill(); g.lineWidth = 22; g.lineCap = "round"; g.strokeStyle = "rgba(255,255,255,.2)"; g.beginPath(); g.arc(0, 0, 170, a(0), a(300)); g.stroke(); g.strokeStyle = sp > 190 ? "#FF5A2E" : "#FFD43A"; g.beginPath(); g.arc(0, 0, 170, a(0), a(Math.max(1, sp))); g.stroke(); txt(String(sp), 0, 40, 150, { align: "center" }); txt("किमी/घंटा", 0, 108, 46, { align: "center", weight: 600, color: "#FFE9B0" }); g.restore(); }

// three snapshots of the crashes, for the "she fell three times" moment
const SNAP = [31.7, 56.2, 73.2].map(v => { render(v, false); const c = document.createElement("canvas"); c.width = 960; c.height = 540; c.getContext("2d").drawImage(R.domElement, 0, 0, 960, 540); return c; });

const overlay = {
  roof(v) {
    boom(v, 6.05, 7.1, "धड़ाम!", 1290, 330, 210); if (between(v, 8, 10.3)) lines(.16, v);
    word(v, 11.1, 14.6, "ये उड़ता", 1330, 350, 190); word(v, 11.6, 14.6, "कैसे है?", 1350, 545, 210, { col: "#fff" }); word(v, 14.85, 16.5, "चलो बनाते हैं!", 1340, 330, 150, { rot: -.07 });
    if (between(v, 104, 107.3)) SNAP.forEach((im, i) => { const a = 104.05 + i * .42; if (v < a) return; const k = clamp((v - a) / .16), z = lerp(1.7, 1, Easing.easeOutCubic(k)), out = ss(106.75, 107.25, v); g.save(); g.globalAlpha = k; g.translate([400, 960, 1520][i] + (i - 1) * out * 1500, [420, 360, 430][i] - (i === 1 ? out * 1000 : 0)); g.rotate([-.09, .03, .1][i]); g.scale(z, z); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 40; g.fillStyle = "#FFFDF5"; g.fillRect(-300, -205, 600, 440); g.shadowBlur = 0; g.drawImage(im, 110, 40, 740, 460, -276, -181, 552, 343); txt(["धड़ाम!", "छपाक!", "गोल-गोल!"][i], 0, 216, 54, { align: "center", color: "#D8352B" }); g.restore(); });
    word(v, 107.55, 130, "हर बड़ी उड़ान", 470, 235, 150, { rot: -.03 }); word(v, 108.4, 130, "एक छोटी सी कोशिश से शुरू होती है", 480, 345, 61, { col: "#fff", rot: -.03, w: 16 });
  },
  shop(v) {
    word(v, 17.25, 19.9, "बॉडी!", 1480, 270, 210); word(v, 22.6, 24.4, "बस कुछ मिलीमीटर!", 1330, 850, 118, { rot: .02 });
    word(v, 33.75, 35.2, "पंख कहाँ?", 470, 270, 190); boom(v, 35.95, 37, "ठक!", 330, 300, 170, "#FFD43A", "#12908C");
    word(v, 44.1, 47, "पंखों में ईंधन!", 1330, 230, 150, { edge: "#7A3A00" });
    word(v, 56.7, 58.6, "धक्का ख़त्म…", 1330, 260, 140, { col: "#fff" }); word(v, 59.6, 60.2, "इंजन!", 480, 270, 220);
    if (between(v, 65.2, 67.95)) { arrow(620, 850, 190, 850, ss(65.5, 66, v), "#FF6A1A", 30); if (v > 65.7) txt("हवा पीछे", 410, 785, 80, { align: "center", strokeColor: NAVY, strokeWidth: 18 }); const k = ss(66.5, 66.9, v); arrow(1290, 260, 1760, 260, k, "#12908C", 30); if (k > .4) txt("जहाज़ आगे", 1530, 180, 88, { align: "center", color: "#FFD43A", strokeColor: NAVY, strokeWidth: 18 }); }
    word(v, 75.6, 77.6, "पूँछ!!", 380, 330, 200); word(v, 80.95, 81.6, "ठक!", 1450, 300, 200);
  },
  foil(v, o) {
    const cam = S.foil.cam, show = ss(55.4, 56.4, o), P = (x, y) => proj(new T.Vector3(x, y, .06), cam);
    if (show > 0) S.foil.lanes.forEach(L => { const pts = L.map(q => P(...q)), top = L.top, n = Math.floor(pts.length * show); g.save(); g.lineJoin = "round"; g.lineWidth = 6; g.strokeStyle = top ? "rgba(255,255,255,.7)" : "rgba(20,86,140,.45)"; g.beginPath(); pts.slice(0, n).forEach((q, j) => j ? g.lineTo(...q) : g.moveTo(...q)); g.stroke(); g.fillStyle = top ? "#fff" : "#0F5C93"; for (let d = 0; d < 9; d++) { const j = (o * 62 + d * 27) % 243; if (j >= n - 2) continue; const a = pts[Math.floor(j)], b = pts[Math.floor(j) + 1]; g.beginPath(); g.arc(lerp(a[0], b[0], j % 1), lerp(a[1], b[1], j % 1), 10, 0, 7); g.fill(); } g.restore(); });
    const dn = ss(57, 57.7, o); if (dn > 0) { const a = P(2.35, 0), b = P(2.95, -.95); arrow(...a, ...b, dn, "#0F5C93", 26); if (dn > .5) txt("हवा नीचे", b[0] - 10, b[1] + 78, 78, { align: "center", color: "#0F5C93", strokeColor: "#fff", strokeWidth: 16 }); }
    const up = ss(60.1, 61, o); if (up > 0) { const b = P(-.45, 1.85 + .05 * Math.sin(v * 8)); arrow(...P(-.45, .62), ...b, up, "#F26A12", 40); if (up > .6 && v < 41.4) txt("पंख ऊपर", b[0] + 80, b[1] + 70, 96, { color: "#E85A08", strokeColor: "#fff", strokeWidth: 18 }); }
    boom(v, 41.45, 42.5, "लिफ़्ट!", 1390, 270, 230, "#FFD43A", "#F26A12");
  },
  eng(v) { word(v, 60.15, 61.55, "हवा अंदर!", 430, 220, 140, { col: "#A9E8FF" }); word(v, 61.7, 63.3, "ईंधन जला!", 440, 220, 150, { col: "#FFB34A" }); word(v, 63.5, 65.3, "1500°C", 470, 260, 250, { col: "#FF7A2A", edge: "#2A0D05" }); },
  field(v) {
    badge(v, 24.7, 28.3, 1); badge(v, 47.05, 48.3, 2); badge(v, 68.0, 69.3, 3); for (const [a, s] of [[25.78, "3"], [26.68, "2"], [27.48, "1"]]) word(v, a, a + .8, s, 1500, 430, 430, { rot: .05 }); word(v, 28.3, 29.1, "उड़ो!", 1330, 330, 260);
    if (between(v, 29.4, 29.95)) txt("…", W / 2 + 90, 250, 200, { align: "center", strokeColor: NAVY, strokeWidth: 20 });
    boom(v, 30.45, 31.6, "धड़ाम!", 1500, 270, 205); word(v, 32.5, 33.5, "हम्म्म…", 1400, 260, 130, { col: "#fff", rot: .05 });
    word(v, 49.9, 51.4, "अरे वाह!", 430, 270, 190); boom(v, 53.42, 54.9, "छपाक!", 470, 300, 215, "#A9EBFF", "#1C86C9"); word(v, 55.2, 56.5, "क्वैक!", 480, 330, 130, { col: "#FFE45C", rot: -.1 });
    lines(Math.max(.5 * ss(28.4, 28.8, v) * between(v, 28, 29.35), .55 * ss(69.35, 69.6, v) * between(v, 69, 70.4), .4 * ss(82.4, 83, v), .5 * between(v, 29.95, 30.45)), v); word(v, 69.4, 70.3, "वूऊऊश!", 1380, 270, 210); word(v, 70.9, 72, "अरे अरे अरे!", 520, 260, 160, { col: "#fff" }); word(v, 73.7, 74.6, "बचाओ!", 460, 280, 180, { col: "#FF8A5A" });
    boom(v, 75.02, 75.55, "धड़ाम!", 1330, 250, 205); word(v, 82.7, 83.75, "बिल्कुल सीधा!", 560, 220, 130);
  },
  test(v, o) {
    word(v, 86.9, 88.6, "ख़तरनाक इम्तिहान!", W / 2, 250, 150, { col: "#FF8A3A" });
    if (o > 86.7 && o < 95.42) { const pc = Math.round(lerp(0, 150, ss(86.6, 91.6, o))), sh = pc > 100 ? noise2D(v * 30, 1, 2) * 9 : 0; txt(`${pc}%`, 110 + sh, 230, 190, { color: pc >= 150 ? "#FF6A3A" : pc > 100 ? "#FFB347" : "#fff", strokeColor: "#0b131c", strokeWidth: 20 }); txt("भार", 118, 305, 62, { strokeColor: "#0b131c", strokeWidth: 12 }); }
    for (const [a, s] of [[92.6, "एक"], [93.52, "दो"], [94.4, "तीन"]]) word(v, a, a + .82, s, W / 2, 400, 250, { rot: 0, col: "#fff" });
    boom(v, 95.24, 96.8, "पास!", W / 2, 260, 240, "#6EE58A", "#12904E"); if (v > 95.24) { const r = createRng(3), u = v - 95.24; for (let i = 0; i < 120; i++) { const a = -Math.PI * (.1 + .8 * r()), q = 700 + r() * 1300, sp = r() - .5; g.save(); g.translate(W / 2 + Math.cos(a) * q * u, 560 + Math.sin(a) * q * u + 900 * u * u); g.rotate(v * 8 * sp + i); g.fillStyle = ["#FFD43A", "#FF5A3A", "#37C6E8", "#fff", "#7BE07B"][i % 5]; g.fillRect(-14, -8, 28, 16 * Math.abs(Math.sin(v * 9 + i))); g.restore(); } }
  },
  toff(v) { lines(between(v, 99.95, 102) * .3, v); speed(v); boom(v, 101.6, 103.7, "उड़ गया!", 400, 240, 210, "#FFD43A", "#F26A12"); },
  deck(v) { lines(.2, v); speed(v); },
};

function captions(t) {
  if (toStory(t) > 107.5) return; // the closing line is already on screen as the title
  const i = CUES.findIndex((c, j) => t >= rawToFilm(c[0][1]) - .06 && t < (CUES[j + 1] ? rawToFilm(CUES[j + 1][0][1]) : 1e9) - .06); if (i < 0) return; const c = CUES[i]; if (t > rawToFilm(c.at(-1)[2]) + .5) return;
  const size = 68, y = 1000; g.font = `800 ${size}px ${F}`; const sp = g.measureText(" ").width, ws = c.map(w => g.measureText(w[0]).width), tot = ws.reduce((a, b) => a + b, 0) + sp * (c.length - 1); let x = W / 2 - tot / 2; const k = clamp((t - rawToFilm(c[0][1]) + .06) / .1);
  g.save(); const gr = g.createLinearGradient(0, 890, 0, 1080); gr.addColorStop(0, "rgba(6,12,20,0)"); gr.addColorStop(1, "rgba(6,12,20,.95)"); g.globalAlpha = .5; g.fillStyle = gr; g.fillRect(0, 890, W, 190); g.restore();
  c.forEach((w, j) => { const on = t >= rawToFilm(w[1]) - .03 && t < (c[j + 1] ? rawToFilm(c[j + 1][1]) : rawToFilm(w[2]) + .1) - .03; txt(w[0], x, y - (on ? 5 : 0), size, { alpha: k, color: on ? "#FFD43A" : "#fff", strokeColor: "rgba(8,16,26,.9)", strokeWidth: 12, role: "caption" }); x += ws[j] + sp; });
}
function sweep(v) { for (const c of SWEEP) { const p = (v - c + .3) / .6; if (p <= 0 || p >= 1) continue; const e = Easing.easeInOutCubic, L = lerp(-900, W + 900, e(clamp(p / .72))), Q = lerp(-900, W + 900, e(clamp((p - .28) / .72))), sl = 260, quad = (a, b, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(a + sl, 0); g.lineTo(b + sl, 0); g.lineTo(b - sl, H); g.lineTo(a - sl, H); g.closePath(); g.fill(); }; quad(Q - 90, L + 60, "#FF7F1E"); quad(Q, L, "#FFF6E4"); g.save(); g.translate(L + 150, H * .5); g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 20; for (const [q, col] of [[[[190, 0], [-150, -95], [-95, 0]], "#fff"], [[[190, 0], [-150, 95], [-95, 0]], "#E9DCC2"], [[[190, 0], [-95, 0], [-120, 44]], "#C9B892"]]) { g.fillStyle = col; g.beginPath(); q.forEach((a, i) => i ? g.lineTo(...a) : g.moveTo(...a)); g.closePath(); g.fill(); } g.restore(); } }

st.start(t => {
  const v = toStory(t), n = render(v); overlay[n](v, M[n] ? M[n](v) : v); fails(v);
  for (const a of [30.45, 53.42, 75.02, 95.24]) if (between(v, a, a + .12)) { g.fillStyle = `rgba(255,255,255,${.75 * (1 - (v - a) / .12)})`; g.fillRect(0, 0, W, H); }
  captions(t); sweep(v); const fade = Math.max(1 - clamp(t / .3), clamp((t - DUR + .8) / .75)); if (fade > 0) { g.fillStyle = `rgba(8,10,20,${fade})`; g.fillRect(0, 0, W, H); }
});
