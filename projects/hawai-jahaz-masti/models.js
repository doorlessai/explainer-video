// Shared 3D models for "हवाई जहाज़ कैसे बनता है". Units are metres. Aircraft axes: +X nose, +Y up, ±Z wings.
import * as T from "three";
import { clamp, lerp, createRng, noise2D, TAU } from "/core/runtime/motion.js";
const { sin, cos, PI, pow, sqrt, abs, max, min } = Math;
export const C = { cream:"#FFF6E4", saffron:"#FF8A1F", navy:"#16324F", teal:"#0E8C8C", sky:"#9ED4F0", red:"#D9402B" };

export const std = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness:.55, metalness:.08, side:T.DoubleSide, ...o });
export function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c.getContext("2d"); }
export function tex(c, o = {}) { const t = new T.CanvasTexture(c.canvas); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; Object.assign(t, o); return t; }
export function box(w, h, d, mat, x = 0, y = 0, z = 0, parent) { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent?.add(m); return m; }
export function mesh(geo, mat, x = 0, y = 0, z = 0, parent) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); parent?.add(m); return m; }
export function shadows(o, cast = true, recv = true) { o.traverse(m => { if (m.isMesh) { m.castShadow = cast && !m.material.transparent; m.receiveShadow = recv; } }); return o; }

export function loft(n, m, fn) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const p = fn(i / n, j / m); pos.push(p[0], p[1], p[2]); uv.push(p[3] ?? i / n, p[4] ?? j / m);
    if (i < n && j < m) { const k = j * (n + 1) + i; idx.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1); }
  }
  const g = new T.BufferGeometry(); g.setIndex(idx);
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}
export function gridLines(n, m, fn, mat) {
  const pos = [];
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const a = fn(i / n, j / m);
    if (i < n) { const b = fn((i + 1) / n, j / m); pos.push(a[0],a[1],a[2],b[0],b[1],b[2]); }
    if (j < m) { const b = fn(i / n, (j + 1) / m); pos.push(a[0],a[1],a[2],b[0],b[1],b[2]); }
  }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); return new T.LineSegments(g, mat);
}

// ---------- airliner ----------
export const X0 = -34, X1 = 30, R = 3.1, SPAN = 32;
export function section(x) {
  const aft = clamp((-x - 12) / 22), fore = clamp((x - 20) / 10);
  return [1.75 * aft * aft - .75 * fore * fore, R * (1 - .93 * pow(aft, 1.6)) * sqrt(max(1e-5, 1 - pow(fore, 2.2)))];
}
export const hull = (s, t) => { // cosine spacing packs vertices in the nose
  const x = lerp(X0, X1, 1 - pow(1 - s, 1.7)), a = lerp(-PI, PI, t), [y, r] = section(x);
  return [x, y + r * 1.04 * sin(a), r * cos(a), (x - X0) / (X1 - X0), t];
};
export function wingPt(side, s, t, bend = 0, shrink = 1, tMax = 1) {
  t *= tMax; const a = TAU * s, f = (1 - cos(a)) / 2, z = t * SPAN;
  const e = clamp((t - .97) / .03), kink = t < .33 ? lerp(12.5, 7.6, t / .33) : lerp(7.6, 2.1, (t - .33) / .67);
  const chord = kink * sqrt(1 - e * e * .9), lead = 7.2 - 17.5 * t;
  const mid = lead - kink * .5, x = mid + chord * (.5 - f) * shrink;
  const thick = chord * (.115 - .045 * t) * shrink * sin(a) * (1 - .62 * f);
  const tip = clamp((t - .93) / .07);
  return [x, -1.55 + z * .085 + bend * t * t + 1.9 * tip * tip + thick + chord * .02 * sin(f * PI), side * z, f, t];
}
const finPt = (s, t) => { const a = TAU * s, f = (1 - cos(a)) / 2, c = lerp(8.2, 3, t); return [-22.5 - 7.6 * t - c * f, 3 + 9.2 * t, c * .055 * sin(a) * (1 - .5 * f), f, t]; };
const tailPt = side => (s, t) => { const a = TAU * s, f = (1 - cos(a)) / 2, c = lerp(6, 2, t); return [-25.5 - 6 * t - c * f, 2.1 + .8 * t + c * .05 * sin(a) * (1 - .5 * f), side * 10.8 * t, f, t]; };
export const planeSurfaces = { hull, wingL: (s, t) => wingPt(-1, s, t), wingR: (s, t) => wingPt(1, s, t), fin: finPt, tailL: tailPt(-1), tailR: tailPt(1) };

