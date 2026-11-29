import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { createApp } from "../server.mjs";
import { validateEnquiry, safeAttribution } from "../lib/validation.mjs";
import { openStore } from "../lib/store.mjs";
import { createMailer } from "../lib/mailer.mjs";
const valid = {
  name: "Integration Check",
  email: "enquiry@example.invalid",
  countryCode: "+91",
  phone: "9000000000",
  requirement: "An isolated automated enquiry for testing durable storage.",
  service: "IdeaERP",
  attribution: {
    sourcePage: "/products/ideaerp",
    sourceURL:
      "https://example.invalid/products/ideaerp?email=private@example.invalid",
    referrer: "https://example.invalid/private?secret=hidden",
    utmSource: "test",
    utmMedium: "automation",
    utmCampaign: "isolated",
    device: "mobile",
  },
};
async function fixture(t) {
  const dataDir = mkdtempSync(join(tmpdir(), "ideastone-test-"));
  const app = await createApp({ dataDir, config: {} });
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + app.server.address().port;
  t.after(async () => {
    await app.close();
    rmSync(dataDir, { recursive: true, force: true });
  });
  return { ...app, url, dataDir };
}
function submit(url, payload = valid, key = randomUUID(), headers = {}) {
  return fetch(url + "/api/enquiries", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": key,
      ...headers,
    },
    body: JSON.stringify(payload),
  });
}
test("browser and server validation reject empty, whitespace, malformed and oversized fields", () => {
  for (const overrides of [
    { name: "  " },
    { email: "invalid" },
    { email: "a\r\n@b.com" },
    { phone: "xyz" },
    { phone: "123" },
    { countryCode: "91" },
    { requirement: "  " },
    { requirement: "short" },
    { requirement: "x".repeat(4001) },
  ])
    assert.equal(validateEnquiry({ ...valid, ...overrides }).valid, false);
  assert.equal(validateEnquiry(valid).valid, true);
  assert.equal(
    validateEnquiry({ ...valid, countryCode: "+44", phone: "(7700) 900-123" })
      .value.phone,
    "7700900123",
  );
});
test("success commits one lead and two outbox entries; concurrent retry returns same reference", async (t) => {
  const app = await fixture(t),
    key = randomUUID();
  const responses = await Promise.all([
    submit(app.url, valid, key),
    submit(app.url, valid, key),
  ]);
  assert.ok(responses.every((r) => r.status === 200));
  const [first, second] = await Promise.all(responses.map((r) => r.json()));
  assert.equal(first.reference, second.reference);
  assert.match(first.reference, /^IDE-\d{8}-[A-F0-9]{10}$/);
  assert.equal(
    app.store.db.prepare("SELECT COUNT(*) AS n FROM leads").get().n,
    1,
  );
  assert.equal(
    app.store.db.prepare("SELECT COUNT(*) AS n FROM outbox").get().n,
    2,
  );
  const row = app.store.db.prepare("SELECT * FROM leads").get();
  assert.equal(row.service, "IdeaERP");
  const attribution = JSON.parse(row.attribution);
  assert.equal(attribution.utmCampaign, "isolated");
  assert.equal(attribution.device, "mobile");
  assert.equal(attribution.sourcePage, "/products/ideaerp");
  assert.equal(
    attribution.sourceURL,
    "https://example.invalid/products/ideaerp",
  );
  assert.equal(attribution.referrer, "https://example.invalid");
  assert.equal(app.mailer.configured, false);
  assert.equal(
    (
      await submit(
        app.url,
        {
          ...valid,
          requirement: "A changed requirement must not replace a saved record.",
        },
        key,
      )
    ).status,
    409,
  );
});
test("records and queued notifications survive reopening the database", () => {
  const dir = mkdtempSync(join(tmpdir(), "ideastone-persist-"));
  let store = openStore(dir);
  const ref = store.save(
    validateEnquiry(valid).value,
    safeAttribution(valid.attribution),
    randomUUID(),
  ).reference;
  store.close();
  store = openStore(dir);
  assert.equal(store.db.prepare("SELECT id FROM leads").get().id, ref);
  assert.equal(
    store.db
      .prepare("SELECT COUNT(*) AS n FROM outbox WHERE state='pending'")
      .get().n,
    2,
  );
  store.close();
  rmSync(dir, { recursive: true, force: true });
});
test("API protects the boundary and stores no invalid or honeypot enquiries", async (t) => {
  const app = await fixture(t);
  for (const payload of [
    {},
    { ...valid, name: "  " },
    { ...valid, email: "wrong" },
    { ...valid, companyWebsite: "bot.example" },
  ])
    assert.equal((await submit(app.url, payload)).status, 422);
  assert.equal(
    (
      await submit(app.url, valid, randomUUID(), {
        Origin: "https://attacker.invalid",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await submit(app.url, valid, randomUUID(), {
        "Sec-Fetch-Site": "cross-site",
      })
    ).status,
    403,
  );
  assert.equal((await submit(app.url, valid, "wrong")).status, 400);
  assert.equal((await fetch(app.url + "/api/enquiries")).status, 405);
  assert.equal(
    (
      await submit(app.url, valid, randomUUID(), {
        "Content-Type": "text/plain",
      })
    ).status,
    415,
  );
  assert.equal(
    (await submit(app.url, { ...valid, requirement: "x".repeat(17000) }))
      .status,
    413,
  );
  assert.equal(
    app.store.db.prepare("SELECT COUNT(*) AS n FROM leads").get().n,
    0,
  );
});
test("database failure never returns a successful save", async (t) => {
  const app = await fixture(t);
  app.store.db.exec("PRAGMA query_only = ON");
  const response = await submit(app.url);
  assert.equal(response.status, 500);
  assert.equal((await response.json()).reference, undefined);
  app.store.db.exec("PRAGMA query_only = OFF");
});
test("rate limit blocks fresh submissions but permits idempotent recovery", async (t) => {
  const app = await fixture(t),
    key = randomUUID();
  assert.equal((await submit(app.url, valid, key)).status, 200);
  for (let i = 0; i < 7; i++) assert.equal((await submit(app.url)).status, 200);
  assert.equal((await submit(app.url)).status, 429);
  assert.equal((await submit(app.url, valid, key)).status, 200);
});
test("notification failures remain queued with backoff and can be retried successfully", async (t) => {
  const app = await fixture(t);
  app.store.save(validateEnquiry(valid).value, {}, randomUUID());
  let failed = true,
    messages = [];
  const mailer = createMailer(
    app.store,
    {
      SMTP_HOST: "test.invalid",
      EMAIL_FROM: "team@example.invalid",
      LEAD_TO: "team@example.invalid",
    },
    {
      sendMail: async (message) => {
        if (failed)
          throw Object.assign(new Error("Simulated transport failure"), {
            code: "ETEST",
          });
        messages.push(message);
      },
    },
  );
  await mailer.flush();
  let rows = app.store.db.prepare("SELECT * FROM outbox").all();
  assert.ok(
    rows.every(
      (r) =>
        r.state === "pending" &&
        r.attempts === 1 &&
        r.last_error === "ETEST" &&
        r.next_attempt > Date.now(),
    ),
  );
  assert.equal(messages.length, 0);
  failed = false;
  app.store.db.prepare("UPDATE outbox SET next_attempt=0").run();
  await mailer.flush();
  rows = app.store.db.prepare("SELECT * FROM outbox").all();
  assert.ok(rows.every((r) => r.state === "sent"));
  assert.equal(messages.length, 2);
  assert.equal(
    messages
      .find((m) => m.to === valid.email)
      .subject.includes("Your Ideastone enquiry"),
    true,
  );
  await mailer.flush();
  assert.equal(messages.length, 2);
});
test("outbox insertion failure rolls back the lead transaction", async (t) => {
  const app = await fixture(t);
  app.store.db.exec(
    "CREATE TRIGGER fail_outbox BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT,'test failure'); END;",
  );
  const response = await submit(app.url);
  assert.equal(response.status, 500);
  assert.equal(
    app.store.db.prepare("SELECT COUNT(*) AS n FROM leads").get().n,
    0,
  );
});
test("analytics uses a strict allowlist and strips arbitrary personal dimensions", async (t) => {
  const app = await fixture(t);
  const response = await fetch(app.url + "/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "enquiry_form_start",
      page: "/contact?email=private@example.invalid",
      service: "untrusted",
      device: "mobile",
      session: randomUUID(),
      email: "private@example.invalid",
      requirement: "private",
    }),
  });
  assert.equal(response.status, 200);
  const event = app.store.db.prepare("SELECT * FROM events").get();
  assert.equal(event.page, "/");
  assert.equal(event.service, "General enquiry");
  assert.equal(JSON.stringify(event).includes("private"), false);
});

