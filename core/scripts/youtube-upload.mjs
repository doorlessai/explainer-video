#!/usr/bin/env node
/**
 * explainer-video · core/scripts/youtube-upload.mjs
 * Auto-upload a finished explainer video to YouTube using OAuth 2.0.
 *
 * Requires (as env vars or .env):
 *   YOUTUBE_CLIENT_ID     — OAuth 2.0 client ID (Google Cloud Console)
 *   YOUTUBE_CLIENT_SECRET — OAuth 2.0 client secret
 *   YOUTUBE_REFRESH_TOKEN — refresh token obtained via OAuth consent flow
 *
 * No external LLM API. Uses googleapis (YouTube Data API v3).
 *
 * Setup (one-time):
 *   1. Create a project in Google Cloud Console, enable YouTube Data API v3.
 *   2. Create OAuth 2.0 credentials (Desktop app), get client_id + client_secret.
 *   3. Run the OAuth consent flow to obtain a refresh token (see YOUTUBE_UPLOAD.md).
 *   4. Set the three env vars above.
 *
 * Usage:
 *   node core/scripts/youtube-upload.mjs out/my-video.mp4 --title "..." --description "..." --tags "ai,explainer" --privacy public
 */

import { google } from "googleapis";
import fs from "node:fs";
import path from "node:path";

const SCOPES = ["https://www.googleapis.com/auth/youtube.upload"];

let oauth2Client = null;

function getOAuth2Client() {
  if (oauth2Client) return oauth2Client;
  const clientId = process.env.YOUTUBE_CLIENT_ID;
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET;
  const refreshToken = process.env.YOUTUBE_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) {
    return null;
  }
  oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  return oauth2Client;
}

/**
 * Ensure we have a valid access token (refreshes using refresh_token if needed).
 */
async function getAccessToken() {
  const client = getOAuth2Client();
  if (!client) throw new Error("YouTube credentials not configured. Set YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN.");
  const { token } = await client.getAccessToken();
  return token;
}

/**
 * Upload a video file to YouTube.
 * Returns the uploaded video resource (with id, etc.) or null on failure.
 */
export async function uploadVideo(filePath, {
  title = "Explainer Video",
  description = "",
  tags = [],
  categoryId = "22", // People & Blogs
  privacyStatus = "private",
} = {}) {
  const accessToken = await getAccessToken();
  const youtube = google.youtube({ version: "v3", auth: accessToken });

  if (!fs.existsSync(filePath)) {
    throw new Error(`Video file not found: ${filePath}`);
  }

  const fileSize = fs.statSync(filePath).size;
  const fileName = path.basename(filePath);

  // YouTube supports resumable uploads; we use the simple insert with media body
  // for files under ~5GB. For larger files, chunked/resumable is needed.
  const res = await youtube.videos.insert({
    part: ["snippet", "status"],
    requestBody: {
      snippet: {
        title: title.slice(0, 100),
        description: description.slice(0, 5000),
        tags: tags.slice(0, 500),
        categoryId,
      },
      status: {
        privacyStatus,
        selfDeclaredMadeForKids: false,
      },
    },
    media: {
      body: fs.createReadStream(filePath),
    },
  });

  return res.data;
}

/*----------------------------------------------------------------------
  CLI wrapper.
----------------------------------------------------------------------*/
const isMain = process.argv[1] && path.basename(process.argv[1]) === "youtube-upload.mjs";
if (isMain) {
  const args = process.argv.slice(2);
  const filePath = args.find((a) => !a.startsWith("-"));
  const getOpt = (f, d = null) => {
    const i = args.indexOf(f);
    return i >= 0 && i + 1 < args.length ? args[i + 1] : d;
  };
  const title = getOpt("--title", "Explainer Video");
  const description = getOpt("--description", "");
  const tagsFlag = getOpt("--tags", "");
  const tags = tagsFlag ? tagsFlag.split(",").map((t) => t.trim()).filter(Boolean) : [];
  const privacy = getOpt("--privacy", "private");

  uploadVideo(filePath, { title, description, tags, privacyStatus: privacy })
    .then((data) => {
      console.log(`✓ Uploaded to YouTube: https://youtube.com/watch?v=${data.id}`);
      process.exit(0);
    })
    .catch((e) => {
      console.error("youtube-upload error:", e.message);
      process.exit(1);
    });
}
