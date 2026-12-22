#!/usr/bin/env node
// Upload a zip to an existing Chrome Web Store item and submit it for review, signed in as a Google service account
// (no OAuth refresh token to expire). The service account must be added to the publisher's group in the developer
// dashboard. A new item can't be created this way: upload the first zip in the dashboard by hand.
//
// usage: CHROME_SERVICE_ACCOUNT_JSON='{...}' CHROME_EXTENSION_ID=<32 letters> node scripts/cws-publish.mjs <zip>
//        [--no-publish]   upload only, leave it as a draft
import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const [zipPath, ...flags] = process.argv.slice(2);
const itemId = process.env.CHROME_EXTENSION_ID ?? "";
const saJson = process.env.CHROME_SERVICE_ACCOUNT_JSON ?? "";
if (!zipPath || !/^[a-p]{32}$/.test(itemId) || !saJson) {
  console.error("Need a zip path, CHROME_EXTENSION_ID and CHROME_SERVICE_ACCOUNT_JSON.");
  process.exit(2);
}

const b64url = (data) => Buffer.from(data).toString("base64url");

async function accessToken() {
  const sa = JSON.parse(saJson);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/chromewebstore",
      aud: sa.token_uri,
      iat: now,
      exp: now + 600,
    }),
  );
  const signature = createSign("RSA-SHA256").update(`${head}.${claims}`).sign(sa.private_key, "base64url");
  const res = await fetch(sa.token_uri, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${head}.${claims}.${signature}`,
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`token: ${res.status} ${JSON.stringify(body)}`);
  return body.access_token;
}

const token = await accessToken();
const api = async (method, url, body) => {
  const res = await fetch(url, {
    method,
    body,
    headers: { authorization: `Bearer ${token}`, "x-goog-api-version": "2" },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${JSON.stringify(json)}`);
  return json;
};
const base = "https://www.googleapis.com/chromewebstore/v1.1/items";

let upload = await api(
  "PUT",
  `https://www.googleapis.com/upload/chromewebstore/v1.1/items/${itemId}`,
  readFileSync(zipPath),
);
for (let i = 0; upload.uploadState === "IN_PROGRESS" && i < 30; i++) {
  await sleep(2000);
  upload = await api("GET", `${base}/${itemId}?projection=DRAFT`);
}
console.log("upload:", upload.uploadState, upload.itemError ? JSON.stringify(upload.itemError) : "");
if (upload.uploadState !== "SUCCESS") process.exit(1);
if (flags.includes("--no-publish")) process.exit(0);

const publish = await api("POST", `${base}/${itemId}/publish`);
console.log(
  "publish:",
  JSON.stringify(publish.status),
  publish.statusDetail ? JSON.stringify(publish.statusDetail) : "",
);
if (!publish.status?.some((s) => s === "OK" || s === "ITEM_PENDING_REVIEW")) process.exit(1);
