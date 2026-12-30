// Nine sets. Every update(v) is a pure function of the story clock v (seconds of the reference narration).
import * as T from "three";
import { clamp, lerp, createRng, noise2D, TAU, Easing, smoothstep, spring } from "/core/runtime/motion.js";
import * as M from "./models.js";
const { C, std, box, mesh, canvas, tex, shadows, loft } = M;
const { sin, cos, PI, pow, sqrt, abs, max, min, exp, floor } = Math;
export const ss = (a, b, v) => smoothstep(a, b, v);
const V = (...p) => new T.Vector3(...p);
const io = Easing.easeInOutCubic, out3 = Easing.easeOutCubic;

// Camera keys: [v, px,py,pz, lx,ly,lz, fov]. Eased between neighbours; a repeated time is a hard cut.
export function rig(cam, keys, v) {
  let i = 0; while (i < keys.length - 2 && v >= keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], k = ss(0, 1, clamp((v - a[0]) / max(.001, b[0] - a[0]))), q = a.map((n, j) => lerp(n, b[j], k));
  cam.position.set(q[1] + noise2D(v * .5, 1, 3) * .004 * abs(q[1] - q[4]), q[2] + noise2D(v * .45, 7, 5) * .004 * abs(q[3] - q[6]), q[3]);
  cam.fov = q[7]; cam.lookAt(q[4], q[5], q[6]); cam.updateProjectionMatrix();
}
function sky(stops, extra) { const c = canvas(960, 540), g = c.createLinearGradient(0, 0, 0, 540); stops.forEach(([p, col]) => g.addColorStop(p, col)); c.fillStyle = g; c.fillRect(0, 0, 960, 540); extra?.(c); return tex(c); }
// A sky that moves with the camera: big inverted sphere, painted by latitude.
function dome(stops, extra, r = 900) {
  const c = canvas(2048, 1024), g = c.createLinearGradient(0, 0, 0, 1024); stops.forEach(([p, col]) => g.addColorStop(p, col)); c.fillStyle = g; c.fillRect(0, 0, 2048, 1024); extra?.(c);
  const m = new T.Mesh(new T.SphereGeometry(r, 48, 32), new T.MeshBasicMaterial({ map: tex(c), side: T.BackSide, fog: false, depthWrite: false, toneMapped: false })); m.renderOrder = -10; return m;
}
function puffs(c, n, seed, y0, y1, col, a) { const r = createRng(seed); for (let i = 0; i < n; i++) { const x = r() * 2048, y = lerp(y0, y1, r()), w = 60 + r() * 170; for (let k = 0; k < 14; k++) { const px = x + (r() - .5) * w * 2, py = y + (r() - .5) * w * .16, s = w * (.12 + r() * .2); const g = c.createRadialGradient(px, py, 0, px, py, s); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(px - s, py - s, s * 2, s * 2); } } }
function sun(scene, col, k, pos, ext = 40, size = 2048) {
  const l = new T.DirectionalLight(col, k); l.position.set(...pos); l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.bias = -.0004; l.shadow.normalBias = .06;
  Object.assign(l.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: ext * 6 }); scene.add(l, l.target); return l;
}
const hemi = (s, a, b, k) => { const h = new T.HemisphereLight(a, b, k); s.add(h); return h; };

