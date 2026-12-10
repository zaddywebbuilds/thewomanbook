export default function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method !== "POST") return res.status(405).end();

  const { email, phone, call_phone } = req.body || {};
  if (!email) return res.status(400).json({ error: "email required" });

  // Structured log — visible in Vercel Functions logs under /api/lead
  const entry = {
    event: "checkout_started",
    email: String(email).slice(0, 200),
    whatsapp: String(phone || "").slice(0, 30),
    ts: new Date().toISOString(),
  };
  if (call_phone) entry.call_phone = String(call_phone).slice(0, 30);
  console.log(JSON.stringify(entry));

  res.status(200).json({ ok: true });
}