test("failed notification limit retains records and manual recovery is available", async (t) => {
  const app = await fixture(t),
    reference = app.store.save(
      validateEnquiry(valid).value,
      {},
      randomUUID(),
    ).reference;
  const mailer = createMailer(
    app.store,
    {
      SMTP_HOST: "test.invalid",
      EMAIL_FROM: "team@example.invalid",
      LEAD_TO: "team@example.invalid",
    },
    {
      sendMail: async () => {
        throw Object.assign(new Error("Failure"), { code: "ETEST" });
      },
    },
  );
  for (let attempt = 0; attempt < 5; attempt++) {
    app.store.db.prepare("UPDATE outbox SET next_attempt=0").run();
    await mailer.flush();
  }
  const rows = app.store.db.prepare("SELECT state,attempts FROM outbox").all();
  assert.ok(rows.every((r) => r.state === "failed" && r.attempts === 5));
  assert.equal(
    app.store.db.prepare("SELECT COUNT(*) AS n FROM leads").get().n,
    1,
  );
  const { spawnSync } = await import("node:child_process");
  const cli = spawnSync(
    process.execPath,
    ["scripts/leads.mjs", "retry", reference],
    { env: { ...process.env, DATA_DIR: app.dataDir }, encoding: "utf8" },
  );
  assert.equal(cli.status, 0, cli.stderr);
  assert.ok(
    app.store.db
      .prepare("SELECT state,attempts FROM outbox")
      .all()
      .every((r) => r.state === "pending" && r.attempts === 0),
  );
});

