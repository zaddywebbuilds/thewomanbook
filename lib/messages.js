import { siteUrl } from "./mail.js";

// The two follow-ups, and the receipt. Kept in one file so the wording
// can be edited without touching any of the logic that sends it.
//
// Deliberately plain: no countdown, no invented scarcity, no "last
// chance". The page stopped doing that and the email must not start.
// A woman who opened the checkout and walked away is deciding whether
// to trust a stranger with NGN 5,000, so the job of these messages is
// to make leaving easy and coming back easier.

function support() {
  return process.env.SUPPORT_EMAIL || "jenniferogb@outlook.com";
}

/** Sent the moment a payment is confirmed. */
export function receipt({ downloadUrl }) {
  const url = `${siteUrl()}${downloadUrl}`;
  return {
    subject: "Your copy of The Woman He Never Wants to Lose",
    text: `Thank you — your payment went through.

Download your copy here:
${url}

That link works for 24 hours. Save the PDF somewhere you will find it
again; it is yours to keep and you can read it on your phone.

Start with Day Zero, the self-assessment at the front. Ten honest
statements, five minutes. You will rate yourself again on Day 30, 60
and 90, and seeing your own handwriting change is most of the point.

If the link has expired by the time you open this, or anything else
goes wrong, reply to this email and I will send the file by hand.

Counsellor Mrs. Jennifer
${support()}`,
  };
}

/**
 * About an hour after she opened the checkout and did not pay.
 * Short on purpose. The most common reason is an interruption, not an
 * objection, so the main job is to hand back the link.
 */
export function firstNudge() {
  return {
    id: "nudge-1h",
    afterMinutes: 60,
    subject: "You left this behind",
    text: `You started checking out for The Woman He Never Wants to Lose and
did not finish. No pressure at all — but if something simply got in the
way, here is the page again:

${siteUrl()}

Three full pages of the book are on there to read before you pay, so
you can judge the writing yourself rather than take my word for it.

If something put you off, I would genuinely like to know what. Reply to
this email and tell me. I read them.

Counsellor Mrs. Jennifer
${support()}`,
  };
}

/**
 * A day later, once. This one answers the objection rather than
 * repeating the offer, and it is the last message she gets.
 */
export function secondNudge() {
  return {
    id: "nudge-24h",
    afterMinutes: 24 * 60,
    subject: "The honest answer to the question you are probably asking",
    text: `You looked at the book yesterday and did not buy. I think I know
the question, because it is the right one to ask: how do I know this is
real and not another ebook that takes my money?

So, plainly:

- Three full pages of the actual PDF are on the sales page. Not a
  mock-up of a cover. Read them and judge the writing.
- Payment runs through Paystack. Your card details never touch my site.
- If you buy it and it was not worth NGN 5,000, email me within seven
  days and I refund you. You do not have to explain yourself and you
  keep the PDF.
- This address is a real inbox. Reply to it and you get me.

${siteUrl()}

That is everything I can offer without you taking a small risk. If it
is still not for you, that is completely fine — this is the last email
you will get from me about it.

Counsellor Mrs. Jennifer
${support()}`,
  };
}

/** In order. The follow-up job walks this list for each lead. */
export const SEQUENCE = [firstNudge(), secondNudge()];
