import http from "node:http";
import { createReadStream, readdirSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { createGzip } from "node:zlib";
import { pipeline } from "node:stream";

// Serve only a static Next.js export, never the checkout or the user's files.
const root = resolve(process.argv[2] || "out");
const port = Number(process.argv[3] || 3417);
const types = new Map(Object.entries({
  ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg"
}));
const files = new Map();
function addDirectory(dir) {
  for (const file of readdirSync(join(root,dir), {withFileTypes:true})) {
    if (file.isSymbolicLink() || file.name.startsWith(".")) continue;
    const key = join(dir,file.name);
    if (file.isDirectory()) addDirectory(key);
    else if (file.isFile() && types.has(extname(key))) {
      const path = join(root,key);
      files.set("/"+key.split(sep).join("/"), {path, type: types.get(extname(key)), size: statSync(path).size});
    }
  }
}
addDirectory("");
if (!files.has("/projects/index.html") || !files.has("/apps/ai-chat/index.html")) {
  throw new Error("Expected a complete static preview build");
}
const server = http.createServer((req,res) => {
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("X-Robots-Tag","noindex, nofollow, noarchive");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("Content-Security-Policy","default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'; img-src 'self' blob: data: https://api.dicebear.com; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; font-src 'self' data:");
  if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405,{Allow:"GET, HEAD"}).end();
  let key;
  try { key=decodeURIComponent(req.url.split("?")[0]); }
  catch { return res.writeHead(400).end(); }
  if (key==="/") return res.writeHead(302,{Location:"/projects/"}).end();
  if (key.endsWith("/")) key+="index.html";
  let entry=files.get(key) || files.get(key+"/index.html");
  const status=entry?200:404;
  entry ||= files.get("/404.html");
  if (!entry) return res.writeHead(404).end();
  res.statusCode=status;
  res.setHeader("Content-Type",entry.type);
  res.setHeader("Cache-Control",key.startsWith("/_next/static/") ? "public,max-age=86400,immutable" : "no-store");
  res.setHeader("Vary","Accept-Encoding");
  const zip=entry.type.startsWith("text/") && entry.size>1024 && /\bgzip\b/.test(req.headers["accept-encoding"]||"");
  if (zip) res.setHeader("Content-Encoding","gzip");
  else res.setHeader("Content-Length",entry.size);
  if (req.method==="HEAD") return res.end();
  const streams=[createReadStream(entry.path)];
  if (zip) streams.push(createGzip({level:3}));
  pipeline(...streams,res,err=>{ if(err) res.destroy() });
});
server.listen(port, "127.0.0.1", () => console.log("Serving static demo on loopback",port,files.size));
