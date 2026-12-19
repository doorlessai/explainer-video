# GLB Model Showcase · Deterministic External 3D Assets

A rigged, animated `.glb` asset sits on a dark brushed-metal plinth inside a navy studio. Cold overhead light and cyan rim light pick out machined rings, copper pods and three skinned plasma ribbons while the camera arcs around the model.

| Time | Shot |
| --- | --- |
| 0–4 s | Low hero push-in reveals the glowing core on its plinth. Headline introduces dropping in a `.glb`. |
| 4–8 s | Orbit sweeps past the outer gyroscope rings and skinned ribbons. Copy explains deterministic mixer scrubbing. |
| 8–12 s | Elevated angle frames the orbiting pods while text explains Box3 obstacle projection into readcheck. |
| 12–16 s | Pull back to the full display as the headline closes on dual-aspect delivery. |

## Asset License & Provenance

`demo/assets/orbital-relay.glb` is an original sample asset created for this repository by its maintainers and is distributed under the repository's MIT license. Its embedded glTF metadata identifies only a procedural export generated with `THREE.GLTFExporter r170`; it is not sourced from any third-party model library or marketplace.

## Asset Drop-In Convention

1. Put your `.glb` (glTF 2.0 binary; Draco compression supported) under `demo/assets/`.
2. Load it with `loadGLB("./assets/model.glb", { targetSize: 4.1, anchor: "bottom" })` from `/core/runtime/glb-loader.js`.
3. Add `model.root` to the Three.js scene. The helper auto-scales the longest axis, centers X/Z, grounds the model at `y = 0`, applies shadow/PBR defaults, and decodes embedded clips.
4. Inside `stage.start((t, st) => { ... })` call `model.setTime(t)` before rendering so rigged/keyframed animation is a pure function of `t`.
5. After updating the camera, call `model.registerBounds(st, camera, { label: "model.glb" })` so `readcheck` flags any 2D label overlapping the projected 3D bounds.

The demo owns a continuous 5-key camera rig, a procedural starfield and studio lights, and a persistent dark studio environment. Text lives in the left column on 16:9 and in top/bottom bands on 9:16, leaving the projected model bounds clear on every sampled frame.