function liveryTexture() {
  const W = 4096, H = 1024, X = x => (x - X0) / (X1 - X0) * W;
  // One flank, centred on y = H/2. The far flank is the same art turned by 180 degrees (x mirrored back) and rolled half a turn.
  const flank = far => {
    const c = canvas(W, H), fx = x => far ? W - X(x) : X(x);
    c.fillStyle = "#FBF8F0"; c.fillRect(0, 0, W, H);
    c.fillStyle = C.navy; c.fillRect(0, H / 2 + 92, W, H * .25 - 88);
    c.fillStyle = C.saffron; c.fillRect(0, H / 2 + 62, W, 22);
    for (let x = -24; x < 23; x += 1.05) {
      if (abs(x - 16.6) < 1 || abs(x + 19) < 1) continue;
      c.fillStyle = "#23394C"; c.beginPath(); c.roundRect(fx(x) - 13, H / 2 - 28, 26, 40, 11); c.fill();
      c.fillStyle = "#7FA9BF"; c.beginPath(); c.roundRect(fx(x) - 9, H / 2 - 24, 18, 14, 6); c.fill();
    }
    c.strokeStyle = "#8A98A3"; c.lineWidth = 4;
    for (const x of [16.6, -19]) { c.beginPath(); c.roundRect(fx(x) - 34, H / 2 - 62, 68, 118, 14); c.stroke(); }
    c.fillStyle = C.navy; c.font = '800 150px "Baloo 2"'; c.textAlign = "center"; c.fillText("मीरा", fx(10.5), H / 2 - 58);
    return c.canvas;
  };
  const c = canvas(W, H), f = canvas(W, H);
  f.translate(W, H); f.rotate(PI); f.drawImage(flank(true), 0, 0);
  c.drawImage(f.canvas, 0, H / 2); c.drawImage(f.canvas, 0, -H / 2);
  c.drawImage(flank(false), 0, H / 4, W, H / 2, 0, H / 4, W, H / 2);
  c.fillStyle = "#14222E"; // flight-deck glass, symmetric about the crown (y = H/4)
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const y = H / 4 + s * (12 + i * 62), xa = X(26.15 - i * .35), xb = X(27.35 - i * .42);
    c.beginPath(); c.moveTo(xa, y); c.lineTo(xb, y); c.lineTo(xb - 10, y + s * 52); c.lineTo(xa - 8, y + s * 52); c.closePath(); c.fill();
  }
  c.strokeStyle = "rgba(60,80,100,.16)"; c.lineWidth = 2;
  for (let x = X0; x < X1; x += 3.4) { c.beginPath(); c.moveTo(X(x), 0); c.lineTo(X(x), H); c.stroke(); }
  return tex(c);
}
let livery;
export function buildFan(r, n, mat, hub) {
  const g = new T.Group();
  const geo = loft(6, 8, (s, t) => { const rr = lerp(r * .28, r, t), tw = lerp(.35, 1.12, t), c = r * lerp(.2, .3, t), k = (s - .5) * c; return [k * cos(tw), rr, k * sin(tw) + .08 * r * t * t]; });
  for (let i = 0; i < n; i++) { const b = new T.Mesh(geo, mat); b.rotation.x = i * TAU / n; g.add(b); }
  const cone = new T.LatheGeometry([[0, .5], [.08, .47], [.17, .34], [.25, .14], [.3, -.12]].map(([a, b]) => new T.Vector2(a * r, b * r)), 28);
  const sp = new T.Mesh(cone, hub); sp.rotation.z = -PI / 2; g.add(sp);
  // spiral mark so rotation reads
  const sw = new T.Mesh(new T.TorusGeometry(r * .13, r * .018, 6, 14, 3.6), std("#fff")); sw.rotation.y = PI / 2; sw.position.x = r * .38; g.add(sw);
  return g;
}
export function buildPlane(o = {}) {
  const g = new T.Group(), out = { group: g, clip: [], fans: [] };
  const clip = o.clip ? [new T.Plane(new T.Vector3(-1, 0, 0), 1e3)] : null; if (clip) out.hullClip = clip[0];
  livery ??= liveryTexture();
  const primer = o.primer;
  const hullMat = out.hullMat = primer ? std("#9DB56A", { roughness: .62, clippingPlanes: clip }) : std("#fff", { map: livery, roughness: .32, metalness: .1, clippingPlanes: clip });
  const wm = out.wingMat = primer ? std("#C6CDD0", { metalness: .45, roughness: .4 }) : std("#D9E0E4", { roughness: .38, metalness: .25 });
  const accent = std(primer ? "#A9BD78" : C.saffron, { roughness: .4 }), dark = std("#22303B"), metal = std("#CBD3D8", { metalness: .75, roughness: .25 });
  if (!o.noHull) { out.hull = mesh(loft(110, 56, hull), hullMat, 0, 0, 0, g);
    const bellyFn = (s, t) => { const x = lerp(-9, 11, s), k = sqrt(max(0, 1 - pow((x - 1) / 10, 4))), a = lerp(PI, TAU, t); return [x, -1.3 + 2.35 * k * sin(a), 3.35 * k * cos(a)]; };
    out.belly = mesh(loft(24, 16, bellyFn), primer ? hullMat : std(C.navy, { roughness: .35 }), 0, 0, 0, g); }
  out.fin = mesh(loft(28, 8, finPt), accent, 0, 0, 0, g);
  if (!primer) { // paper-plane mark on the fin
    for (const s of [-1, 1]) { const m = paperPlane(3.6); m.position.set(-29.2, 8.3, s * .2); m.rotation.set(0, 0, .35); m.scale.z = .02; g.add(m); }
  }
  out.tails = [-1, 1].map(s => mesh(loft(24, 6, tailPt(s)), wm, 0, 0, 0, g));
  out.wings = [-1, 1].map(side => {
    const w = new T.Group(); g.add(w); w.side = side;
    w.skin = mesh(loft(36, 44, (s, t) => wingPt(side, s, t)), wm, 0, 0, 0, w);
    const tip = mesh(loft(24, 6, (s, t) => { const p = wingPt(side, s, .945 + t * .055); return p; }), accent, 0, .012, 0, w); w.tip = tip;
    const e = new T.Group(); w.add(e); w.engine = e;
    if (!o.noEngines) {
      const prof = [[1.45, 2.7], [1.72, 2.95], [1.9, 2.5], [1.98, 1], [1.88, -1.2], [1.5, -2.9], [1.36, -2.8], [1.5, 0], [1.42, 1.6], [1.45, 2.7]].map(p => new T.Vector2(...p));
      const n = mesh(new T.LatheGeometry(prof, 40), primer ? metal : std("#F5F3EC", { roughness: .3 }), 0, 0, 0, e); n.rotation.z = -PI / 2;
      const lip = mesh(new T.TorusGeometry(1.68, .17, 10, 40), metal, 2.72, 0, 0, e); lip.rotation.y = PI / 2;
      const band = mesh(new T.CylinderGeometry(1.965, 1.975, .5, 40, 1, true), accent, .4, 0, 0, e); band.rotation.z = -PI / 2; band.scale.set(1.012, 1, 1.012);
      const cone = mesh(new T.CylinderGeometry(.3, 1.05, 3, 24), dark, -2.7, 0, 0, e); cone.rotation.z = PI / 2;
      const fan = buildFan(1.44, 20, std("#59666F", { metalness: .6, roughness: .3 }), dark); fan.position.x = 1.35; e.add(fan); out.fans.push(fan);
      mesh(new T.CircleGeometry(1.44, 28), std("#10181F"), .7, 0, 0, e).rotation.y = PI / 2;
      box(5, 1.5, .45, wm, -1.4, 2.0, 0, e);
    }
    return w;
  });
  out.setBend = b => { out.nav?.forEach((n, i) => n.position.y = wingPt(1, .5, .99, b)[1]);
    for (const w of out.wings) {
      if (w.b !== b) { w.b = b;
        for (const [m, n, k, t0] of [[w.skin, 36, 44, 0], [w.tip, 24, 6, .945]]) {
          const p = m.geometry.attributes.position;
          for (let j = 0; j <= k; j++) for (let i = 0; i <= n; i++) { const q = wingPt(w.side, i / n, t0 + j / k * (1 - t0), b); p.setXYZ(j * (n + 1) + i, ...q.slice(0, 3)); }
          p.needsUpdate = true; m.geometry.computeVertexNormals();
        }
        const t = .33; w.engine.position.set(2.4, wingPt(1, .5, t, b)[1] - 2.75, w.side * t * SPAN);
      }
    }
  }; out.setBend(o.bend ?? 0);
  // landing gear
  const gear = out.gear = new T.Group(); g.add(gear);
  const wheel = (x, z) => { box(.35, 2.6, .35, metal, x, -4, z, gear); for (const dz of [-.45, .45]) for (const dx of (x > 5 ? [0] : [-.8, .8])) { const w = mesh(new T.CylinderGeometry(.68, .68, .5, 20), std("#15191D", { roughness: .9 }), x + dx, -5.15, z + dz, gear); w.rotation.x = PI / 2; } };
  wheel(22, 0); wheel(-1.5, -4.4); wheel(-1.5, 4.4); gear.visible = o.gear ?? true;
  out.nav = primer ? [] : [[-1, "#ff2a1a"], [1, "#2aff5a"]].map(([s, col]) => { const p = wingPt(s, .5, .99); return mesh(new T.SphereGeometry(.26, 10, 8), new T.MeshBasicMaterial({ color: col }), p[0], p[1], p[2], g); });
  out.spin = a => out.fans.forEach(f => f.rotation.x = a);
  return shadows(g), out;
}
export function rings(parent, mat) {
  const list = [];
  for (let x = -31.5; x <= 28.6; x += 1.72) { const [y, r] = section(x); const m = mesh(new T.TorusGeometry(r - .13, .13, 6, 44), mat, x, y, 0, parent); m.rotation.y = PI / 2; m.scale.y = 1.04; m.homeY = y; list.push(m); }
  return list;
}
export function stringers(parent, mat) {
  const pts = []; for (let i = 0; i <= 50; i++) pts.push(lerp(-32, 28.6, i / 50));
  for (let k = 0; k < 20; k++) { const a = k / 20 * TAU; const cv = new T.CatmullRomCurve3(pts.map(x => { const [y, r] = section(x); return new T.Vector3(x, y + (r - .1) * 1.04 * sin(a), (r - .1) * cos(a)); })); mesh(new T.TubeGeometry(cv, 60, .055, 4), mat, 0, 0, 0, parent); }
}

