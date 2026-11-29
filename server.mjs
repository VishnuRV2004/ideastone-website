import { createServer } from "node:http";
import { gzip } from "node:zlib";
import { promisify } from "node:util";
const compress = promisify(gzip);
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve, extname, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { openStore } from "./lib/store.mjs";
import {
  validateEnquiry,
  safeAttribution,
  SERVICES,
} from "./lib/validation.mjs";
import { createMailer } from "./lib/mailer.mjs";
import { routes } from "./lib/routes.mjs";
const root = dirname(fileURLToPath(import.meta.url));
if (existsSync(resolve(root, ".env")))
  process.loadEnvFile(resolve(root, ".env"));
const EVENT_NAMES = new Set([
  "page_view",
  "service_view",
  "product_view",
  "primary_cta_click",
  "enquiry_form_view",
  "enquiry_form_start",
  "form_validation_error",
  "enquiry_submit_success",
  "enquiry_submit_failure",
]);
export async function createApp({
  dataDir = process.env.DATA_DIR || resolve(root, ".data"),
  dev = false,
  config = process.env,
  transport,
} = {}) {
  const store = openStore(dataDir);
  const mailer = createMailer(store, config, transport);
  let vite;
  if (dev) {
    const { createServer } = await import("vite");
    vite = await createServer({
      root,
      server: {
        middlewareMode: true,
        allowedHosts: ["localhost", "127.0.0.1"],
      },
      appType: "spa",
    });
  }
  const timer = setInterval(
    () =>
      mailer
        .flush()
        .catch(() => console.error("Outbox worker failed; records retained.")),
    30000,
  );
  timer.unref();
  const server = createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (config.APP_ORIGIN?.startsWith("https://"))
      res.setHeader("Strict-Transport-Security", "max-age=31536000");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()",
    );
    if (!dev)
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
      );
    const send = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(body));
    };
    try {
      const url = new URL(req.url, "http://localhost");
      const allowedOrigin = config.APP_ORIGIN || `http://${req.headers.host}`;
      if (
        !config.APP_ORIGIN &&
        !/^localhost(?::\d+)?$|^127\.0\.0\.1(?::\d+)?$|^\[::1\](?::\d+)?$/.test(
          req.headers.host || "",
        )
      )
        return send(403, { message: "Host not allowed." });
      if (url.pathname.startsWith("/api/")) {
        if (url.pathname === "/api/health" && req.method === "GET")
          return send(200, { status: "ok" });
        if (req.method !== "POST")
          return send(405, { message: "Method not allowed." });
        if (req.headers.origin && req.headers.origin !== allowedOrigin)
          return send(403, { message: "Request origin not allowed." });
        if (req.headers["sec-fetch-site"] === "cross-site")
          return send(403, { message: "Request origin not allowed." });
        if (!req.headers["content-type"]?.startsWith("application/json"))
          return send(415, { message: "JSON content required." });
        if (Number(req.headers["content-length"] || 0) > 16000)
          return send(413, { message: "Submission is too large." });
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (Buffer.byteLength(raw) > 16000)
            return send(413, { message: "Submission is too large." });
        }
        let input;
        try {
          input = JSON.parse(raw);
        } catch {
          return send(400, { message: "Invalid JSON." });
        }
        if (!input || typeof input !== "object" || Array.isArray(input))
          return send(400, { message: "Invalid request." });
        // Use the direct peer IP. A reverse proxy must enforce its own per-client limits; untrusted forwarding headers are deliberately ignored.
        const ip = createHash("sha256")
          .update(req.socket.remoteAddress || "unknown")
          .digest("hex");
        if (url.pathname === "/api/enquiries") {
          if (!store.allowed(`submission-attempt:${ip}`, 60, 60000))
            return send(429, {
              message: "Please wait a moment or email info@ideastone.in.",
            });
          if (input.companyWebsite)
            return send(422, {
              message: "Unable to submit. Please contact info@ideastone.in.",
            });
          const key = req.headers["idempotency-key"];
          if (typeof key !== "string" || !/^[a-f0-9-]{36}$/i.test(key))
            return send(400, {
              message: "A valid submission identifier is required.",
            });
          const { value, errors, valid } = validateEnquiry(input);
          if (!valid)
            return send(422, {
              message: "Please check the highlighted fields.",
              errors,
            });
          const attribution = safeAttribution(input.attribution);
          if (!store.find(key) && !store.allowed(`lead:${ip}`, 8, 3600000)) {
            res.setHeader("Retry-After", "3600");
            return send(429, {
              message:
                "Too many enquiries from this connection. Please try later or email info@ideastone.in.",
            });
          }
          const result = store.save(value, attribution, key);
          send(200, result);
          void mailer
            .flush()
            .catch(() =>
              console.error("Notification flush failed; outbox retained."),
            );
          return;
        }
        if (url.pathname === "/api/events") {
          if (!store.allowed(`events:${ip}`, 300, 60000))
            return send(429, { message: "Please try later." });
          if (!EVENT_NAMES.has(input.name))
            return send(422, { message: "Unsupported event." });
          // Only allow predefined, non-personal dimensions. Never accept field values, URLs, referrers or arbitrary payloads.
          const page =
            typeof input.page === "string" &&
            /^\/[a-z/-]{0,160}$/.test(input.page)
              ? input.page
              : "/";
          const service = SERVICES.includes(input.service)
            ? input.service
            : "General enquiry";
          const device = ["mobile", "tablet", "desktop"].includes(input.device)
            ? input.device
            : "unknown";
          const session =
            typeof input.session === "string" &&
            /^[a-f0-9-]{36}$/i.test(input.session)
              ? input.session
              : "";
          store.db
            .prepare(
              "INSERT INTO events (name,page,service,device,session,created_at) VALUES (?,?,?,?,?,?)",
            )
            .run(
              input.name,
              page,
              service,
              device,
              session,
              new Date().toISOString(),
            );
          return send(200, { ok: true });
        }
        return send(404, { message: "Not found." });
      }
      if (!["GET", "HEAD"].includes(req.method))
        return send(405, { message: "Method not allowed." });
      if (url.pathname === "/sitemap.xml") {
        if (!config.APP_ORIGIN || config.PUBLIC_INDEXING !== "true")
          return send(404, {
            message: "Indexing is disabled for this review build.",
          });
        res.writeHead(200, { "Content-Type": "application/xml" });
        return res.end(
          '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
            Object.keys(routes)
              .map(
                (path) =>
                  "<url><loc>" + config.APP_ORIGIN + path + "</loc></url>",
              )
              .join("") +
            "</urlset>",
        );
      }
      if (
        url.pathname === "/robots.txt" &&
        config.APP_ORIGIN &&
        config.PUBLIC_INDEXING === "true"
      ) {
        res.writeHead(200, { "Content-Type": "text/plain" });
        return res.end(
          "User-agent: *\nAllow: /\nSitemap: " +
            config.APP_ORIGIN +
            "/sitemap.xml\n",
        );
      }
      if (vite) return vite.middlewares(req, res);
      const dist = resolve(root, "dist");
      let requested;
      try {
        requested = decodeURIComponent(url.pathname);
      } catch {
        return send(400, { message: "Invalid URL." });
      }
      let path = resolve(dist, "." + requested);
      if (path !== dist && !path.startsWith(dist + sep))
        return send(403, { message: "Forbidden." });
      try {
        if (!(await stat(path)).isFile()) path = resolve(dist, "index.html");
      } catch {
        if (extname(requested)) return send(404, { message: "Not found." });
        path = resolve(dist, "index.html");
      }
      const mime =
        {
          ".html": "text/html; charset=utf-8",
          ".js": "text/javascript; charset=utf-8",
          ".css": "text/css; charset=utf-8",
          ".jpg": "image/jpeg",
          ".svg": "image/svg+xml",
          ".woff2": "font/woff2",
          ".ttf": "font/ttf",
          ".txt": "text/plain",
          ".xml": "application/xml",
        }[extname(path)] || "application/octet-stream";
      let data = await readFile(path);
      let status = 200;
      if (extname(path) === ".html") {
        const escape = (value) =>
          value
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll('"', "&quot;");
        const pagePath = url.pathname.replace(/\/$/, "") || "/";
        const route = routes[pagePath] || [
          "Page not found — Ideastone Technologies",
          "Explore our solutions or start a conversation with Ideastone Technologies.",
        ];
        if (!routes[pagePath]) status = 404;
        let html = data
          .toString()
          .replace(
            /<title>[\s\S]*?<\/title>/,
            "<title>" + escape(route[0]) + "</title>",
          )
          .replace(
            /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
            '<meta name="description" content="' + escape(route[1]) + '"/>',
          );
        if (pagePath.startsWith("/solutions/") && routes[pagePath]) {
          // Let the detail icon render before the browser takes its first view-transition snapshot.
          html = html.replace(
            '<script type="module"',
            '<script type="module" blocking="render"',
          );
        }
        if (config.PUBLIC_INDEXING === "true" && routes[pagePath])
          html = html.replace("noindex,nofollow", "index,follow");
        if (config.APP_ORIGIN)
          html = html.replace(
            "</head>",
            '<link rel="canonical" href="' +
              escape(config.APP_ORIGIN + pagePath) +
              '"/></head>',
          );
        data = Buffer.from(html);
      }
      const compressed =
        /\bgzip\b/.test(req.headers["accept-encoding"] || "") &&
        data.length > 1024 &&
        /text|javascript|json|svg|font/.test(mime);
      if (compressed) {
        data = await compress(data);
        res.setHeader("Content-Encoding", "gzip");
      }
      res.setHeader("Vary", "Accept-Encoding");
      res.writeHead(status, {
        "Content-Type": mime,
        "Cache-Control": path.includes(`${sep}assets${sep}`)
          ? "public, max-age=86400"
          : "no-cache",
      });
      res.end(req.method === "HEAD" ? undefined : data);
    } catch (error) {
      if (!res.headersSent)
        send(error.status || 500, {
          message: error.status
            ? error.message
            : "We could not save your enquiry. Please retry or email info@ideastone.in.",
        });
      console.error("Request failed", {
        status: error.status || 500,
        code: error.code || "REQUEST_FAILED",
      });
    }
  });
  async function close() {
    clearInterval(timer);
    await new Promise((resolve) => server.close(resolve));
    await vite?.close();
    await mailer.drain();
    store.close();
  }
  return { server, store, mailer, close };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const dev = process.argv.includes("--dev");
  if (
    process.env.NODE_ENV === "production" &&
    (!process.env.APP_ORIGIN?.startsWith("https://") ||
      !process.env.SMTP_HOST ||
      !process.env.EMAIL_FROM ||
      !process.env.LEAD_TO)
  )
    throw new Error(
      "Production requires HTTPS APP_ORIGIN and configured SMTP_HOST, EMAIL_FROM and LEAD_TO. See README.",
    );
  const app = await createApp({ dev });
  const port = Number(process.env.PORT || 4173);
  app.server.listen(port, process.env.HOST || "127.0.0.1", () =>
    console.log(
      `Ideastone website: http://localhost:${port}\nEnquiries: persistent SQLite. Email: ${app.mailer.configured ? "configured" : "pending SMTP setup; messages safely queued"}.`,
    ),
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.on(signal, () => app.close().then(() => process.exit()));
}