test("operator export is private, blocks repository paths, and escapes spreadsheet formulas", async (t) => {
  const app = await fixture(t);
  app.store.save(
    { ...validateEnquiry(valid).value, name: "=SUM(1,1)" },
    {},
    randomUUID(),
  );
  const { spawnSync } = await import("node:child_process");
  const { readFileSync, statSync } = await import("node:fs");
  const exportPath = join(app.dataDir, "private-export.csv");
  const cli = (path) =>
    spawnSync(process.execPath, ["scripts/leads.mjs", "export", path], {
      env: { ...process.env, DATA_DIR: app.dataDir },
      encoding: "utf8",
    });
  assert.equal(cli(exportPath).status, 0);
  assert.ok(readFileSync(exportPath, "utf8").includes("'=SUM(1,1)"));
  assert.equal(statSync(exportPath).mode & 0o777, 0o600);
  assert.notEqual(cli(exportPath).status, 0);
  assert.notEqual(cli(resolve("test-export.csv")).status, 0);
});

test("mail worker exposes an in-flight completion for graceful shutdown", async (t) => {
  const app = await fixture(t);
  app.store.save(validateEnquiry(valid).value, {}, randomUUID());
  let release;
  const gate = new Promise((r) => (release = r)),
    sent = [];
  const mailer = createMailer(
    app.store,
    {
      SMTP_HOST: "test.invalid",
      EMAIL_FROM: "team@example.invalid",
      LEAD_TO: "team@example.invalid",
    },
    {
      sendMail: async (message) => {
        await gate;
        sent.push(message);
      },
    },
  );
  const first = mailer.flush();
  assert.equal(mailer.flush(), first);
  release();
  await mailer.drain();
  assert.equal(sent.length, 2);
  assert.ok(
    app.store.db
      .prepare("SELECT state FROM outbox")
      .all()
      .every((r) => r.state === "sent"),
  );
});

test("built pages have route metadata, gzip, review indexing protection and proper 404 status", async (t) => {
  const app = await fixture(t);
  const response = await fetch(app.url + "/about");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-encoding"), "gzip");
  const html = await response.text();
  assert.ok(html.includes("<title>About us — Ideastone Technologies</title>"));
  assert.ok(html.includes("noindex,nofollow"));
  assert.equal((await fetch(app.url + "/missing-page")).status, 404);
  assert.equal((await fetch(app.url + "/sitemap.xml")).status, 404);
  assert.ok(
    (await (await fetch(app.url + "/robots.txt")).text()).includes(
      "Disallow: /",
    ),
  );
  assert.equal((await fetch(app.url + "/api/leads")).status, 405);
});
