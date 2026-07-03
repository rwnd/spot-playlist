import { config as loadEnv } from "dotenv";
import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { resolve } from "node:path";
import { URL } from "node:url";

const envPath = resolve(process.cwd(), ".env.probe");
loadEnv({ path: envPath });

const clientId = process.env.SPOTIFY_CLIENT_ID;
const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  throw new Error("Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET in .env.probe");
}

const redirectUri = "http://127.0.0.1:8787/callback";
const scopes = [
  "playlist-read-private",
  "playlist-read-collaborative",
  "playlist-modify-public",
  "playlist-modify-private",
  "user-read-private",
  "user-read-email",
  "user-library-read",
].join(" ");

function base64Url(input: Buffer): string {
  return input
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

const codeVerifier = base64Url(randomBytes(48));
const codeChallenge = base64Url(
  createHash("sha256").update(codeVerifier).digest(),
);
const state = base64Url(randomBytes(12));

const authUrl = new URL("https://accounts.spotify.com/authorize");
authUrl.searchParams.set("client_id", clientId);
authUrl.searchParams.set("response_type", "code");
authUrl.searchParams.set("redirect_uri", redirectUri);
authUrl.searchParams.set("scope", scopes);
authUrl.searchParams.set("state", state);
authUrl.searchParams.set("code_challenge_method", "S256");
authUrl.searchParams.set("code_challenge", codeChallenge);

console.log("Open this URL in your browser:");
console.log(authUrl.toString());
console.log("\nWaiting for callback on http://127.0.0.1:8787/callback ...");

const server = createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1:8787");
    if (reqUrl.pathname !== "/callback") {
      res.statusCode = 404;
      res.end("Not found");
      return;
    }
    const returnedState = reqUrl.searchParams.get("state");
    const code = reqUrl.searchParams.get("code");
    if (!code || returnedState !== state) {
      res.statusCode = 400;
      res.end("Invalid callback parameters");
      return;
    }

    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: codeVerifier,
    });

    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    const tokenJson = (await tokenRes.json()) as Record<string, unknown>;

    if (!tokenRes.ok || typeof tokenJson.refresh_token !== "string") {
      res.statusCode = 500;
      res.end("Token exchange failed. Check terminal for details.");
      console.error("Token response:", tokenRes.status, tokenJson);
      return;
    }

    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html");
    res.end("<h1>Success</h1><p>You can close this tab and copy the refresh token from terminal.</p>");

    console.log("\nRefresh token (paste into .env.probe as SPOTIFY_REFRESH_TOKEN):");
    console.log(tokenJson.refresh_token);
    server.close();
  } catch (error) {
    res.statusCode = 500;
    res.end("Unexpected error");
    console.error(error);
  }
});

server.listen(8787, "127.0.0.1");
