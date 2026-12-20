# Cinematic Orbit Explainer (`cinematic-orbit`)

**Order:** 134 · **Station:** `08-creative-brand` · **BGM:** `docu_drone` · **Duration:** 24s

Topic-driven cinematic explainer: the camera orbits a deterministic Three.js constellation (seed nodes + starfield) procedurally generated from the topic string. Pure Three.js + Canvas 2D typography; no assets, no LLM API.

## Usage

```
https://<host>/styles/cinematic-orbit/demo/index.html?topic=Quantum+Computing&subtitle=Explore+it+from+every+angle
```

## URL params

| Param | Default | Purpose |
|---|---|---|
| `topic` | `Your Topic` | Topic string; seeds the constellation and drives titles/captions |
| `subtitle` | `Explore it from every angle` | Hook line shown under the title |

## Render

```
node core/render/render-video.mjs cinematic-orbit --aspect 16:9|9:16 --out out.mp4
```

Supports both `16:9` (1920×1080) and `9:16` (1080×1920) natively via `st.isPortrait` / `st.safe`.