// ---------- paper plane ----------
export function paperPlane(size = 1) {
  const A = [.55, 0, 0], L = [-.45, .05, -.34], Rr = [-.45, .05, .34], cl = [-.45, .0, -.035], cr = [-.45, 0, .035], K = [-.45, -.2, 0];
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute([A, L, cl, A, cr, Rr, A, cl, K, A, K, cr].flat(), 3)); g.computeVertexNormals();
  const m = new T.Mesh(g, std("#FFFDF6", { roughness: .85, flatShading: true, emissive: "#40382c", emissiveIntensity: .35 })); m.scale.setScalar(size); m.castShadow = true; return m;
}

// ---------- people ----------
export function girl() {
  const g = new T.Group(), skin = std("#B97A4F", { roughness: .7 }), hair = std("#1B1316", { roughness: .5 }), kurta = std("#F4B52E", { roughness: .8 }), trim = std("#C8322B", { roughness: .8 }), sal = std("#1F8A84", { roughness: .8 });
  for (const s of [-1, 1]) { mesh(new T.CapsuleGeometry(.062, .34, 4, 12), sal, 0, .27, s * .085, g); const f = mesh(new T.SphereGeometry(.07, 14, 10), std("#6E2F22"), .04, .045, s * .085, g); f.scale.set(1.5, .6, .9); }
  mesh(new T.LatheGeometry([[.235, .36], [.225, .42], [.165, .66], [.135, .82], [.14, .93], [.1, 1.0], [.05, 1.03]].map(p => new T.Vector2(...p)), 28), kurta, 0, 0, 0, g);
  mesh(new T.CylinderGeometry(.232, .24, .05, 28), trim, 0, .385, 0, g);
  const head = new T.Group(); head.position.set(0, 1.04, 0); g.add(head);
  mesh(new T.CylinderGeometry(.045, .05, .1, 12), skin, 0, .01, 0, head);
  const face = mesh(new T.SphereGeometry(.165, 32, 24), skin, .012, .19, 0, head); face.scale.set(.96, 1.04, .95);
  const cap = mesh(new T.SphereGeometry(.18, 32, 24, 0, TAU, 0, PI * .56), hair, -.022, .2, 0, head); cap.rotation.z = .5;
  mesh(new T.SphereGeometry(.03, 12, 8), hair, -.02, .39, 0, head).visible = false;
  for (const s of [-1, 1]) {
    mesh(new T.SphereGeometry(.031, 14, 10), std("#fff", { roughness: .3 }), .148, .205, s * .062, head).scale.set(.45, 1.15, .95);
    mesh(new T.SphereGeometry(.02, 12, 10), std("#1a0f0c", { roughness: .15 }), .16, .205, s * .06, head).scale.set(.5, 1.1, 1);
    const brow = mesh(new T.CapsuleGeometry(.006, .035, 3, 6), hair, .15, .257, s * .064, head); brow.rotation.x = PI / 2;
    mesh(new T.SphereGeometry(.028, 10, 8), std("#C9705A", { roughness: .9 }), .135, .15, s * .095, head).scale.set(.35, .7, 1);
    mesh(new T.SphereGeometry(.03, 10, 8), skin, 0, .19, s * .16, head);
    for (let i = 0; i < 7; i++) mesh(new T.SphereGeometry(.036 - i * .0022, 10, 8), hair, -.06 - i * .006, .1 - i * .052, s * (.15 + .012 * sin(i)), head);
    mesh(new T.SphereGeometry(.032, 10, 8), trim, -.1, -.265, s * .15, head).scale.set(1, .7, 1.5);
  }
  mesh(new T.SphereGeometry(.018, 10, 8), skin, .172, .175, 0, head);
  const sm = mesh(new T.TorusGeometry(.04, .006, 6, 14, PI * .8), std("#7A2A22"), .15, .145, 0, head); sm.rotation.set(0, PI / 2, 0); sm.rotation.order = "YXZ"; sm.rotation.z = PI + PI * .1;
  mesh(new T.SphereGeometry(.008, 8, 6), trim, .176, .262, 0, head);
  const arms = [-1, 1].map(s => {
    const p = new T.Group(); p.position.set(0, .93, s * .14); g.add(p);
    mesh(new T.CapsuleGeometry(.045, .13, 4, 10), kurta, 0, -.08, 0, p);
    mesh(new T.CapsuleGeometry(.032, .24, 4, 10), skin, 0, -.24, 0, p); mesh(new T.SphereGeometry(.042, 12, 10), skin, 0, -.4, 0, p);
    for (let i = 0; i < 3; i++) { const b = mesh(new T.TorusGeometry(.037, .006, 6, 16), trim, 0, -.32 + i * .016, 0, p); b.rotation.x = PI / 2; }
    p.rotation.x = -s * .12; return p;
  });
  return { group: shadows(g), head, armL: arms[0], armR: arms[1] };
}
export function worker(vest = C.saffron, old = false) {
  const g = new T.Group(), sk = std("#9C6845"), pants = std("#2B3E55");
  for (const s of [-1, 1]) mesh(new T.CapsuleGeometry(.1, .65, 3, 8), pants, 0, .45, s * .13, g);
  mesh(new T.CapsuleGeometry(.23, .42, 4, 12), std(vest), 0, 1.15, 0, g); if (!old) box(.5, .07, .5, std("#F8F2C8"), 0, 1.12, 0, g).scale.set(.98, 1, .98);
  for (const s of [-1, 1]) { const a = mesh(new T.CapsuleGeometry(.07, .5, 3, 8), std(vest), .14, 1.2, s * .3, g); a.rotation.z = .9; }
  mesh(new T.SphereGeometry(.16, 14, 12), sk, 0, 1.66, 0, g); mesh(new T.SphereGeometry(.19, 16, 10, 0, TAU, 0, PI / 2), std(old ? "#2B2420" : "#FFFFFF", { roughness: old ? .9 : .3 }), 0, 1.7, 0, g).scale.y = old ? .7 : 1;
  return shadows(g);
}

