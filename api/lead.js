import { recordAttempt } from "../lib/leads.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") return res.status(405).end();

  const { email, phone } = req.body || {};
  if (!email) return res.status(400).json({ error: "email required" });

  try {
    await recordAttempt({
      email: String(email).slice(0, 200),
      whatsapp: String(phone || "").slice(0, 30),
    });
  } catch (error) {
    // The checkout must open even if the store is unreachable. Losing a
    // follow-up is a bad day; blocking a sale is a worse one.
    console.error("Could not record the checkout attempt:", error);
  }

  return res.status(200).json({ ok: true });
}
