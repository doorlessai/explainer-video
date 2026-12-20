# YouTube Auto-Post

`generate-video.mjs` supports optional auto-posting of finished videos to YouTube via the
`--upload` flag. Implementation: `core/scripts/youtube-upload.mjs` (uses `googleapis`,
YouTube Data API v3, OAuth 2.0 refresh token).

## One-time setup

1. Create a Google Cloud Console project, enable **YouTube Data API v3**.
2. Create **OAuth 2.0 credentials** (Desktop app), copy `client_id` + `client_secret`.
3. Run the OAuth consent flow (scope `https://www.googleapis.com/auth/youtube.upload`) to obtain a `refresh_token`.
   - You can use the Google OAuth 2.0 Playground or a small local script.
4. Set environment variables (never commit these):
   - `YOUTUBE_CLIENT_ID`
   - `YOUTUBE_CLIENT_SECRET`
   - `YOUTUBE_REFRESH_TOKEN`

## Usage

```bash
# Generate + render + upload (private by default)
node core/scripts/generate-video.mjs "quantum computing" --use-llm --upload --upload-privacy private

# Upload an already-rendered video
node core/scripts/youtube-upload.mjs out/quantum-computing-16x9.mp4 \
  --title "Quantum Computing Explained" \
  --description "A 24-second explainer about quantum computing." \
  --tags "quantum,computing,explainer" \
  --privacy public
```

## What gets uploaded

- `title` — video title (from `--upload-title` or `<topic> — Explainer Video`)
- `description` — from `--upload-description` or script summary + repo link
- `tags` — comma-separated via `--upload-tags`
- `privacyStatus` — via `--upload-privacy` (`private`, `public`, or `unlisted`; default `private`)
- `categoryId` — `22` (People & Blogs)

## Known crawl limitations (research step)

- **Reddit** returns 403 to unauthenticated scraping — blocked gracefully, falls back to topic bank.
- **Google Trends** RSS endpoints return 404/blocked — blocked gracefully, falls back to topic bank.
- **YouTube** search-results HTML (`ytInitialData`) works and extracts `videoId`/`title`/`channel` for reference videos.

All research sources are wrapped in try/catch; the pipeline never fails when a source is blocked.

## Without credentials

If `YOUTUBE_CLIENT_ID` / `YOUTUBE_CLIENT_SECRET` / `YOUTUBE_REFRESH_TOKEN` are not set, `--upload` is a no-op
(the video is still rendered locally; upload is skipped with a warning). Upload manually via YouTube Studio.
