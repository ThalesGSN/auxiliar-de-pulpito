// Zero-dependency static server used by the E2E tests (PLAN.md 3.4).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT) || 4173;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { "Cache-Control": "no-store", ...headers });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return send(res, 405, "Method Not Allowed", { Allow: "GET, HEAD" });
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
  } catch {
    return send(res, 400, "Bad Request");
  }
  if (pathname.includes("\0")) return send(res, 400, "Bad Request");
  if (pathname.endsWith("/")) pathname += "index.html"; // a folder serves its index.html, as GitHub Pages does

  const target = path.resolve(ROOT, "." + pathname);
  if (target !== ROOT && !target.startsWith(ROOT + path.sep)) {
    return send(res, 403, "Forbidden");
  }
  const rel = "/" + path.relative(ROOT, target).split(path.sep).join("/");
  if (rel === "/private" || rel.startsWith("/private/") || rel === "/node_modules" || rel.startsWith("/node_modules/")) {
    return send(res, 404, "Not Found");
  }

  fs.stat(target, (err, stat) => {
    // A folder without the trailing slash redirects to it, as GitHub Pages does (/app -> /app/).
    if (!err && stat.isDirectory()) return send(res, 301, "Moved Permanently", { Location: encodeURI(pathname) + "/" });
    if (err || !stat.isFile()) return send(res, 404, "Not Found");
    const type = TYPES[path.extname(target).toLowerCase()] || "application/octet-stream";
    const headers = { "Content-Type": type, "Content-Length": stat.size };
    if (req.method === "HEAD") return send(res, 200, undefined, headers);
    res.writeHead(200, { "Cache-Control": "no-store", ...headers });
    fs.createReadStream(target).on("error", () => res.destroy()).pipe(res);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Serving ${ROOT} at http://127.0.0.1:${PORT}/`);
});
