// Runs after `expo export`: adds security headers, robots.txt and a sitemap to
// dist/. Inline scripts are allowed by hash, so no 'unsafe-inline' for scripts.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const site = (process.env.EXPO_PUBLIC_SITE_URL ?? "http://localhost:8081").replace(/\/$/, "");
const api = new URL(process.env.EXPO_PUBLIC_API_URL ?? "http://127.0.0.1:8020").origin;
const out = join(import.meta.dirname, "..", "dist");
for (const f of ["_sitemap.html", "(app)"]) rmSync(join(out, f), { recursive: true, force: true });
// Vercel never uploads a folder called node_modules, which is where Expo puts the fonts.
const vendor = join(out, "assets", "node_modules");
if (existsSync(vendor)) {
  renameSync(vendor, join(out, "assets", "vendor"));
  for (const f of readdirSync(out, { recursive: true }).filter((f) => /\.(js|html|css)$/.test(f))) {
    const text = readFileSync(join(out, f), "utf8");
    if (text.includes("assets/node_modules")) writeFileSync(join(out, f), text.replaceAll("assets/node_modules", "assets/vendor"));
  }
}
// A stale cache once kept an old address in the bundle. Never ship that.
const js = readdirSync(out, { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => readFileSync(join(out, f), "utf8")).join("");
for (const url of [api, site]) if (!js.includes(url)) throw new Error(`The bundle doesn't contain ${url}. Build again with a clean cache.`);
const hashes = new Set();
for (const f of readdirSync(out, { recursive: true }).filter((f) => f.endsWith(".html"))) {
  for (const m of readFileSync(join(out, f), "utf8").matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    if (m[1]) hashes.add(`'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
  }
}
const csp = ["default-src 'none'", `script-src 'self' ${[...hashes].join(" ")}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self' data:",
  `connect-src 'self' ${api}`, "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join("; ");
writeFileSync(join(out, "vercel.json"), JSON.stringify({
  cleanUrls: true,
  headers: [
    { source: "/(.*)", headers: [
      { key: "Content-Security-Policy", value: csp }, { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }, { key: "Strict-Transport-Security", value: "max-age=63072000" }] },
    { source: "/_expo/static/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
  ],
}, null, 2));
const open = ["/", "/pricing", "/privacy"];
writeFileSync(join(out, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);
writeFileSync(join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${open.map((p) => `<url><loc>${site}${p}</loc></url>`).join("")}</urlset>\n`);
console.log(`finished web build: ${hashes.size} inline script hashes`);