export function buildSets(env) {
  const S = {};
  const mk = (k = .5) => { const s = new T.Scene(); s.environment = env; s.environmentIntensity = k; return s; };

  // ================= 1 + 9 · rooftop =================
  {
    const s = mk(.35), day = dome([[0, "#33407F"], [.28, "#7A6AA6"], [.4, "#E58E7E"], [.475, "#FFC170"], [.5, "#FFE0A0"], [.52, "#B5785F"], [1, "#4a3a4e"]], c => puffs(c, 16, 5, 330, 460, "255,196,160", .16));
    const nite = dome([[0, "#0C1238"], [.3, "#2A2C66"], [.42, "#7B4A80"], [.485, "#E9795F"], [.505, "#FFB36B"], [.53, "#5a3a50"], [1, "#221c33"]], c => { const r = createRng(9); for (let i = 0; i < 420; i++) { c.fillStyle = `rgba(255,250,230,${.3 + r() * .7})`; const q = r() * 1.6 + .5; c.fillRect(r() * 2048, r() * 380, q, q); } puffs(c, 10, 8, 360, 460, "210,120,130", .13); });
    s.add(day, nite); s.fog = new T.Fog("#D98C78", 45, 330);
    const h = hemi(s, "#FFD9C0", "#6A4A58", 1.15), key = sun(s, "#FFB673", 3.1, [-14, 9, 13], 11), rim = new T.DirectionalLight("#FF9C8A", 1.1); rim.position.set(8, 5, -12); s.add(rim);
    // roof
    const c = canvas(1024, 1024), r = createRng(3); c.fillStyle = "#C98F6B"; c.fillRect(0, 0, 1024, 1024);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { c.fillStyle = `rgba(${r() > .5 ? "255,220,190" : "90,40,25"},${r() * .16})`; c.fillRect(x * 64 + 2, y * 64 + 2, 60, 60); } c.strokeStyle = "rgba(80,40,30,.35)"; for (let i = 0; i <= 16; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, 1024); c.moveTo(0, i * 64); c.lineTo(1024, i * 64); c.stroke(); }
    box(15, .4, 11, std("#fff", { map: tex(c), roughness: .9 }), 0, -.2, 0, s);
    const wall = std("#E9C9A0", { roughness: .95 }), capM = std("#B9603F", { roughness: .9 });
    for (const [w, d, x, z] of [[15, .22, 0, -5.4], [.22, 11, 7.4, 0], [.22, 11, -7.4, 0]]) { box(w, .75, d, wall, x, .375, z, s); box(w + .1, .09, d + .12, capM, x, .79, z, s); }
    const tank = std("#23262B", { roughness: .6 }); for (const [x, z] of [[-5.6, -3.8]]) { for (const a of [-.6, .6]) for (const b of [-.6, .6]) box(.12, 1, .12, wall, x + a, .5, z + b, s); mesh(new T.CylinderGeometry(.85, .85, 1.5, 28), tank, x, 1.8, z, s); for (let i = 0; i < 4; i++) mesh(new T.TorusGeometry(.86, .035, 6, 28), tank, x, 1.25 + i * .36, z, s).rotation.x = PI / 2; mesh(new T.CylinderGeometry(.3, .8, .28, 28), tank, x, 2.68, z, s); }
    const hut = new T.Group(); s.add(hut); box(2.6, 2.2, 1.8, wall, -5.6, 1.1, 1.2, hut); box(2.8, .12, 2, capM, -5.6, 2.24, 1.2, hut); box(.05, 1.7, .8, std("#2F6F74"), -4.28, .85, 1.2, hut);
    const pole = std("#6d5a4a"); for (const x of [-3.4, 3.2]) box(.07, 2.1, .07, pole, x, 1.05, -4.3, s); box(6.6, .015, .015, pole, -.1, 2.05, -4.3, s);
    const cloths = ["#D9402B", "#F2F0E6", "#0E8C8C", "#F4B52E"].map((col, i) => { const m = mesh(new T.PlaneGeometry(1.1, 1.05, 10, 10), std(col, { roughness: .95 }), -2.5 + i * 1.55, 1.5, -4.3, s); m.base = m.geometry.attributes.position.array.slice(); return m; });
    const pot = std("#A8492C", { roughness: .9 }), leaf = std("#3F7D3A", { roughness: .9 }); for (const [x, z, k] of [[5.9, -4.4, 1], [6.6, -3.5, .8], [5.1, -4.8, .7]]) { mesh(new T.CylinderGeometry(.3 * k, .21 * k, .45 * k, 18), pot, x, .22 * k, z, s); const q = createRng(x * 10); for (let i = 0; i < 26; i++) mesh(new T.SphereGeometry(.11 * k, 7, 6), leaf, x + (q() - .5) * .55 * k, .55 * k + q() * .6 * k, z + (q() - .5) * .55 * k, s); }
    // city
    const wc = canvas(256, 512), wr = createRng(12); wc.fillStyle = "#000"; wc.fillRect(0, 0, 256, 512); for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) if (wr() > .52) { wc.fillStyle = wr() > .3 ? "#FFC46B" : "#FFE7B8"; wc.fillRect(x * 32 + 8, y * 32 + 8, 15, 18); }
    const wt = tex(wc), cityM = ["#B77F74", "#9E6B74", "#C99578", "#86637A"].map(col => std(col, { roughness: 1, emissive: "#fff", emissiveMap: wt, emissiveIntensity: .35 }));
    const q = createRng(77), city = new T.Group(); s.add(city);
    for (let i = 0; i < 230; i++) { const a = q() * TAU, d = 17 + pow(q(), .8) * 190, hh = 9 + q() * 13 + (d > 90 ? q() * 22 : 0), w = 5 + q() * 9; const b = box(w, hh, 5 + q() * 9, cityM[i % 4], cos(a) * d, hh / 2 - 17 - (d < 30 ? 4 : 0), sin(a) * d, city); b.rotation.y = q() * .4; if (i % 5 === 0) mesh(new T.CylinderGeometry(.9, .9, 1.6, 12), tank, b.position.x, hh - 15.9 - (d < 30 ? 4 : 0), b.position.z, city); }
    box(900, 1, 900, std("#7d5560"), 0, -18, 0, s);
    const g = M.girl(); g.group.position.set(-1.2, 0, .3); s.add(g.group);
    const pp = M.paperPlane(.36); s.add(pp);
    const jet = M.buildPlane({ gear: false }); s.add(jet.group); jet.group.traverse(m => m.castShadow = false);
    shadows(city, false, false);
    const cam = new T.PerspectiveCamera(35, 16 / 9, .1, 2000);
    const pose = (a) => { g.armR.rotation.z = a; g.armL.rotation.z = -.15 + a * .12; };
    const hand = V(); const inHand = () => { g.armR.updateWorldMatrix(true, false); hand.set(.03, -.44, .02).applyMatrix4(g.armR.matrixWorld); pp.position.copy(hand); };
    S.roof = { scene: s, cam, update(v) {
      const late = v > 60; hut.visible = !late; day.visible = !late; nite.visible = late; s.fog.color.set(late ? "#7C4C6C" : "#D98C78");
      key.color.set(late ? "#FF9A66" : "#FFB673"); key.intensity = late ? 1.9 : 3.1; h.intensity = late ? .85 : 1.15; h.color.set(late ? "#B9A2E0" : "#FFD9C0"); cityM.forEach(m => m.emissiveIntensity = late ? 1.25 : .35);
      cloths.forEach((m, i) => { const p = m.geometry.attributes.position; for (let j = 0; j < p.count; j++) { const x = m.base[j * 3], y = m.base[j * 3 + 1]; p.setZ(j, sin(v * 2.1 + i * 1.3 + x * 3 + y * 2) * .13 * (.52 - y)); } p.needsUpdate = true; m.geometry.computeVertexNormals(); });
      g.group.position.y = 0; g.head.rotation.set(0, 0, 0); pp.rotation.set(0, 0, 0); pp.rotation.order = "YZX";
      if (!late) {
        const T0 = 4.0; // release
        pose(v < T0 - .5 ? lerp(1.2, 2.55, ss(1.5, T0 - .6, v)) : v < T0 + .15 ? lerp(2.55, 1.15, ss(T0 - .5, T0 + .1, v)) : lerp(1.15, .12, ss(T0 + .9, T0 + 2, v)));
        g.group.rotation.y = 0;
        pp.scale.setScalar(.36); if (v < T0) { inHand(); pp.rotation.z = lerp(.1, .12, 1); }
        else { const u = clamp((v - T0) / 2.75), x = -.65 + 4.5 * (1 - pow(1 - u, 1.35)), y = u < .82 ? 1.28 + .5 * sin(u * 3.3) * (1 - u) - .25 * u : lerp(1.118, .1, pow((u - .82) / .18, 1.4)); pp.position.set(x, max(.09, y), .33 + .5 * sin(u * 2.4)); pp.rotation.z = u < .5 ? .25 - u : lerp(-.25, -1.0, ss(.5, .9, u)); if (u >= 1) pp.rotation.z = -.12; pp.rotation.x = u < 1 ? .25 * sin(u * 9) : .3; pp.rotation.y = -.25 * u; }
        g.head.rotation.z = lerp(0, -.28, ss(5.4, 6.6, v)) + lerp(0, .82, ss(7.7, 8.7, v)); g.head.rotation.y = lerp(0, -.75, ss(10.6, 10.7, v)); g.group.rotation.y = v > 10.7 ? -.35 : 0; cloths.forEach(m => m.visible = v < 10.7); 
        const k = (v - 9.2); jet.group.visible = v > 7 && v < 13; jet.group.position.set(-22 + k * 58, 78, -120); jet.group.rotation.set(0, 0, .04); jet.group.scale.setScalar(1); jet.spin(v * 30);
        rig(cam, [[-.6, -2.6, 1.55, 6.4, .1, 1.15, 0, 34], [3.6, -2.2, 1.35, 4.4, -.4, 1.1, 0, 34], [4.1, -2.2, 1.35, 4.5, 0, 1.1, 0, 34], [6.8, -.4, 1.1, 5.1, 1.7, .6, .2, 34], [7.7, -.2, 1.1, 5.0, 1.6, .65, .2, 34], [7.7, -1.9, .55, 4.4, -.6, 1.9, -1, 48], [10.7, -1.9, .5, 4.6, -.3, 2.3, -1, 50], [10.7, .7, .95, 3.5, -.45, 1.3, 0, 32], [15.6, .55, .98, 2.9, -.55, 1.32, 0, 32]], v);
      } else {
        const T1 = 111.3;
        pose(v < 109.6 ? lerp(.2, 1.35, ss(108.2, 109.4, v)) : v < T1 - .5 ? lerp(1.35, 2.7, ss(110, T1 - .55, v)) : v < T1 + .15 ? lerp(2.7, 1.1, ss(T1 - .5, T1 + .1, v)) : lerp(1.1, 1.9, ss(T1 + 1.5, T1 + 2.6, v)));
        g.group.rotation.y = .5; g.head.rotation.z = lerp(-.12, .3, ss(T1, T1 + 1.5, v));
        if (v < T1) { pp.scale.setScalar(.36); inHand(); pp.rotation.y = .5; pp.rotation.z = .15; }
        else { const u = v - T1; const d = 1.6 * u + .03 * u * u; pp.scale.setScalar(lerp(.36, .8, ss(.2, 3, u))); pp.position.set(-.75 + d * cos(.5), 1.5 + .34 * u + .1 * sin(u * 1.7), .1 - d * sin(.5)); pp.rotation.y = .5 + .08 * sin(u); pp.rotation.z = .16 + .07 * sin(u * 1.7); pp.rotation.x = .18 * sin(u * 1.2); }
        jet.group.visible = v > 112.4; const k = v - 113; jet.group.position.set(112 + k * 6, 33 + k * 2.4, -84 - k * 1.5); jet.group.rotation.set(.05, .1, .16); jet.group.scale.setScalar(.8); jet.spin(v * 30);
        rig(cam, [[106.4, -4.6, 1.7, 5.4, -.5, 1.2, 0, 34], [109.8, -3.4, 1.35, 3.6, -.6, 1.25, 0, 34], [111.2, -3.6, 1.35, 3.6, -.3, 1.4, 0, 36], [113.6, -4.2, 1.7, 3.4, 2.6, 2.2, -2.2, 40], [116.5, -4.6, 1.9, 3.8, 6, 3.6, -6, 44], [123, -4.9, 2.0, 4.1, 6, 4.0, -6, 45]], v);
      }
    } };
  }

  // ================= 2 · Kitty Hawk =================
  {
    const s = mk(.35); s.fog = new T.Fog("#E9D3A8", 70, 420);
    s.add(dome([[0, "#A9BFC0"], [.35, "#D8D3B4"], [.5, "#F4E0B4"], [.51, "#E3C893"], [1, "#C9A56B"]], c => puffs(c, 22, 31, 250, 470, "255,248,225", .14)));
    hemi(s, "#FFF3D6", "#B08A56", 1.1); const key = sun(s, "#FFE3AE", 2.9, [-20, 34, 28], 48);
    key.target.position.set(18, 0, -12); key.position.set(-10, 42, 26);
    const gr = new T.PlaneGeometry(700, 700, 150, 150); gr.rotateX(-PI / 2); const p = gr.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = max(0, sqrt((x - 18) ** 2 + (z + 12) ** 2) - 75); p.setY(i, noise2D(x * .06, z * .06, 4) * .12 + noise2D(x * .017, z * .02, 8) * min(d * .09, 7) + min(d * .012, 3) - .05); } gr.computeVertexNormals();
    const c = canvas(512, 512), r = createRng(6); c.fillStyle = "#DDBB82"; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 9000; i++) { c.fillStyle = r() > .5 ? "rgba(255,240,200,.16)" : "rgba(120,80,40,.12)"; c.fillRect(r() * 512, r() * 512, 2 + r() * 14, 1.4); } const st = tex(c); st.wrapS = st.wrapT = T.RepeatWrapping; st.repeat.set(46, 46);
    mesh(gr, std("#fff", { map: st, roughness: 1 }), 0, 0, 0, s).receiveShadow = true;
    const f = M.flyer(); s.add(f.group);
    const rail = box(18, .12, .16, std("#7a5530"), -9, .1, 0, s); shadows(rail);
    const shed = new T.Group(); s.add(shed); const wd = std("#8C6B48", { roughness: 1 }); box(9, 4, 6, wd, 0, 2, 0, shed); const rf = std("#6e5338", { roughness: 1 }); for (const k of [-1, 1]) { const m = box(9.6, .15, 4, rf, 0, 4.7, k * 1.6, shed); m.rotation.x = k * .5; } shed.position.set(-24, 0, -36); shadows(shed);
    const men = [[-4, 5.4], [6, -8.5], [46, -7]].map(([x, z], i) => { const w = M.worker("#4B4038", true); w.position.set(x, 0, z); w.rotation.y = i === 2 ? PI : .1; w.scale.setScalar(1.05); s.add(w); return w; });
    const jet = M.buildPlane({}); s.add(jet.group); jet.group.rotation.y = PI / 2;
    const flags = [0, 37].map(x => { const g = new T.Group(); box(.09, 2.4, .09, wd, 0, 1.2, 0, g); box(.9, .5, .03, std(C.red), .48, 2.1, 0, g); g.position.set(x, 0, 2.2); s.add(shadows(g)); return g; });
    const cam = new T.PerspectiveCamera(35, 16 / 9, .1, 2000);
    S.flyer = { scene: s, cam, anchors: { a: V(0, .1, 2.2), b: V(37, .1, 2.2), wa: V(18.5 - 32, 1.4, -39), wb: V(18.5 + 32, 1.4, -39) }, update(v) {
      const u = clamp((v - 18.6) / 3.7), x = lerp(-13, 37, v < 18.6 ? 0 : u), air = ss(.2, .42, u) * (1 - ss(.86, 1, u));
      f.group.position.set(x + (v < 18.6 ? 0 : 0), .78 + 2.5 * air + .28 * sin(u * 14) * air, 0); f.group.rotation.set(.05 * sin(v * 3.1) * air, 0, .07 * sin(u * 11 + .5) * air); f.props.forEach((q, i) => q.rotation.x = v * 21 * (i ? 1 : -1));
      men[1].position.x = lerp(6, 24, ss(18.8, 22.6, v)); men[1].position.y = v > 18.8 && v < 22.4 ? abs(sin(v * 9)) * .12 : 0;
      flags.forEach((q, i) => { const k = spring(v - (i ? 22.3 : 18.9)); q.scale.set(1, max(.001, k), 1); });
      const j = out3((v - 24.3) / 2); jet.group.visible = v > 24.2; jet.group.position.set(18.5, 5.85, lerp(-190, -34, j)); jet.spin(v * 6);
      rig(cam, [[15.2, -19, 1.4, 9.5, -10, 1.9, 0, 32], [18.6, -7, 1.1, 10.5, -10, 1.9, 0, 32], [20.6, 12, 1.5, 15, 14, 2.6, 0, 38], [22.4, 21, 3.6, 24, 21, 1.6, 0, 52], [24.0, 19, 6, 29, 18.5, 1.4, 0, 56], [26.2, 18.5, 40, 38, 18.5, 0, -18, 55], [28.4, 18.5, 43, 36, 18.5, 0, -18, 55]], v);
    } };
  }

  // ================= 3 · parts + blueprint =================
  {
    const s = mk(.6); s.background = sky([[0, "#0B2A4A"], [.6, "#12436E"], [1, "#0A2340"]]); s.fog = new T.Fog("#0E3558", 90, 260);
    hemi(s, "#CFE8FF", "#123", .9); const k1 = new T.DirectionalLight("#fff", 2.4); k1.position.set(20, 40, 30); s.add(k1); const k2 = new T.DirectionalLight("#FFB26B", 1.4); k2.position.set(-30, 6, -30); s.add(k2);
    const grid = new T.GridHelper(360, 90, "#5FA8D8", "#2B6A9C"); grid.position.y = -14; grid.material.transparent = true; grid.material.opacity = .4; s.add(grid);
    const g = new T.Group(); s.add(g);
    // 3 600 parts that find their place on the aircraft surface
    const P = M.planeSurfaces, r = createRng(2024), N = 1200, kinds = [new T.BoxGeometry(1, .22, .6), new T.CylinderGeometry(.3, .3, .8, 8), new T.TorusGeometry(.42, .13, 5, 10)];
    const cols = ["#DDE6EC", "#9FB4C4", "#FF9A3D", "#F2F2EA", "#6FB7C9"].map(x => new T.Color(x));
    const parts = kinds.map(geo => { const m = new T.InstancedMesh(geo, std("#fff", { metalness: .5, roughness: .35 }), N); m.frustumCulled = false; m.data = []; for (let i = 0; i < N; i++) { const w = r(), fn = w < .46 ? P.hull : w < .66 ? P.wingL : w < .86 ? P.wingR : w < .92 ? P.fin : w < .96 ? P.tailL : P.tailR; const q = fn(r(), r()), a = r() * TAU, e = (r() - .5) * 2.4, d = 30 + r() * 52; m.data.push({ home: V(q[0], q[1], q[2]), far: V(cos(a) * d, sin(e) * 24, sin(a) * d * .8), ax: V(r() - .5, r() - .5, r() - .5).normalize(), sp: r() * 4 + 1, dl: r(), sc: .5 + r() * .75 }); m.setColorAt(i, cols[floor(r() * 5)]); } g.add(m); return m; });
    const clip = new T.Plane(V(1, 0, 0), 1e3), lm = new T.LineBasicMaterial({ color: "#BFE6FF", transparent: true, opacity: .62, clippingPlanes: [clip] }), lines = new T.Group(); g.add(lines);
    for (const [fn, n, m] of [[P.hull, 40, 18], [P.wingL, 14, 18], [P.wingR, 14, 18], [P.fin, 12, 8], [P.tailL, 12, 7], [P.tailR, 12, 7]]) lines.add(M.gridLines(n, m, fn, lm));
    for (const sd of [-1, 1]) lines.add(M.gridLines(24, 6, (a, b) => { const th = a * TAU, rr = [1.5, 1.85, 1.98, 1.98, 1.85, 1.6, 1.4][Math.round(b * 6)]; const p = M.wingPt(1, .5, .33); return [2.4 + lerp(2.9, -2.9, b), p[1] - 2.75 + rr * sin(th), sd * .33 * 32 + rr * cos(th)]; }, lm));
    const scan = mesh(new T.PlaneGeometry(74, 24), new T.MeshBasicMaterial({ color: "#7FD8FF", transparent: true, opacity: .13, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }), 0, 2, 0, g); scan.rotation.y = PI / 2;
    const cam = new T.PerspectiveCamera(35, 16 / 9, .1, 2000), mt = new T.Matrix4(), qt = new T.Quaternion(), pv = V(), sv = V();
    S.blue = { scene: s, cam, group: g, anchors: { nose: V(30, -5.4, 0), tail: V(-34, -5.4, 0), wl: V(-10, 2, -32), wr: V(-10, 2, 32) }, update(v) {
      const gone = ss(31.2, 32.2, v); parts.forEach(m => { m.visible = gone < 1; if (!m.visible) return; m.data.forEach((d, i) => { const k = io(clamp((v - 28.0 - d.dl * 1.1) / 1.7)); const w = (1 - k); pv.lerpVectors(d.far, d.home, k); const a = w * .5, x = pv.x * cos(a) - pv.z * sin(a), z = pv.x * sin(a) + pv.z * cos(a); pv.set(x, pv.y + sin(v * d.sp + i) * w, z); qt.setFromAxisAngle(d.ax, v * d.sp * w + i); sv.setScalar(d.sc * (1 - gone) * lerp(1.35, .8, k)); mt.compose(pv, qt, sv); m.setMatrixAt(i, mt); }); m.instanceMatrix.needsUpdate = true; });
      const x = lerp(31, -36, io((v - 31.2) / 2.2)); clip.constant = -x; lines.visible = v > 31.1; scan.position.x = x; scan.visible = v > 31.1 && v < 33.5; lm.opacity = lerp(.62, .75, .5 + .5 * sin(v * 2));
      g.rotation.y = lerp(-.62, .42, ss(28, 38, v)); g.rotation.x = lerp(.1, .28, ss(33, 37, v));
      rig(cam, [[27.8, 0, 16, 92, 0, 0, 0, 40], [31, 0, 18, 88, 0, 0, 0, 36], [38, 4, 24, 86, 0, -1, 0, 36]], v);
    } };
  }

  // ================= 4 + 5a · factory =================
  {
    const s = mk(.6); s.background = new T.Color("#DDE8EC"); s.fog = new T.Fog("#DDE8EC", 90, 300);
    hemi(s, "#FFFFFF", "#A9B0AE", 1.25); const key = sun(s, "#FFF1D4", 2.6, [30, 62, 40], 52);
    const c = canvas(1024, 1024); c.fillStyle = "#B9C2C4"; c.fillRect(0, 0, 1024, 1024); const r = createRng(5); for (let i = 0; i < 4000; i++) { c.fillStyle = r() > .5 ? "rgba(255,255,255,.05)" : "rgba(40,60,70,.05)"; c.fillRect(r() * 1024, r() * 1024, r() * 60, 3); } c.strokeStyle = "#F0B428"; c.lineWidth = 7; c.strokeRect(170, 300, 684, 424); c.strokeStyle = "rgba(60,80,90,.25)"; c.lineWidth = 2; for (let i = 0; i < 1024; i += 128) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 1024); c.moveTo(0, i); c.lineTo(1024, i); c.stroke(); }
    const fl = mesh(new T.PlaneGeometry(260, 260), std("#fff", { map: tex(c), roughness: .38, metalness: .1 }), 0, 0, 0, s); fl.rotation.x = -PI / 2; fl.receiveShadow = true;
    const st = std("#8FA3AD", { roughness: .6, metalness: .3 }), glass = new T.MeshBasicMaterial({ color: "#F6FBFF", fog: true });
    const shell = new T.Group(); s.add(shell);
    for (let x = -100; x <= 100; x += 20) { box(1, 36, 1, st, x, 18, -62, shell); box(.8, 1.4, 130, st, x, 36, 0, shell); for (let z = -56; z < 60; z += 14) { const d = box(.3, 6, .3, st, x, 38.6, z, shell); d.rotation.x = z % 28 ? .8 : -.8; } box(.8, .8, 130, st, x, 41, 0, shell); if (x < 100) for (let k = 0; k < 3; k++) box(17.6, 8.4, .4, glass, x + 10, 8 + k * 10.4, -63, shell); }
    box(260, 40, .5, std("#C9D3D6"), 0, 20, -64, shell); box(.5, 44, 130, std("#CBD6D9"), -112, 22, 0, shell);
    
    const g = new T.Group(); g.position.y = 7.4; s.add(g);
    const frameM = std("#E3A53A", { metalness: .35, roughness: .4 }), strM = std("#C98A2E", { metalness: .35, roughness: .45, clippingPlanes: [new T.Plane(V(-1, 0, 0), 1e3)] });
    const rg = M.rings(g, frameM), sg = new T.Group(); g.add(sg); M.stringers(sg, strM); shadows(g);
    const pl = M.buildPlane({ primer: true, clip: true, gear: false }); g.add(pl.group);
    const crad = std("#2E6DA4", { roughness: .5 }); for (const x of [-22, -8, 8, 20]) { const b = new T.Group(); box(1.1, 3.9, .5, crad, 0, 1.95, -2, b); box(1.1, 3.9, .5, crad, 0, 1.95, 2, b); box(1.3, .5, 5.4, crad, 0, .3, 0, b); box(1.1, .4, 4.6, crad, 0, 3.9, 0, b); b.position.x = x; s.add(shadows(b)); }
    const wk = [[-14, 9, 2.2], [4, 11, 1.8], [18, 8.5, 1.9], [25, 12, 2.6], [-27, 10, 1.2], [10, 14.5, -.5]].map(([x, z, a], i) => { const w = M.worker(i % 2 ? "#2F9C6A" : C.saffron); w.position.set(x, 0, z); w.rotation.y = a; s.add(w); return w; });
    const cam = new T.PerspectiveCamera(35, 16 / 9, .1, 2000), edge = V();
    S.fact = { scene: s, cam, edge, update(v) {
      const n = rg.length; rg.forEach((m, i) => { const t0 = 38.3 + (i / n) * 4.6, k = spring(v - t0, { stiffness: 120, damping: 15 }); m.visible = v > t0; m.position.y = m.homeY + (1 - k) * 15; });
      const sx = lerp(-36, 32, ss(42.6, 44.9, v)); strM.clippingPlanes[0].constant = sx; sg.visible = v > 42.6;
      const kx = v < 49.4 ? lerp(-36, 13, io((v - 44.9) / 4.1)) : lerp(13, 34, ss(51.1, 51.6, v)); pl.hullClip.constant = kx; edge.set(kx, 7.4 + 1.9, 2.55);
      pl.hull.visible = v > 44.9; pl.belly.visible = v > 51.5;
      const w = out3((v - 51.75) / 1.3); pl.wings.forEach(q => { q.visible = v > 51.6; q.position.set(0, (1 - w) * 1.4, q.side * (1 - w) * 44); });
      const f = out3((v - 51.6) / 1.1); pl.fin.visible = v > 51.5; pl.fin.position.y = (1 - f) * 16; pl.tails.forEach((q, i) => { q.visible = v > 51.5; q.position.z = (i ? 1 : -1) * (1 - f) * 16; });
      wk.forEach((q, i) => q.position.y = .04 * abs(sin(v * 2 + i)));
      rig(cam, [[37.6, 40, 9.5, 9, 0, 7.2, -1, 40], [41, 37, 8.2, 3.2, 0, 7.3, 0, 40], [42.2, 35, 7.6, .4, 0, 7.4, 0, 46], [42.2, -20, 13, 38, -3, 6.4, 0, 40], [45, -8, 12, 40, 0, 6.4, 0, 40], [49.2, 14, 11, 30, 4, 7, 0, 40], [50.2, 20, 9.6, 10.5, 12.4, 8.6, 1.4, 34], [51.45, 20, 9.4, 9.6, 12.4, 8.7, 1.4, 34], [51.5, 56, 36, 46, -2, 5, 0, 44], [54, 50, 34, 44, -2, 5, 0, 44]], v);
    } };
  }

  // ================= 5b · airfoil =================
  {
    const s = mk(.6); s.background = sky([[0, "#5FB4E6"], [.65, "#BFE5F7"], [1, "#EAF7FC"]], c => puffs(c, 7, 14, 330, 500, "255,255,255", .2));
    hemi(s, "#fff", "#8FB9D0", 1.2); const key = sun(s, "#FFF4DC", 2.7, [-4, 14, 14], 9); void key;
    // Joukowski wing + exact potential flow with the Kutta condition
    const al = 9 * PI / 180, mu = { x: -.1, y: .075 }, c1 = 1, R = sqrt((c1 - mu.x) ** 2 + mu.y ** 2), be = Math.asin(mu.y / R), G = 2 * R * sin(al + be);
    const jk = (x, y) => { const d = x * x + y * y; return [x + x / d, y - y / d]; };
    const vel = (X, Y) => { // returns conj(dW/dzeta / z') -> dz/dt and dzeta/dt
      const x = X - mu.x, y = Y - mu.y, d = x * x + y * y;
      // W' = e^{-ia} - R^2 e^{ia}/z^2 + i G / z   (U=1, clockwise circulation)
      const i2x = (x * x - y * y) / (d * d), i2y = -2 * x * y / (d * d), ex = cos(al), ey = sin(al);
      let wx = ex - R * R * (ex * i2x - ey * i2y), wy = -ey - R * R * (ex * i2y + ey * i2x); wx += G * y / d; wy += G * x / d;
      const D = X * X + Y * Y, zx = 1 - (X * X - Y * Y) / (D * D), zy = 2 * X * Y / (D * D), zz = zx * zx + zy * zy + 1e-4;
      const qx = (wx * zx + wy * zy) / zz, qy = (wy * zx - wx * zy) / zz; // W'/z'
      const ux = qx, uy = -qy; return [(ux * zx + uy * zy) / zz, (uy * zx - ux * zy) / zz];
    };
    const rot = ([x, y]) => [x * cos(al) + y * sin(al), -x * sin(al) + y * cos(al)]; // back to a horizontal free stream
    const pts = []; for (let i = 0; i <= 90; i++) { const a = -be + i / 90 * TAU; pts.push(rot(jk(mu.x + R * cos(a), mu.y + R * sin(a)))); }
    const shape = new T.Shape(pts.map(p => new T.Vector2(p[0], p[1])));
    const geo = new T.ExtrudeGeometry(shape, { depth: 5, bevelEnabled: false, curveSegments: 1 }); 
    const wing = mesh(geo, [std("#F3E3C4", { roughness: .8 }), std("#EEF2F4", { roughness: .3, metalness: .2 })], 0, 0, -5, s); wing.castShadow = true; geo.computeVertexNormals();
    const inn = std("#C9A26A"); for (const x of [-1.05, -.25, .55]) { const hh = x < -.6 ? .42 : x < 0 ? .5 : .3; const b = box(.07, hh, .05, inn, x, .24 - (x + .25) * .15 + (x > .2 ? .0 : 0), .02, s); b.visible = false; }
    const lanes = []; for (let k = 0; k < 17; k++) { let y0 = lerp(-1.75, 1.95, k / 16); const start = [-5.2, y0]; // inverse map of the far point
      const zr = [start[0] * cos(al) - start[1] * sin(al), start[0] * sin(al) + start[1] * cos(al)], h2 = [zr[0] * zr[0] - zr[1] * zr[1] - 4, 2 * zr[0] * zr[1]], m = sqrt(Math.hypot(...h2)), an = Math.atan2(h2[1], h2[0]) / 2; let sx = m * cos(an), sy = m * sin(an); if (sx * zr[0] + sy * zr[1] < 0) { sx = -sx; sy = -sy; } let X = (zr[0] + sx) / 2, Y = (zr[1] + sy) / 2; const path = []; let near = 9; const dt = .02;
      for (let i = 0; i < 900; i++) { const q = rot(jk(X, Y)); if (i % 2 === 0) path.push([q[0], q[1]]); if (q[0] > 6.4) break; near = min(near, Math.hypot(X - mu.x, Y - mu.y)); const a = vel(X, Y), b = vel(X + a[0] * dt / 2, Y + a[1] * dt / 2); X += b[0] * dt; Y += b[1] * dt; } if (near > R * 1.05) { const mid = path.reduce((a, b) => abs(b[0]) < abs(a[0]) ? b : a); path.top = mid[1] > .25; lanes.push(path); } }
    const cam = new T.PerspectiveCamera(35, 16 / 9, .1, 200);
    S.foil = { scene: s, cam, lanes, update(v) { wing.position.y = 0; rig(cam, [[53.4, 5.5, 2.5, 9, 0, .15, -1, 34], [55.6, .9, .7, 8.6, .15, .1, 0, 34], [64.2, .5, .5, 8.1, .25, .08, 0, 34]], v); } };
  }

  // ================= 5c · fuel =================
  {
    const s = mk(.75); s.background = sky([[0, "#F6EBD8"], [1, "#DFC9A8"]]); hemi(s, "#fff", "#C9A878", 1.1); sun(s, "#FFF0D0", 2.4, [20, 60, 30], 46);
    const fl = mesh(new T.PlaneGeometry(400, 400), std("#E6D3B3", { roughness: .9 }), 0, -7, 0, s); fl.rotation.x = -PI / 2; fl.receiveShadow = true;
    const pl = M.buildPlane({}); s.add(pl.group); Object.assign(pl.wingMat, { transparent: true, opacity: .13, depthWrite: false }); pl.wings.forEach(w => w.skin.castShadow = true);
    const cl = [new T.Plane(V(0, 0, -1), 0), new T.Plane(V(0, 0, 1), 0)], fm = std("#FF7A08", { emissive: "#E85A00", emissiveIntensity: .35, roughness: .3, envMapIntensity: .3, clippingPlanes: cl });
    for (const sd of [-1, 1]) { mesh(loft(28, 36, (a, b) => M.wingPt(sd, a, lerp(.1, .9, b), 0, .74)), fm, 0, 0, 0, s); const rb = std("#5E7382"); for (let i = 1; i < 14; i++) { const t = .1 + i * .06; mesh(loft(24, 1, (a, b) => M.wingPt(sd, a, t + b * .004, 0, .82)), rb, 0, 0, 0, s); } }
    const cam = new T.PerspectiveCamera(35, 16 / 9, .1, 900);
    S.fuel = { scene: s, cam, update(v) { const z = lerp(2, 30, io((v - 65.2) / 2.3)); cl[0].constant = z; cl[1].constant = z; pl.spin(0); rig(cam, [[64, 48, 26, 40, -2, 0, 4, 36], [68.6, 30, 46, 36, -3, 0, 1, 38]], v); } };
  }

  // ================= 6 · engine + blade =================
  {
    const s = mk(.75); s.background = sky([[0, "#1B2530"], [.6, "#32424F"], [1, "#151C24"]]); hemi(s, "#DDEBFF", "#2b2320", .8); sun(s, "#FFF3E0", 2.6, [9, 14, 16], 12); const rim = new T.DirectionalLight("#6FC3FF", 2.2); rim.position.set(-8, 6, -12); s.add(rim);
    const fl = mesh(new T.CircleGeometry(60, 48), std("#1E2932", { roughness: .95, metalness: 0 }), 0, -4.4, 0, s); fl.rotation.x = -PI / 2; fl.receiveShadow = true;
    const e = new T.Group(); s.add(e); const LG = (prof, mat, a0, len) => { const m = mesh(new T.LatheGeometry(prof.map(p => new T.Vector2(...p)), 56, a0, len), mat, 0, 0, 0, e); m.rotation.z = -PI / 2; return m; };
    // cut-away faces the camera (+Z)
    const open = [PI * .5 + .32, TAU - 2.35]; const shell = std("#F5F1E6", { roughness: .3 }), inner = std("#8296A3", { metalness: .5, roughness: .4 }), core = std("#B7C2C9", { metalness: .7, roughness: .3 });
    LG([[3.15, 4.6], [3.42, 4.9], [3.62, 4.4], [3.78, 2], [3.6, -1.5], [3.0, -4.2], [2.92, -4.1], [3.2, -1], [3.2, 3], [3.15, 4.6]], shell, ...open); LG([[3.19, 4.5], [3.18, 0], [2.95, -4]], inner, ...open); LG([[3.795, 1.8], [3.77, .9]], std(C.saffron), ...open);
    LG([[1.55, 2.2], [1.7, 1.6], [1.62, -.6], [1.5, -2], [1.7, -3.6], [1.3, -5.2], [1.25, -5.1], [1.6, -3.4], [1.4, -2], [1.5, -.6], [1.55, 2.2]], core, ...open);
    LG([[.45, 3], [.62, 2], [.95, -.4], [.75, -1], [.72, -2.2], [1, -3.4], [.9, -4.6], [.05, -6.6]], std("#6D7B86", { metalness: .7, roughness: .35 }), 0, TAU);
    const fan = M.buildFan(3.1, 22, std("#5D7485", { metalness: .75, roughness: .28 }), std("#1E2830", { roughness: .35 })); fan.position.x = 3.1; e.add(fan);
    const stage = (x, r0, r1, n, mat, w) => { const g = new T.Group(); for (let i = 0; i < n; i++) { const b = box(w, r1 - r0, .045, mat, 0, 0, 0); const a = i / n * TAU; b.position.set(0, (r0 + r1) / 2 * cos(a), (r0 + r1) / 2 * sin(a)); b.rotation.set(a, .5, 0, "XYZ"); g.add(b); } g.position.x = x; e.add(g); return g; };
    const cm = std("#8FB8D6", { metalness: .7, roughness: .3 }), hm = std("#D98B4A", { metalness: .6, roughness: .35, emissive: "#FF4A10", emissiveIntensity: .3 }), spool = [];
    for (let i = 0; i < 7; i++) spool.push(stage(1.6 - i * .33, lerp(.66, .92, i / 6), lerp(1.5, 1.42, i / 6), 38, cm, .17)); for (let i = 0; i < 4; i++) spool.push(stage(-2.35 - i * .38, .78 + i * .05, 1.42 + i * .06, 36, hm, .2));
    const fire = new T.Group(); e.add(fire); const flameM = new T.MeshBasicMaterial({ color: "#FFB13B", transparent: true, opacity: .85, blending: T.AdditiveBlending, depthWrite: false }), flames = []; for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; const m = mesh(new T.SphereGeometry(.26, 12, 10), flameM, -1.45, 1.1 * cos(a), 1.1 * sin(a), fire); m.scale.set(1.9, 1, 1); flames.push(m); }
    const fl1 = new T.PointLight("#FF7A22", 30, 9); fl1.position.set(-1.6, .4, 2.2); s.add(fl1);
    shadows(e); flames.forEach(f => f.castShadow = false);
    const N = 420, air = new T.InstancedMesh(new T.SphereGeometry(.055, 6, 5), new T.MeshBasicMaterial({ color: "#fff", transparent: true, opacity: .8 }), N); air.frustumCulled = false; s.add(air); const r = createRng(8), dat = Array.from({ length: N }, () => [r(), r() * TAU, r(), r()]);
    const cB = new T.Color("#9FE0FF"), cO = new T.Color("#FF8A2A"), cY = new T.Color("#FFD36B"), tc = new T.Color(); for (let i = 0; i < N; i++) air.setColorAt(i, cB);
    // turbine blade close-up
    const bl = new T.Group(); s.add(bl); bl.position.set(0, 0, 60); const bm = std("#C5CCD1", { metalness: .6, roughness: .35, emissive: "#FF3B00", emissiveIntensity: 0 });
    const bf = (a, t) => { const th = a * TAU, f = (1 - cos(th)) / 2, x = lerp(-.95, .95, f), camb = .42 * (1 - pow(2 * f - 1, 2)), tk = .2 * sin(th) * (1 - .7 * f), tw = lerp(.15, -.25, t), zz = camb + tk - .2; return [x * cos(tw) + zz * sin(tw), t * 3.4 - 1.2, -x * sin(tw) + zz * cos(tw)]; };
    mesh(loft(48, 20, bf), bm, 0, 0, 0, bl); box(2.5, .28, 1.5, bm, 0, -1.3, .05, bl); for (let i = 0; i < 3; i++) box(1.1 - i * .25, .22, 1.3, bm, 0, -1.55 - i * .24, .05, bl); { const cap = new T.Shape(Array.from({ length: 48 }, (_, i) => { const p = bf(i / 48, 1); return new T.Vector2(p[0], p[2]); })); const m = mesh(new T.ShapeGeometry(cap), bm, 0, 2.2, 0, bl); m.rotation.x = PI / 2; }
    const holes = []; for (let k = 0; k < 3; k++) for (let i = 0; i < 11; i++) { const a = [.52, .1, .33][k] , t = .08 + i * .083, p = bf([.02, .1, .2][k], t), q = bf([.02, .1, .2][k] + .01, t); void a; void q; const m = mesh(new T.SphereGeometry(.036, 10, 8), std("#11161A"), p[0], p[1], p[2], bl); holes.push([m.position.clone(), k, i]); }
    const J = 260, jets = new T.InstancedMesh(new T.SphereGeometry(.032, 6, 5), new T.MeshBasicMaterial({ color: "#8FE3FF", transparent: true, opacity: .85 }), J), hot = new T.InstancedMesh(new T.SphereGeometry(.05, 6, 5), new T.MeshBasicMaterial({ color: "#FF8B2E", transparent: true, opacity: .75, blending: T.AdditiveBlending, depthWrite: false }), J); jets.frustumCulled = hot.frustumCulled = false; bl.add(jets, hot);
    const key2 = new T.PointLight("#fff", 26, 20); key2.position.set(-3, 4, 65); s.add(key2); const hl = new T.PointLight("#FF6A1A", 40, 14); hl.position.set(-4, 0, 62); s.add(hl);
    const cam = new T.PerspectiveCamera(35, 16 / 9, .1, 300), mt = new T.Matrix4(), qt = new T.Quaternion();
    S.eng = { scene: s, cam, anchors: { hot: V(-1.6, 1.3, 1), fan: V(3.6, 2.9, 1) }, update(v) {
      const w = pow(max(0, v - 69.5), 1.5) * 1.6 + v * .4; fan.rotation.x = w; spool.forEach((g, i) => g.rotation.x = w * 1.6); const on = ss(73.8, 74.6, v);
      flameM.opacity = .8 * on; flames.forEach((f, i) => f.scale.set(1.9 + .5 * noise2D(v * 7, i, 2), 1 + .3 * noise2D(v * 9, i, 5), 1)); fl1.intensity = 42 * on * (1 + .2 * noise2D(v * 11, 0, 3)); hm.emissiveIntensity = .1 + 1.1 * ss(74.2, 77, v);
      const go = ss(71.4, 72.3, v); air.visible = v < 78.6 && go > 0; if (air.visible) { dat.forEach(([a, th, k, z], i) => { const isCore = k < .3, u = (a + v * (.42 + z * .1)) % 1, x = lerp(9.5, -9.5, u); let rr; const conv = ss(9.5, 4.5, x); if (isCore) rr = lerp(2.2 + z, lerp(1.05, 1.32, z), ss(6, 1.8, x)); else rr = lerp(3 + z * 2.2, lerp(1.85, 2.95, z), ss(9.5, 4.6, x)); void conv; if (x < -5) rr *= 1 + (x + 5) * .02; const sw = th + ss(3.5, 1, x) * (isCore ? 2 : .5); const st = isCore && x < -1.4 ? 2.6 : 1.7; mt.compose(V(x, rr * cos(sw), rr * sin(sw)), qt.identity(), V(st * 2.6, .42, .42).multiplyScalar(go)); air.setMatrixAt(i, mt); tc.copy(cB); if (isCore) tc.lerp(x < -3 ? cO : cY, ss(-.6, -1.6, x) * on); air.setColorAt(i, tc); }); air.instanceMatrix.needsUpdate = true; air.instanceColor.needsUpdate = true; }
      const cool = ss(80.2, 81.9, v); bm.emissiveIntensity = lerp(.55, 0, cool); bm.color.copy(new T.Color('#7A2408')).lerp(new T.Color('#AEB9C1'), cool); e.visible = v < 78.56; bl.rotation.y = lerp(-.75, -.2, ss(78.4, 83.4, v)); hl.intensity = lerp(34, 14, cool);
      for (let i = 0; i < J; i++) { const [a, , k, z] = dat[i], [hp, row] = holes[i % holes.length], u = (a + v * .9) % 1, k0 = ss(79.8, 80.6, v); const d = row === 0 ? -.05 : 0; mt.compose(V(hp.x + u * 1.7 + d, hp.y + (z - .5) * .14 * u, hp.z + .07 + sin(min(u * 2.2, 1.57)) * .13 + row * .02), qt.identity(), V(2.4, .9, .9).multiplyScalar(k0 * (1 - u) * 1.2 + .0001)); jets.setMatrixAt(i, mt); const uu = (z + v * .8) % 1; mt.compose(V(lerp(-6, 6, uu), a * 4.4 - 1.6, .75 + k * 1.3 + .4 * sin(uu * PI)), qt.identity(), V(8, .34, .34)); hot.setMatrixAt(i, mt); } jets.instanceMatrix.needsUpdate = hot.instanceMatrix.needsUpdate = true;
      rig(cam, [[68, 15, 3, 9, 1, 0, 0, 34], [71.4, 11.5, 2.2, 13, .6, 0, 0, 36], [73.8, 5, 2.4, 15.5, .2, 0, 0, 38], [76, -1, 2, 10.5, -.9, .1, 0, 34], [78.55, -2.2, 1.6, 7.4, -1.6, .2, 0, 32], [78.56, -1.6, 1.5, 68.6, .1, .35, 60, 34], [83.4, .5, 1, 67, .1, .4, 60, 34]], v);
    } };
  }

  // ================= 7 · wing test =================
  {
    const s = mk(.3); s.background = new T.Color("#141C26"); s.fog = new T.Fog("#141C26", 70, 210); hemi(s, "#9DB9D6", "#1a1612", .55);
    const key = sun(s, "#FFF0D8", 3.1, [46, 52, 10], 46); void key; for (const z of [-26, 26]) { const l = new T.SpotLight("#FFB45A", 4200, 110, .5, .6); l.position.set(18, 44, z); l.target.position.set(-6, 4, z); s.add(l, l.target); }
    const fl = mesh(new T.PlaneGeometry(300, 300), std("#39444F", { roughness: .45, metalness: .25 }), 0, 0, 0, s); fl.rotation.x = -PI / 2; fl.receiveShadow = true;
    const st = std("#D9952B", { roughness: .5, metalness: .3 }), dk = std("#4a5663"); for (const [x, z] of [[-26, -38], [-26, -20], [-26, 20], [-26, 38], [8, -45], [8, 45]]) box(1.2, 40, 1.2, dk, x, 20, z, s); for (const x of [-16, 8]) { box(1.3, 1.6, 90, st, x, 36, 0, s); } for (let z = -40; z <= 40; z += 8) box(25, .8, .8, st, -4, 36.4, z, s);
    box(1, 44, 220, std("#26313C"), -58, 22, 0, s); for (let z = -90; z <= 90; z += 15) box(.8, 44, .8, dk, -57, 22, z, s);
    const pl = M.buildPlane({ primer: true, gear: false, noEngines: true }); pl.group.position.y = 9; s.add(pl.group);
    for (const x of [-18, 0, 16]) box(1.4, 6.2, 4, st, x, 3, 0, s);
    const cab = std("#E9EEF2", { emissive: "#667", emissiveIntensity: .5 }), hyd = std(C.red); const rigs = []; for (const sd of [-1, 1]) for (const t of [.3, .45, .6, .75, .9]) { const c = mesh(new T.CylinderGeometry(.07, .07, 1, 6), cab, 0, 0, 0, s), a = mesh(new T.CylinderGeometry(.42, .42, 4.4, 14), hyd, 0, 0, 0, s), b = box(2.2, .3, .8, st, 0, 0, 0, s); rigs.push({ sd, t, c, a, b }); }
    for (const [x, z, a] of [[26, -7, 2.8], [28, 9, -2.6], [27, 11, -2.9], [22, -22, 2.4]]) { const w = M.worker(); w.position.set(x, 0, z); w.rotation.y = a; s.add(w); }
    const cam = new T.PerspectiveCamera(35, 16 / 9, .1, 900); let bend = 0;
    S.test = { scene: s, cam, get bend() { return bend; }, base: Array.from({ length: 13 }, (_, i) => i / 12), update(v) {
      const load = ss(86.6, 91.6, v); bend = 7.6 * pow(load, 1.15) + .1 * noise2D(v * 6, 1, 4) * load; pl.setBend(bend);
      rigs.forEach(q => { const p = M.wingPt(q.sd, .5, q.t, bend), y = p[1] + 9 + .5, x = p[0] + 2, z = p[2]; q.b.position.set(x, y, z); const top = 35.4; q.a.position.set(x, top - 2.4, z); q.c.position.set(x, (y + top - 4) / 2, z); q.c.scale.y = max(.1, top - 4 - y); });
      rig(cam, [[82.9, 60, 7, 26, -6, 11, 0, 42], [86.4, 72, 9, 9, -6, 12, 0, 40], [92, 80, 11, 0, -6, 13.2, 0, 40], [95.4, 74, 11, 0, -6, 13.6, 0, 40], [96.8, 72, 11, 0, -6, 13.6, 0, 40]], v);
    } };
  }

  // ================= 8 · take-off =================
  {
    const s = mk(.55); s.fog = new T.Fog("#F6C79A", 160, 1100);
    s.add(dome([[0, "#3E7FC1"], [.3, "#8CBDE0"], [.44, "#FBD9A8"], [.495, "#FFB570"], [.503, "#E8A877"], [1, "#7d6a55"]], c => { puffs(c, 26, 40, 300, 480, "255,232,205", .17); const g = c.createRadialGradient(1100, 482, 0, 1100, 482, 260); g.addColorStop(0, "rgba(255,250,225,1)"); g.addColorStop(.12, "rgba(255,236,180,.9)"); g.addColorStop(1, "rgba(255,190,110,0)"); c.fillStyle = g; c.fillRect(800, 200, 600, 560); }, 1500));
    hemi(s, "#CFE4FF", "#8a7a5c", 1.15); const key = sun(s, "#FFD9A0", 3.2, [30, 40, 36], 48);
    const land = mesh(new T.PlaneGeometry(6000, 6000), std("#7F9A56", { roughness: 1 }), 0, -.1, 0, s); land.rotation.x = -PI / 2; land.receiveShadow = true;
    const rw = mesh(new T.PlaneGeometry(2600, 60), std("#4D545B", { roughness: .85 }), 700, -.05, 0, s); rw.rotation.x = -PI / 2; rw.receiveShadow = true; const wh = std("#F4F1E8", { roughness: .8 });
    const im = (n, geo, mat, f) => { const m = new T.InstancedMesh(geo, mat, n), a = new T.Matrix4(); for (let i = 0; i < n; i++) { const [x, y, z, sx = 1, sy = 1, sz = 1] = f(i); a.makeScale(sx, sy, sz).setPosition(x, y, z); m.setMatrixAt(i, a); } m.frustumCulled = false; s.add(m); return m; };
    im(60, new T.BoxGeometry(22, .04, .9), wh, i => [-60 + i * 40, .0, 0]); im(2, new T.BoxGeometry(2500, .04, .7), wh, i => [700, 0, i ? 27 : -27]); im(16, new T.BoxGeometry(30, .04, 1.8), wh, i => [-62, .0, (i - 7.5) * 3.3]);
    im(140, new T.SphereGeometry(.42, 8, 6), new T.MeshBasicMaterial({ color: "#FFF1B8" }), i => [-80 + floor(i / 2) * 30, .4, i % 2 ? 31 : -31]);
    const r = createRng(21); im(420, new T.SphereGeometry(1, 8, 6), std("#54783F", { roughness: 1 }), () => { const sd = r() > .35 ? -1 : 1, k = 3 + r() * 5; return [-300 + r() * 2200, k * .6, sd * (100 + r() * 330), k, k, k]; });
    im(26, new T.BoxGeometry(1, 1, 1), std("#E3D2BA"), i => [60 + i * 24 + r() * 8, 6 + r() * 5, -140 - r() * 30, 22, 14 + r() * 12, 20]); mesh(new T.CylinderGeometry(3, 4, 34, 16), std("#F2EBDC"), 330, 17, -118, s); mesh(new T.CylinderGeometry(7, 5, 6, 16), std("#37566B", { roughness: .2 }), 330, 36, -118, s);
    im(30, new T.ConeGeometry(1, 1, 7), std("#8FA1B5", { roughness: 1 }), i => { const h = 60 + r() * 120; return [-900 + i * 130 + r() * 50, h / 2 - 5, -900 - r() * 120, h * 1.6, h, h * 1.2]; });
    const pl = M.buildPlane({}); s.add(pl.group);
    const cam = new T.PerspectiveCamera(35, 16 / 9, .1, 3000);
    S.toff = { scene: s, cam, plane: pl, update(v) {
      const u = max(0, v - 100.3), x = 11 * u * u, rot = ss(103.6, 104.9, v) * .2, lift = max(0, v - 104.5), y = 5.85 + 3.2 * lift * lift; pl.group.position.set(x, y, 0); pl.group.rotation.z = rot; pl.setBend(1.6 * ss(102, 104.8, v)); pl.spin(v < 99 ? v * 2 : v * 2 + pow(v - 99, 2) * 9);
      pl.gear.visible = v < 106.4; key.position.set(x + 30, 62, 36); key.target.position.set(x, 0, 0);
      const K = (t, a, b) => [t, x + a[0], y - 5.85 + a[1], a[2], x + b[0], y - 5.85 + b[1], b[2], a[3]];
      rig(cam, [K(96, [78, 3.2, 26, 34], [0, 6, 0]), K(98.45, [66, 2.4, 17, 34], [2, 6.4, 0]), K(98.46, [19, 4.3, 24, 30], [3.5, 3.4, 9]), K(101.1, [15, 3.6, 21, 30], [3.5, 3.4, 9]), K(101.11, [34, 1.8, 46, 40], [2, 6, 0]), K(103.6, [22, 1.6, 52, 40], [0, 6, 0]), K(105.1, [10, -.5, 58, 42], [0, 7, 0]), K(107.2, [-46, -8, 56, 42], [4, 6, 0])], v);
      cam.position.y = max(1.2, cam.position.y); cam.position.x += noise2D(v * 23, 1, 2) * .12 * ss(100, 104, v); cam.position.y += noise2D(1, v * 25, 2) * .1 * ss(100, 104, v);
    } };
  }
  return S;
}
