import crypto from "node:crypto";

const PIXEL_ID = process.env.TIKTOK_PIXEL_ID || "DC7TK2JC77U703IH2TV0";
const ENDPOINT = "https://business-api.tiktok.com/open_api/v1.3/event/track/";

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

// Email: trimmed and lowercased before hashing. A blank value is
// dropped rather than sent as a hash of the empty string.
function hashEmail(raw) {
  if (!raw) return undefined;
  const normalised = String(raw).trim().toLowerCase();
  return normalised ? sha256(normalised) : undefined;
}

// TikTok wants E.164 — the leading plus included — which is why this
// differs from the Meta helper, where the plus is stripped.
function hashPhone(raw) {
  if (!raw) return undefined;
  let digits = String(raw).replace(/\D/g, "");
  if (!digits) return undefined;
  if (digits.startsWith("0") && digits.length === 11) digits = "234" + digits.slice(1);
  if (digits.length < 10) return undefined;
  return sha256("+" + digits);
}

function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded) return forwarded.split(",")[0].trim();
  return req.socket?.remoteAddress || undefined;
}

/**
 * Reports a confirmed purchase to TikTok from the server.
 *
 * event_id carries the Paystack reference, which the browser pixel also
 * sends, so TikTok treats both reports as one sale.
 *
 * Never throws: reporting must not cost the buyer their download.
 */
export async function reportPurchase({ req, reference, email, phone, externalId, value, currency, ttclid, ttp, sourceUrl }) {
  const token = process.env.TIKTOK_ACCESS_TOKEN;
  if (!token) return { sent: false, reason: "no_token" };

  const user = {
    ip: clientIp(req),
    user_agent: req.headers["user-agent"] || undefined,
  };

  const em = hashEmail(email);
  const ph = hashPhone(phone);
  if (em) user.email = em;
  if (ph) user.phone = ph;
  // Hashed here from the same raw value the browser hashed, so both
  // reports carry an identical external_id.
  if (externalId) user.external_id = sha256(String(externalId));
  // The click id is what ties the sale to the ad that produced it.
  if (ttclid) user.ttclid = ttclid;
  if (ttp) user.ttp = ttp;

  const payload = {
    event_source: "web",
    event_source_id: PIXEL_ID,
    // Present only while a test code is configured. Events carrying it
    // show up in Test Events and are NOT counted as real conversions,
    // so the variable must be removed before running live ads.
    ...(process.env.TIKTOK_TEST_EVENT_CODE
      ? { test_event_code: process.env.TIKTOK_TEST_EVENT_CODE }
      : {}),
    data: [
      {
        event: "Purchase",
        event_time: Math.floor(Date.now() / 1000),
        event_id: reference,
        user,
        properties: {
          currency,
          value,
          contents: [
            {
              content_id: "the-woman-he-never-wants-to-lose",
              content_name: "The Woman He Never Wants to Lose",
              content_type: "product",
              quantity: 1,
              price: value,
            },
          ],
        },
        page: { url: sourceUrl },
      },
    ],
  };

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Access-Token": token, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await response.json().catch(() => null);
    // TikTok answers HTTP 200 even when it rejects the event; the real
    // outcome is in body.code, where 0 means accepted.
    if (!response.ok || (body && body.code !== 0)) {
      return { sent: false, reason: "rejected", status: response.status, code: body?.code, detail: body?.message };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: "network", detail: err.message };
  }
}
