// Static server for tests. Reads files fresh, so a rebuild never fights a file lock.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
const root = join(import.meta.dirname, "..", process.argv[2] ?? "dist");
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".ico": "image/x-icon", ".ttf": "font/ttf", ".json": "application/json", ".xml": "application/xml", ".txt": "text/plain" };
// The same headers Vercel will send, read each time so a rebuild is picked up.
const load = async () => { try { return Object.fromEntries(JSON.parse(await readFile(join(root, "vercel.json"), "utf8")).headers[0].headers.filter((h) => h.key !== "Strict-Transport-Security").map((h) => [h.key, h.value])); } catch { return {}; } };
createServer(async (q, r) => {
  const headers = await load();
  const path = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^([.][.][\\/])+/, "");
  for (const f of extname(path) ? [path] : [join(path, "index.html"), path.replace(/[\\/]$/, "") + ".html"]) {
    try { const d = await readFile(join(root, f)); r.writeHead(200, { ...headers, "Content-Type": T[extname(f)] ?? "application/octet-stream" }); return r.end(d); } catch { /* next */ }
  }
  r.writeHead(404, { ...headers, "Content-Type": T[".html"] }); r.end(await readFile(join(root, "+not-found.html")).catch(() => "Not found"));
}).listen(8081, "127.0.0.1");
