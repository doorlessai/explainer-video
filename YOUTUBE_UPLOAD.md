# YouTube Auto-Post — OAuth Limitation

## Status: NOT implemented by default

`generate-video.mjs` does **not** auto-post finished videos to YouTube. Auto-posting requires an OAuth 2.0 user-consent flow:

1. Create a Google Cloud Console project and enable the YouTube Data API v3.
2. Create OAuth 2.0 credentials (Desktop app / Web application) and obtain a `client_id` + `client_secret`.
3. Run an OAuth consent flow to get a refresh token (user must sign in and grant `https://www.googleapis.com/auth/youtube.upload`).
4. Store the refresh token locally (never commit it) and call `videos.insert` with `part=status,snippet` + the generated MP4.

Because this requires interactive user consent and private credentials that differ per channel, it is intentionally left out of the repo. The repo generates the MP4 locally; uploading is a manual step (YouTube Studio) until you wire in your own OAuth credentials.

## Hook point

To add auto-posting, extend `generate-video.mjs` after `buildCompleteFilm` resolves:

```js
await uploadToYouTube({ videoPath: result.outMp4, title: script.topic, description: script.narration });
```

Implement `uploadToYouTube` with the Google `googleapis` `youtube.videos().insert()` resumable upload using your stored OAuth refresh token.

## Known crawl limitations (research step)

- **Reddit** returns 403 to unauthenticated scraping — blocked gracefully, falls back to topic bank.
- **Google Trends** RSS endpoints return 404/blocked — blocked gracefully, falls back to topic bank.
- **YouTube** search-results HTML (`ytInitialData`) works and extracts `videoId`/`title`/`channel` for reference videos.

All research sources are wrapped in try/catch; the pipeline never fails when a source is blocked.
