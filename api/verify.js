import crypto from "node:crypto";
import { reportPurchase as reportToMeta } from "../lib/capi.js";
import { reportPurchase as reportToTikTok } from "../lib/tiktok.js";
import { markConverted } from "../lib/leads.js";
import { send } from "../lib/mail.js";
import { receipt } from "../lib/messages.js";

// Paystack reports amounts in kobo. NGN 5,000 = 500000.
const EXPECTED_KOBO = 500000;
const EXPECTED_CURRENCY = "NGN";
const LINK_TTL_MS = 24 * 60 * 60 * 1000;

function signToken(reference, expiresAt, secret) {
  return crypto
    .createHmac("sha256", secret)
    .update(`${reference}.${expiresAt}`)
    .digest("base64url");
}

export default async function handler(req, res) {
  const reference = String(req.query.reference || "");

  // Reject anything that is not a plausible Paystack reference before
  // spending a call on it.
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(reference)) {
    return res.status(400).json({ ok: false, error: "Invalid reference." });
  }

  const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
  const signingSecret = process.env.DOWNLOAD_SIGNING_SECRET;

  if (!paystackSecret || !signingSecret) {
    return res
      .status(500)
      .json({ ok: false, error: "Payment verification is not configured yet." });
  }

  let payload;
  try {
    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${paystackSecret}` } }
    );
    payload = await response.json();
  } catch {
    return res
      .status(502)
      .json({ ok: false, error: "Could not reach Paystack. Please try again." });
  }

  const tx = payload && payload.data;
  if (!payload || payload.status !== true || !tx) {
    return res.status(404).json({ ok: false, error: "Transaction not found." });
  }
  if (tx.status !== "success") {
    return res.status(402).json({ ok: false, error: "This payment was not completed." });
  }

  // Guard against a transaction that succeeded for the wrong amount or
  // in another currency, which would otherwise unlock the download.
  if (tx.currency !== EXPECTED_CURRENCY || Number(tx.amount) < EXPECTED_KOBO) {
    return res.status(402).json({ ok: false, error: "Payment amount does not match." });
  }

  const expiresAt = Date.now() + LINK_TTL_MS;
  const token = `${reference}.${expiresAt}.${signToken(reference, expiresAt, signingSecret)}`;

  // Report the sale from here, where it is known to be real.
  // Awaited so the serverless instance is not frozen mid-request, but a
  // failure only gets logged: the buyer still gets their download.
  const customer = tx.customer || {};
  const proto = req.headers["x-forwarded-proto"] || "https";
  const host = req.headers["x-forwarded-host"] || req.headers.host;

  const param = (name) => (typeof req.query[name] === "string" ? req.query[name] : undefined);
  const shared = {
    req,
    reference,
    email: customer.email,
    phone: customer.phone || tx.metadata?.whatsapp,
    value: Number(tx.amount) / 100,
    currency: tx.currency,
    sourceUrl: `${proto}://${host}/thank-you`,
  };

  // Both networks are reported together rather than one after the
  // other, so a slow or hanging call to one does not delay the buyer's
  // download behind the other.
  const [meta, tiktok] = await Promise.all([
    reportToMeta({
      ...shared,
      firstName: customer.first_name,
      lastName: customer.last_name,
      fbp: param("fbp"),
      fbc: param("fbc"),
    }),
    reportToTikTok({
      ...shared,
      ttclid: param("ttclid"),
      ttp: param("ttp"),
      externalId: param("xid"),
    }),
  ]);

  // Take the buyer off the follow-up list before anything else can go
  // wrong. Chasing somebody who has already paid reads as incompetence
  // and invites a refund, so this failing is worth a loud log.
  try {
    await markConverted({ email: customer.email, reference });
  } catch (error) {
    console.error("Could not mark the lead converted:", error);
  }

  // The page promises "download link sent to your email", and a buyer
  // who closes the tab has nothing without it. Failure is logged, never
  // surfaced: she already has the link on screen either way.
  if (customer.email) {
    const mail = await send({
      to: customer.email,
      ...receipt({ downloadUrl: `/api/download?t=${encodeURIComponent(token)}` }),
      tags: [{ name: "kind", value: "receipt" }],
    });
    if (!mail.sent && mail.reason !== "no_api_key") {
      console.error("Could not email the download link:", mail);
    }
  }

  if (!meta.sent && meta.reason !== "no_token") {
    console.error("Meta Conversions API did not accept the purchase:", meta);
  }
  if (!tiktok.sent && tiktok.reason !== "no_token") {
    console.error("TikTok Events API did not accept the purchase:", tiktok);
  }

  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).json({
    ok: true,
    download: `/api/download?t=${encodeURIComponent(token)}`,
    email: customer.email || null,
  });
}
