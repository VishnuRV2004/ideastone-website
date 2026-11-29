import nodemailer from "nodemailer";
export function createMailer(store, config = process.env, suppliedTransport) {
  const configured = Boolean(
    config.SMTP_HOST && config.EMAIL_FROM && config.LEAD_TO,
  );
  const transport =
    suppliedTransport ||
    (configured
      ? nodemailer.createTransport({
          host: config.SMTP_HOST,
          port: Number(config.SMTP_PORT || 587),
          secure: config.SMTP_SECURE === "true",
          auth: config.SMTP_USER
            ? { user: config.SMTP_USER, pass: config.SMTP_PASSWORD }
            : undefined,
          connectionTimeout: 10000,
          socketTimeout: 15000,
        })
      : null);
  let busy = false;
  async function flush() {
    if (!transport || busy) return;
    busy = true;
    try {
      const rows = store.db
        .prepare(
          "SELECT outbox.*,leads.name,leads.email,leads.phone,leads.country_code,leads.requirement,leads.service FROM outbox JOIN leads ON leads.id=outbox.lead_id WHERE state='pending' AND next_attempt <= ? ORDER BY id LIMIT 20",
        )
        .all(Date.now());
      for (const row of rows) {
        try {
          const team = row.kind === "team";
          await transport.sendMail({
            from: config.EMAIL_FROM,
            to: team ? config.LEAD_TO : row.email,
            replyTo: team ? row.email : config.LEAD_TO,
            messageId: `<${row.lead_id}.${row.kind}@${config.MAIL_MESSAGE_DOMAIN || "ideastone.local"}>`,
            subject: team
              ? `New enquiry ${row.lead_id} · ${row.service}`
              : `Your Ideastone enquiry · ${row.lead_id}`,
            text: team
              ? `Reference: ${row.lead_id}\nService: ${row.service}\nName: ${row.name}\nEmail: ${row.email}\nPhone: ${row.country_code} ${row.phone}\n\n${row.requirement}`
              : `Hello ${row.name},\n\nThank you for contacting Ideastone Technologies. Your enquiry has been received. Our team will review your requirement and get in touch.\n\nReference: ${row.lead_id}\n\nIdeastone Technologies`,
          });
          store.db
            .prepare(
              "UPDATE outbox SET state='sent', attempts=attempts+1, last_error='',sent_at=? WHERE id=?",
            )
            .run(new Date().toISOString(), row.id);
        } catch (error) {
          const attempts = row.attempts + 1;
          // SMTP is at-least-once: a provider accepting mail before a disconnect may cause a retry. Stable message IDs assist deduplication.
          store.db
            .prepare(
              "UPDATE outbox SET state=?,attempts=?,next_attempt=?,last_error=? WHERE id=?",
            )
            .run(
              attempts >= 5 ? "failed" : "pending",
              attempts,
              Date.now() + Math.min(3600000, 30000 * 2 ** attempts),
              String(error.code || "DELIVERY_FAILED").slice(0, 100),
              row.id,
            );
        }
      }
    } finally {
      busy = false;
    }
  }
  let active = Promise.resolve();
  function start() {
    if (busy) return active;
    active = flush();
    return active;
  }
  return { configured, flush: start, drain: () => active };
}
