# Cinematic Topic Explainer · 电影感任意主题科普

Generate a cinematic explainer video on **any topic** in pure Three.js + Canvas 2D code ($0 AI generation cost). Pass `?topic=Any+Topic` (and optional `?subtitle=`) in the URL to drive the narration, titles, and six-act structure.

## How it works

The demo is a **topic-parametric cinematic explainer**. A single HTML file builds a deterministic 24-second film in six 4-second cinematic acts:

| Act | Title | Purpose |
| --- | --- | --- |
| 0–4s | Hook | "Is {topic} worth your attention?" |
| 4–8s | What it is | "{topic} explained in plain terms." |
| 8–12s | How it works | "The mechanism behind {topic}." |
| 12–16s | Why it matters | "{topic} changes the outcome." |
| 16–20s | The proof | "Real results with {topic}." |
| 20–24s | Takeaway | "Remember: {topic}." |

The visual layer is a Three.js cinematic stage: a floating hero core (icosahedron + emissive ring + spine), six orbiting satellite solids, a deterministic starfield (seeded RNG, no `Math.random()`), and a breathing camera that orbits and pulls back across acts. The text layer uses `st.drawText` / `st.drawChip` so every headline, chapter chip, and caption is registered for readcheck QA.

## Dual aspect

- **16:9 (1920×1080)**: Title centered in the upper safe band, chapter chip below, chapter rail along the bottom edge.
- **9:16 (1080×1920)**: Same layout stacked vertically, title size scaled down, chip centered above the action.

`st.isPortrait` controls text sizing and vertical offsets; `st.safe` keeps all registered text clear of frame edges.

## Controls

```
?topic=Quantum+Computing        # any topic (required for a meaningful film)
?subtitle=An+animated+overview  # optional subtitle line
```

Examples:
- `styles/cinematic-explainer/demo/index.html?topic=Quantum+Computing&subtitle=An+animated+overview`
- `styles/cinematic-explainer/demo/index.html?topic=How+the+Internet+Works`

## Playback and review

`ExplainerStage` selects the act by absolute time via `resolveScene(t, SCENES)`. All poses, light intensity, camera orbit, and satellite positions derive strictly from `t` — deterministic across renders. Captions and sound events live in stage metadata; BGM is `docu_drone`.

Sample poster/frame times: **2.0, 6.5, 11.0, 15.5, 20.0, 23.5 seconds** (one near the end of each act).

Render:
```bash
node core/render/readcheck.mjs cinematic-explainer --aspect both
node core/render/render-video.mjs cinematic-explainer --aspect 16:9 --out out/cinematic-explainer.mp4
```
