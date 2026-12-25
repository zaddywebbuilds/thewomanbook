import crypto from "node:crypto";
import { put, get, list } from "@vercel/blob";

// Everything here lives in the same private Blob store as the PDF, so a
// buyer's address is readable only with the store token, which never
// leaves the server. Nothing under this prefix is ever public.
const PREFIX = "leads/";

// A lead is kept for this long. After it, the record is of no use for
// follow-up and holding somebody's address serves no purpose, so Blob
// deletes it for us.
const RETAIN_DAYS = 90;

function token() {
  return process.env.BLOB_READ_WRITE_TOKEN;
}

// The address decides the pathname, so a woman who opens the checkout
// three times has one record rather than three, and a second visit can
// find the first without a search.
function pathFor(email) {
  const normalised = String(email).trim().toLowerCase();
  const digest = crypto.createHash("sha256").update(normalised).digest("hex");
  return `${PREFIX}${digest}.json`;
}

async function read(pathname) {
  try {
    // useCache must stay off. Blob caches reads, and every caller here
    // acts on freshness: a cached copy taken before markConverted ran
    // reports a buyer as unconverted and gets her chased for a sale she
    // has already made.
    const result = await get(pathname, {
      access: "private",
      useCache: false,
      token: token(),
    });
    if (!result) return null;
    const text = await new Response(result.stream).text();
    return JSON.parse(text);
  } catch {
    // A missing or unreadable record is treated as absent. The caller
    // then writes a fresh one, which is the right outcome either way.
    return null;
  }
}

async function write(pathname, record) {
  await put(pathname, JSON.stringify(record), {
    access: "private",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
    ttlDays: RETAIN_DAYS,
    token: token(),
  });
  return record;
}

/**
 * Called when somebody submits the checkout form, before payment.
 * Returning to the checkout updates the record instead of replacing it,
 * so `createdAt` keeps pointing at the first attempt and the follow-up
 * schedule is measured from when she first tried.
 */
export async function recordAttempt({ email, whatsapp }) {
  if (!email || !token()) return null;
  const pathname = pathFor(email);
  const now = new Date().toISOString();
  const existing = await read(pathname);

  const record = existing
    ? { ...existing, lastAttemptAt: now, attempts: (existing.attempts || 1) + 1 }
    : {
        email: String(email).trim().toLowerCase(),
        createdAt: now,
        lastAttemptAt: now,
        attempts: 1,
        converted: false,
        convertedAt: null,
        reference: null,
        sent: [],
      };

  // Only fill the number in; never blank out one we already hold
  // because she left the optional field empty the second time.
  if (whatsapp) record.whatsapp = String(whatsapp).trim();

  return write(pathname, record);
}

/**
 * Called from the payment verifier once Paystack has confirmed the sale.
 * A converted lead is never written to again by the follow-up job, so
 * marking it here is what stops a buyer being chased for not buying.
 */
export async function markConverted({ email, reference }) {
  if (!email || !token()) return null;
  const pathname = pathFor(email);
  const existing = await read(pathname);

  // Somebody can buy without the form ever reaching us — a retried
  // payment, say — so record the conversion either way. It costs one
  // write and it keeps a later follow-up from going out.
  const now = new Date().toISOString();
  const record = {
    ...(existing || {
      email: String(email).trim().toLowerCase(),
      createdAt: now,
      attempts: 0,
      sent: [],
    }),
    converted: true,
    convertedAt: now,
    reference: reference || null,
  };

  return write(pathname, record);
}

/**
 * Every lead that has not bought. The follow-up job decides which of
 * them are due; this only gathers them.
 */
export async function listUnconverted({ limit = 1000 } = {}) {
  if (!token()) return [];
  const { blobs } = await list({ prefix: PREFIX, limit, token: token() });

  const records = await Promise.all(blobs.map((blob) => read(blob.pathname)));
  return records
    .map((record, i) => (record ? { ...record, pathname: blobs[i].pathname } : null))
    .filter((record) => record && !record.converted);
}

/**
 * Records which follow-up has gone out, so a retry or an overlapping run
 * of the job cannot send the same message to the same woman twice.
 */
export async function markSent(record, messageId) {
  const sent = Array.isArray(record.sent) ? record.sent : [];
  if (sent.includes(messageId)) return record;
  const updated = { ...record, sent: [...sent, messageId], lastSentAt: new Date().toISOString() };
  delete updated.pathname;
  await write(record.pathname, updated);
  return updated;
}
