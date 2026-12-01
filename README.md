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

The public key (`pk_live_…`) is deliberately in `public/index.html`. Paystack public keys are designed to be visible; they cannot move money.

## Uploading the PDF

`private/ebook.pdf` is gitignored because this repo is public. Put the file in Vercel Blob:

```powershell
npx vercel blob put private/ebook.pdf
```

Copy the URL it prints into `EBOOK_URL`.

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
