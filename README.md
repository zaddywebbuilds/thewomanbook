# The Woman He Never Wants to Lose

Sales page and paid download for the 90-lesson handbook by Counsellor Mrs. Jennifer. NGN 5,000, one-time.

```
public/          static site (index.html, thank-you.html, img/)
api/verify.js    confirms a payment with Paystack, issues a signed link
api/download.js  checks the signature, streams the PDF
private/         the PDF, local only — never committed
source-images/   original photography before web conversion
```

## How a purchase works

1. The checkout sheet on `index.html` opens Paystack Inline using the **public** key.
2. On success Paystack returns a reference and the buyer lands on `thank-you.html?ref=…`.
3. That page calls `/api/verify`, which asks Paystack whether the reference really was paid, in NGN, for at least 500000 kobo.
4. On success the function returns a link signed with HMAC-SHA256 and valid for 24 hours.
5. `/api/download` re-checks the signature and expiry, then fetches the PDF server-side and streams it.

The buyer never sees where the PDF is stored, and a reference that was not paid unlocks nothing.

## Environment variables

Set these in the Vercel dashboard under **Settings → Environment Variables**. Never put them in a file in this repo — it is public.

| Name | What it is |
|---|---|
| `PAYSTACK_SECRET_KEY` | Your `sk_live_…` key from the Paystack dashboard. |
| `DOWNLOAD_SIGNING_SECRET` | Any long random string. Generate with `openssl rand -base64 32`. |
| `EBOOK_URL` | The private URL the PDF is stored at. Read server-side only. |
| `BLOB_READ_WRITE_TOKEN` | Set automatically by Vercel Blob. Also stores the lead records. |
| `RESEND_API_KEY` | Set automatically by the Resend integration. Without it, no email is sent and nothing else breaks. |
| `MAIL_FROM` | The address email is sent from, e.g. `jennifer@yourdomain.com`. Must be at a domain verified in Resend. |
| `SUPPORT_EMAIL` | Where replies go. Defaults to the address on the sales page. |
| `SITE_URL` | Public origin used for links inside emails, e.g. `https://yourdomain.com`. Falls back to the Vercel production URL. |

The public key (`pk_live_…`) is deliberately in `public/index.html`. Paystack public keys are designed to be visible; they cannot move money.

## Uploading the PDF

`private/ebook.pdf` is gitignored because this repo is public. Put the file in Vercel Blob:

```powershell
npx vercel blob put private/ebook.pdf
```

Copy the URL it prints into `EBOOK_URL`.

## Abandoned checkout follow-up

When somebody submits the checkout form, `api/lead.js` stores a record in
the private Blob store under `leads/`. When Paystack confirms a payment,
`api/verify.js` marks that record converted and emails the download link.

`api/followup.js` runs every hour as a private scheduled function — it has
no public URL, so there is no `CRON_SECRET` to manage. It emails anyone who
opened the checkout and did not pay: once at roughly an hour, once at
roughly a day, then never again. Buyers are excluded, nobody gets the same
message twice, and leads older than 14 days are left alone. Records expire
from Blob after 90 days.

The wording of all three emails is in `lib/messages.js` and can be edited
without touching any logic.

### Setting up sending

Email is the one part that needs an account:

```powershell
npx vercel integration add resend/resend-email
```

That sets `RESEND_API_KEY`. Then verify a sending domain in the Resend
dashboard and set `MAIL_FROM` to an address at it. **Resend will not send
from a `*.vercel.app` address**, so this project needs its own domain
before any email reaches a buyer.

Until `RESEND_API_KEY` and `MAIL_FROM` are both set, every send is skipped
with a log line. Payments, downloads and lead capture all work regardless.

### Checking on it

```powershell
npx vercel schedules list
npx vercel schedules executions list checkout-followup --since 7d
npx vercel schedules invoke checkout-followup
```

## Local development

```powershell
npx vercel dev
```

## Before going live

- [ ] Three environment variables set in Vercel
- [ ] PDF uploaded, `EBOOK_URL` pointing at it
- [ ] One real NGN 5,000 purchase made end to end, then refunded from the Paystack dashboard
- [ ] Footer links (Privacy, Terms, Refunds, Support) pointed somewhere real
- [ ] A support email or WhatsApp number shown on `thank-you.html`
- [ ] A domain bought and pointed at the project, then verified in Resend
- [ ] `MAIL_FROM` set, and one test purchase confirming the receipt email arrives
- [ ] A photograph of the author and one profile link in the author section
