import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
export function openStore(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(resolve(directory, "enquiries.sqlite"));
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS leads (id TEXT PRIMARY KEY, submission_key TEXT UNIQUE NOT NULL, payload_hash TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, country_code TEXT NOT NULL, requirement TEXT NOT NULL, service TEXT NOT NULL, attribution TEXT NOT NULL, privacy_version TEXT NOT NULL, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'New', owner TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', last_contact TEXT NOT NULL DEFAULT '', next_follow_up TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY, lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE, kind TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, next_attempt INTEGER NOT NULL DEFAULT 0, last_error TEXT NOT NULL DEFAULT '', sent_at TEXT, UNIQUE(lead_id, kind));
    CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, action TEXT NOT NULL, reference TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, page TEXT NOT NULL, service TEXT NOT NULL, device TEXT NOT NULL, session TEXT NOT NULL, created_at TEXT NOT NULL);`);
  function find(key) {
    return db
      .prepare("SELECT id, payload_hash FROM leads WHERE submission_key = ?")
      .get(key);
  }
  function save(value, attribution, key) {
    const hash = createHash("sha256")
      .update(JSON.stringify({ value, attribution }))
      .digest("hex");
    const previous = find(key);
    if (previous) {
      if (previous.payload_hash !== hash)
        throw Object.assign(
          new Error("Submission changed. Please send it again."),
          { status: 409 },
        );
      return { reference: previous.id, duplicate: true };
    }
    const now = new Date().toISOString();
    const id = `IDE-${now.slice(0, 10).replaceAll("-", "")}-${randomBytes(5).toString("hex").toUpperCase()}`;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(
        "INSERT INTO leads (id,submission_key,payload_hash,name,email,phone,country_code,requirement,service,attribution,privacy_version,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      ).run(
        id,
        key,
        hash,
        value.name,
        value.email,
        value.phone,
        value.countryCode,
        value.requirement,
        value.service,
        JSON.stringify(attribution),
        "2026-11-review",
        now,
      );
      const insert = db.prepare(
        "INSERT INTO outbox (lead_id,kind) VALUES (?,?)",
      );
      insert.run(id, "team");
      insert.run(id, "acknowledgement");
      db.prepare(
        "INSERT INTO audit (created_at,action,reference) VALUES (?,?,?)",
      ).run(now, "enquiry_saved", id);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return { reference: id, duplicate: false };
  }
  function allowed(key, limit, windowMs) {
    const now = Date.now();
    db.prepare("DELETE FROM rate_limits WHERE expires_at < ?").run(now);
    const record = db
      .prepare("SELECT count FROM rate_limits WHERE key = ?")
      .get(key);
    if (record && record.count >= limit) return false;
    db.prepare(
      "INSERT INTO rate_limits (key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1",
    ).run(key, now + windowMs);
    return true;
  }
  return { db, find, save, allowed, close: () => db.close() };
}