// ---------- Wright Flyer ----------
export function flyer() {
  const g = new T.Group(), cloth = std("#EADFC2", { roughness: .9 }), wood = std("#9A6B3C", { roughness: .7 }), blk = std("#2a2420"), props = [];
  const airfoil = (c, span) => loft(16, 12, (s, t) => { const x = (s - .5) * c, e = 1 - pow(abs(t - .5) * 2, 10) * .25; return [x * e, .16 * (1 - pow((s - .35) / .65, 2)), (t - .5) * span]; });
  for (const y of [0, 1.9]) { mesh(airfoil(2, 12.3), cloth, 0, y, 0, g); box(.07, .07, 12.2, wood, .9, y, 0, g); box(.07, .07, 12.2, wood, -.55, y + .06, 0, g);
    for (let z = -6; z <= 6; z += .75) box(1.9, .025, .03, wood, .02, y + .15, z, g); }
  for (const z of [-6, -4, -2.2, -.8, .8, 2.2, 4, 6]) for (const x of [.9, -.55]) box(.05, 1.9, .05, wood, x, .95, z, g);
  const wire = new T.LineBasicMaterial({ color: "#5b4a38", transparent: true, opacity: .7 }), wp = [], zs = [-6, -4, -2.2, 2.2, 4, 6];
  for (let i = 0; i < 5; i++) if (i !== 2) for (const x of [.9, -.55]) wp.push(x, 0, zs[i], x, 1.9, zs[i + 1], x, 1.9, zs[i], x, 0, zs[i + 1]);
  const lg = new T.BufferGeometry(); lg.setAttribute("position", new T.Float32BufferAttribute(wp, 3)); g.add(new T.LineSegments(lg, wire));
  for (const y of [.35, 1.05]) mesh(airfoil(.8, 4.2), cloth, 3.7, y, 0, g);
  for (const z of [-1, 1]) { const a = box(3.6, .06, .06, wood, 2.2, -.18, z * .8, g); a.rotation.z = .14; box(4.6, .07, .07, wood, 1.2, -.62, z * .8, g); box(.05, .62, .05, wood, .6, -.3, z * .8, g); box(.05, .7, .05, wood, -.5, -.3, z * .8, g); const b = box(2.9, .05, .05, wood, -2.1, .95, z * .45, g); b.rotation.z = 0; box(.65, 1.8, .03, cloth, -3.6, .95, z * .3, g); }
  box(1, .45, .4, blk, .1, .4, -.55, g);
  const man = new T.Group(); g.add(man); man.position.set(.2, .32, .45); const suit = std("#3A3430");
  const t = mesh(new T.CapsuleGeometry(.2, .6, 4, 10), suit, 0, 0, 0, man); t.rotation.z = PI / 2; const l = mesh(new T.CapsuleGeometry(.12, .8, 4, 8), suit, -.9, -.04, 0, man); l.rotation.z = PI / 2;
  mesh(new T.SphereGeometry(.15, 12, 10), std("#D5A27C"), .62, .1, 0, man); mesh(new T.SphereGeometry(.165, 12, 8, 0, TAU, 0, PI / 2), std("#4b4038"), .6, .13, 0, man);
  for (const z of [-1.6, 1.6]) { const p = new T.Group(); p.position.set(-1.35, 1, z); g.add(p); box(.05, 2.5, .2, wood, 0, 0, 0, p); mesh(new T.CircleGeometry(1.25, 28), new T.MeshBasicMaterial({ color: "#7a6448", transparent: true, opacity: .13, side: T.DoubleSide, depthWrite: false }), 0, 0, 0, p).rotation.y = PI / 2; const s = box(1.2, .05, .05, wood, -.75, 1, z, g); void s; props.push(p); }
  return { group: shadows(g), props };
}
