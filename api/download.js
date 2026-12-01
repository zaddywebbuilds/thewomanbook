import crypto from "node:crypto";

const FILENAME = "The-Woman-He-Never-Wants-To-Lose.pdf";

function safeEquals(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  // timingSafeEqual throws on a length mismatch, so check that first.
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
  const ebookUrl = process.env.EBOOK_URL;

  if (!signingSecret || !ebookUrl) {
    return res.status(500).send("Downloads are not configured yet.");
  }

  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) {
    return res.status(410).send("This download link has expired. Please contact support.");
  }

  const expected = crypto
    .createHmac("sha256", signingSecret)
    .update(`${reference}.${expiresAt}`)
    .digest("base64url");

  if (!safeEquals(signature, expected)) {
    return res.status(403).send("This download link is not valid.");
  }

  // EBOOK_URL is read server-side only, so the storage location is never
  // exposed to the buyer.
  let upstream;
  try {
    upstream = await fetch(ebookUrl);
  } catch {
    return res.status(502).send("The file is temporarily unavailable.");
  }
  if (!upstream.ok) {
    return res.status(502).send("The file is temporarily unavailable.");
  }

  const body = Buffer.from(await upstream.arrayBuffer());

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${FILENAME}"`);
  res.setHeader("Content-Length", String(body.length));
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(200).send(body);
}
