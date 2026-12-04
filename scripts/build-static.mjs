// Turns the Vite build in dist/ into a static site (GitHub Pages or any static host).
// Writes one HTML file per route with its own title, description and canonical URL,
// a 404 page, a CNAME file and, when PUBLIC_INDEXING=true, a sitemap.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { routes } from "../lib/routes.mjs";

const dist = new URL("../dist/", import.meta.url).pathname;
const origin = (process.env.APP_ORIGIN || "https://www.ideastone.in").replace(/\/$/, "");
const indexing = process.env.PUBLIC_INDEXING === "true";
const escape = (s) =>
  String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const template = await readFile(join(dist, "index.html"), "utf8");

function render(path, [title, description], { notFound = false } = {}) {
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escape(title)}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
      `<meta name="description" content="${escape(description)}"/>`,
    );
  if (path.startsWith("/solutions/") && !notFound)
    html = html.replace('<script type="module"', '<script type="module" blocking="render"');
  if (indexing && !notFound) html = html.replace("noindex,nofollow", "index,follow");
  if (!notFound)
    html = html.replace(
      "</head>",
      `<link rel="canonical" href="${escape(origin + path)}"/></head>`,
    );
  return html;
}

for (const [path, meta] of Object.entries(routes)) {
  const file = path === "/" ? "index.html" : path.slice(1) + ".html";
  await mkdir(dirname(join(dist, file)), { recursive: true });
  await writeFile(join(dist, file), render(path, meta));
}
await writeFile(
  join(dist, "404.html"),
  render("/404", ["Page not found — Ideastone Technologies", "This page could not be found."], {
    notFound: true,
  }),
);
await writeFile(join(dist, "CNAME"), new URL(origin).hostname + "\n");
await writeFile(join(dist, ".nojekyll"), "");
if (indexing) {
  const urls = Object.keys(routes)
    .map((p) => `<url><loc>${origin}${p}</loc></url>`)
    .join("");
  await writeFile(
    join(dist, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`,
  );
  await writeFile(
    join(dist, "robots.txt"),
    `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`,
  );
}
console.log(`Static site: ${Object.keys(routes).length} pages for ${origin}`);
