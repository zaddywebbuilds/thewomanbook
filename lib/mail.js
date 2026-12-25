// Email goes out through Resend, the messaging integration on the
// Vercel Marketplace. Install it with:
//
//   vercel integration add resend/resend-email
//
// which sets RESEND_API_KEY on the project. MAIL_FROM must be an
// address at a domain you have verified in Resend — Resend will not
// send from a *.vercel.app address, so the site needs its own domain
// before any of this delivers to a stranger's inbox.
//
// Called with no key configured, every function here no-ops and says so
// rather than throwing, so a missing key can never break a checkout or
// a download.

const ENDPOINT = "https://api.resend.com/emails";

function from() {
  return process.env.MAIL_FROM;
}

/** The public origin, for links inside an email. */
export function siteUrl() {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return vercel ? `https://${vercel}` : "";
}

/**
 * Sends one email. Resolves to { sent, reason } rather than throwing:
 * callers are payment and scheduling paths where a mail failure must
 * never take the surrounding work down with it.
 */
export async function send({ to, subject, text, html, replyTo, tags }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { sent: false, reason: "no_api_key" };
  if (!from()) return { sent: false, reason: "no_from_address" };
  if (!to) return { sent: false, reason: "no_recipient" };

  const body = {
    from: from(),
    to: [to],
    subject,
    text,
    reply_to: replyTo || process.env.SUPPORT_EMAIL || undefined,
  };
  if (html) body.html = html;
  if (tags) body.tags = tags;

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      // Resend puts the reason in the body; keep it for the logs but
      // never let it reach the caller's response.
      const detail = await response.text().catch(() => "");
      return { sent: false, reason: `http_${response.status}`, detail: detail.slice(0, 300) };
    }

    const data = await response.json().catch(() => ({}));
    return { sent: true, id: data.id || null };
  } catch (error) {
    return { sent: false, reason: "request_failed", detail: String(error).slice(0, 300) };
  }
}
