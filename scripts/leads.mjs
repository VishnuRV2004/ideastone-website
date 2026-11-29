import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, writeFileSync, chmodSync } from "node:fs";
import { openStore } from "../lib/store.mjs";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (existsSync(resolve(root, ".env")))
  process.loadEnvFile(resolve(root, ".env"));
const directory = process.env.DATA_DIR || resolve(root, ".data");
const [command = "list", argument, extra] = process.argv.slice(2);
const store = openStore(directory),
  db = store.db;
const audit = (action, reference) =>
  db
    .prepare("INSERT INTO audit (created_at,action,reference) VALUES (?,?,?)")
    .run(new Date().toISOString(), action, reference);
try {
  if (command === "list") {
    console.table(
      db
        .prepare(
          "SELECT id,created_at,service,status,owner,next_follow_up FROM leads ORDER BY created_at DESC LIMIT 100",
        )
        .all(),
    );
    audit("operator_list", "latest-100");
  } else if (command === "show" && argument) {
    console.log(
      db
        .prepare(
          "SELECT id,name,email,country_code,phone,requirement,service,attribution,created_at,status,owner,notes,last_contact,next_follow_up FROM leads WHERE id=?",
        )
        .get(argument) || "Reference not found.",
    );
    audit("operator_view", argument);
  } else if (command === "outbox") {
    console.table(
      db
        .prepare(
          "SELECT lead_id,kind,state,attempts,last_error,sent_at FROM outbox ORDER BY id DESC LIMIT 100",
        )
        .all(),
    );
    audit("operator_outbox", "latest-100");
  } else if (command === "retry" && argument) {
    const result = db
      .prepare(
        "UPDATE outbox SET state='pending',attempts=0,next_attempt=0,last_error='' WHERE lead_id=? AND state!='sent'",
      )
      .run(argument);
    audit("operator_retry", argument);
    console.log(
      `${result.changes} messages queued for retry. The website worker sends configured mail.`,
    );
  } else if (command === "status" && argument && extra) {
    if (
      ![
        "New",
        "Contacted",
        "In Discussion",
        "Proposal Sent",
        "Converted",
        "Not Converted",
        "Closed",
      ].includes(extra)
    )
      throw new Error("Unknown status.");
    const contacted = ["Contacted", "In Discussion", "Proposal Sent"].includes(
      extra,
    );
    db.prepare(
      "UPDATE leads SET status=?, last_contact=CASE WHEN ? THEN ? ELSE last_contact END WHERE id=?",
    ).run(extra, Number(contacted), new Date().toISOString(), argument);
    audit("operator_status_" + extra, argument);
    console.log("Status updated.");
  } else if (command === "assign" && argument && extra) {
    db.prepare("UPDATE leads SET owner=? WHERE id=?").run(
      extra.slice(0, 100),
      argument,
    );
    audit("operator_assign", argument);
    console.log("Owner assigned.");
  } else if (command === "follow-up" && argument && extra) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(extra) ||
      !Number.isFinite(Date.parse(extra))
    )
      throw new Error("Use YYYY-MM-DD.");
    db.prepare("UPDATE leads SET next_follow_up=? WHERE id=?").run(
      extra,
      argument,
    );
    audit("operator_follow_up", argument);
    console.log("Follow-up set.");
  } else if (command === "export" && argument) {
    const target = resolve(argument);
    // Exports contain personal data. Keep them outside the source checkout and protect them with local file permissions.
    if (target === root || target.startsWith(root + "/"))
      throw new Error("Export to a private path outside the source checkout.");
    const rows = db
      .prepare(
        "SELECT id,created_at,name,email,country_code,phone,requirement,service,status,owner,next_follow_up FROM leads ORDER BY created_at DESC",
      )
      .all();
    const keys = [
      "id",
      "created_at",
      "name",
      "email",
      "country_code",
      "phone",
      "requirement",
      "service",
      "status",
      "owner",
      "next_follow_up",
    ];
    const cell = (value) =>
      '"' +
      String(
        /^[=+\-@\t\r]/.test(String(value)) ? "'" + value : value,
      ).replaceAll('"', '""') +
      '"';
    writeFileSync(
      target,
      [
        keys.join(","),
        ...rows.map((row) => keys.map((k) => cell(row[k] ?? "")).join(",")),
      ].join("\n"),
      { mode: 0o600, flag: "wx" },
    );
    chmodSync(target, 0o600);
    audit("operator_export", String(rows.length));
    console.log(`Exported ${rows.length} records.`);
  } else if (command === "delete" && argument) {
    db.prepare("DELETE FROM leads WHERE id=?").run(argument);
    audit("operator_delete", argument);
    console.log("Enquiry and queued messages deleted.");
  } else if (command === "purge-events") {
    const result = db
      .prepare("DELETE FROM events WHERE created_at < ?")
      .run(new Date(Date.now() - 90 * 86400000).toISOString());
    console.log(`Deleted ${result.changes} events older than 90 days.`);
  } else
    throw new Error(
      'Usage: npm run leads -- list | show REFERENCE | outbox | retry REFERENCE | status REFERENCE "Contacted" | assign REFERENCE "Owner" | follow-up REFERENCE YYYY-MM-DD | export /private/path.csv | delete REFERENCE | purge-events',
    );
} finally {
  store.close();
}
