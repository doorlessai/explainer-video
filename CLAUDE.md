# Explainer Video (`doorlessai/explainer-video`) - Claude Code Guide

@AGENTS.md

## Quick Commands

- Run the full test suite: `npm test`
- Run dual-aspect readability and layout QA (`16:9` + `9:16`): `node core/render/readcheck.mjs <style-or-html> --aspect both`
- Render a scene to video: `npm run render -- <args>`
- Start the local interactive gallery: `npm run gallery`
- Start the studio MCP server: `npm run mcp`
- Rebuild catalog, gallery, and READMEs after style changes: `npm run build:catalog && npm run build:gallery && npm run build:readmes`

## Claude Code Session Notes

- Scene visuals must remain strictly deterministic functions of `t` (seconds); never introduce `Math.random()` or `Date.now()`.
- Verify both `16:9` (`1920x1080`) and `9:16` (`1080x1920`) safe zones (`st.isPortrait`, `st.safe`) with `readcheck.mjs --aspect both` after touching `core/` or `styles/`.
- Keep `mcp_config.json` and `core/mcp/server.mjs` scoped to the local studio runtime without machine-specific paths or secrets.
