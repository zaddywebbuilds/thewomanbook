import crypto from "node:crypto";
import { get } from "@vercel/blob";

const FILENAME = "The-Woman-He-Never-Wants-To-Lose.pdf";
const BLOB_PATH = process.env.EBOOK_PATHNAME || "ebook.pdf";

function safeEquals(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  // timingSafeEqual throws on a length mismatch, so compare lengths first.
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export default async function handler(req, res) {
  const token = String(req.query.t || "");
  const parts = token.split(".");

  if (parts.length !== 3) {
    return res.status(400).send("This download link is not valid.");
  }

  const [reference, expiresRaw, signature] = parts;
  const signingSecret = process.env.DOWNLOAD_SIGNING_SECRET;

  if (!signingSecret) {
    return res.status(500).send("Downloads are not configured yet.");
  }

  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) {
    return res.status(410).send("This download link has expired. Email jenniferogb@outlook.com and we will send you a new one.");
  }

  const expected = crypto
    .createHmac("sha256", signingSecret)
    .update(`${reference}.${expiresAt}`)
    .digest("base64url");

  // Signing covers reference and expiry together, so neither can be
  // edited without invalidating the token.
  if (!safeEquals(signature, expected)) {
    return res.status(403).send("This download link is not valid.");
  }

  // The store is private: these bytes are readable only with the store
  // token, which stays on the server. The buyer never sees a blob URL.
  let result;
  try {
    result = await get(BLOB_PATH, {
      access: "private",
      token: process.env.BLOB_READ_WRITE_TOKEN,
    });
  } catch {
    return res.status(502).send("The file is temporarily unavailable.");
  }

  if (!result) {
    return res.status(404).send("The file could not be found.");
  }

  const body = Buffer.from(await new Response(result.stream).arrayBuffer());

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${FILENAME}"`);
  res.setHeader("Content-Length", String(body.length));
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(200).send(body);
}
