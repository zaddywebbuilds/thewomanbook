import { handleSchedule } from "@vercel/schedules";
import { listUnconverted, markSent } from "../lib/leads.js";
import { SEQUENCE } from "../lib/messages.js";
import { send } from "../lib/mail.js";

// A private scheduled function: it has no public URL and only Vercel's
// scheduler can invoke it, so there is no secret to store or rotate.
// The trigger is declared in vercel.json under `schedules`.

// Nothing older than this is chased. A woman who looked at the page a
// fortnight ago and said nothing has answered the question.
const GIVE_UP_AFTER_DAYS = 14;

// A ceiling per run, so a backlog or a retry cannot empty the sending
// quota in one go. The next run picks up whatever is left.
const MAX_PER_RUN = 80;

function minutesSince(iso) {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return Infinity;
  return (Date.now() - then) / 60000;
}

/** The first message this lead is due and has not already been sent. */
export function nextMessageFor(record) {
  const sent = Array.isArray(record.sent) ? record.sent : [];
  const age = minutesSince(record.createdAt);
  if (age > GIVE_UP_AFTER_DAYS * 24 * 60) return null;

  for (const message of SEQUENCE) {
    if (sent.includes(message.id)) continue;
    // Due, and still the earliest one outstanding. If she is already
    // past the 24h mark we send the first nudge now and the second on
    // a later run, rather than both at once.
    return age >= message.afterMinutes ? message : null;
  }
  return null;
}

export const POST = handleSchedule(async (metadata) => {
  const summary = { run: metadata.executionId, considered: 0, sent: 0, failed: 0, skipped: 0 };

  let leads;
  try {
    leads = await listUnconverted();
  } catch (error) {
    console.error("Follow-up could not read the lead store:", error);
    return;
  }

  summary.considered = leads.length;

  for (const record of leads) {
    if (summary.sent >= MAX_PER_RUN) break;

    const message = nextMessageFor(record);
    if (!message) {
      summary.skipped += 1;
      continue;
    }

    const result = await send({
      to: record.email,
      subject: message.subject,
      text: message.text,
      tags: [{ name: "kind", value: "abandoned-checkout" }],
    });

    if (result.sent) {
      // Recorded only after Resend accepts it, so a failure here means
      // the next run tries again rather than silently dropping her.
      await markSent(record, message.id);
      summary.sent += 1;
    } else if (result.reason === "no_api_key" || result.reason === "no_from_address") {
      // Not configured yet. Say so once and stop, rather than walking
      // the whole list to fail on every one of them.
      console.warn(`Follow-up is not configured (${result.reason}); nothing was sent.`);
      return;
    } else {
      summary.failed += 1;
      console.error(`Follow-up to a lead failed: ${result.reason}`, result.detail || "");
    }
  }

  console.log(JSON.stringify({ event: "followup_run", ...summary }));
});
