import crypto from "node:crypto";

const PIXEL_ID = process.env.META_PIXEL_ID || "1108248042070930";
const PIXEL_ID_2 = process.env.META_PIXEL_ID_2 || "1481495427449113";
// Graph versions are retired about two years after release, so this is
// overridable without a code change when the default ages out.
const API_VERSION = process.env.META_API_VERSION || "v23.0";

// Meta requires every identifier to be normalised, then SHA-256 hashed.
// Hashing an empty value would send a hash of "" and pollute matching,
// so anything blank is dropped instead.
function hash(value) {
  if (!value) return null;
  const normalised = String(value).trim().toLowerCase();
  if (!normalised) return null;
  return crypto.createHash("sha256").update(normalised).digest("hex");
}

// Nigerian numbers arrive as 080…, 23480… or +23480…. Meta wants digits
// with the country code and no punctuation.
function hashPhone(raw) {
  if (!raw) return null;
  let digits = String(raw).replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("0") && digits.length === 11) digits = "234" + digits.slice(1);
  if (digits.length < 10) return null;
  return crypto.createHash("sha256").update(digits).digest("hex");
}

function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded) return forwarded.split(",")[0].trim();
  return req.socket?.remoteAddress || undefined;
}

/**
 * Reports a confirmed purchase to Meta from the server.
 *
 * event_id carries the Paystack reference, which the browser pixel also
 * sends as eventID, so Meta treats the two reports as one sale.
 *
 * Never throws: a reporting failure must not cost the buyer their
 * download. Returns a small result object for logging.
 */
export async function reportPurchase({ req, reference, email, phone, firstName, lastName, value, currency, fbp, fbc, sourceUrl }) {
  const token = process.env.META_CAPI_TOKEN;
  if (!token) return { sent: false, reason: "no_token" };

  const userData = {
    client_ip_address: clientIp(req),
    client_user_agent: req.headers["user-agent"] || undefined,
  };

  const em = hash(email);
  const ph = hashPhone(phone);
  const fn = hash(firstName);
  const ln = hash(lastName);

  if (em) userData.em = [em];
  if (ph) userData.ph = [ph];
  if (fn) userData.fn = [fn];
  if (ln) userData.ln = [ln];
  // These two cookies are what let Meta tie the sale back to the ad
  // click, so they matter more than any hashed field here.
  if (fbp) userData.fbp = fbp;
  if (fbc) userData.fbc = fbc;

  const payload = {
    // Same caveat as TikTok: events carrying a test code appear in Test
    // Events and do not count as conversions. Remove before going live.
    ...(process.env.META_TEST_EVENT_CODE
      ? { test_event_code: process.env.META_TEST_EVENT_CODE }
      : {}),
    data: [
      {
        event_name: "Purchase",
        event_time: Math.floor(Date.now() / 1000),
        event_id: reference,
        action_source: "website",
        event_source_url: sourceUrl,
        user_data: userData,
        custom_data: {
          currency,
          value,
          content_name: "The Woman He Never Wants to Lose",
        },
      },
    ],
  };

  async function sendToPixel(pixelId, accessToken) {
    if (!accessToken) return { sent: false, reason: "no_token" };
    try {
      const response = await fetch(
        `https://graph.facebook.com/${API_VERSION}/${pixelId}/events?access_token=${encodeURIComponent(accessToken)}`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }
      );
      const body = await response.json().catch(() => null);
      if (!response.ok) return { sent: false, reason: "rejected", status: response.status, detail: body?.error?.message };
      return { sent: true, received: body?.events_received ?? 0 };
    } catch (err) {
      return { sent: false, reason: "network", detail: err.message };
    }
  }

  const [r1, r2] = await Promise.all([
    sendToPixel(PIXEL_ID, token),
    sendToPixel(PIXEL_ID_2, process.env.META_CAPI_TOKEN_2 || token),
  ]);
  return r1.sent ? r1 : r2;
}
