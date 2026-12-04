/* يشغّل اللعبة من جهازك بدون ما ينزّل أي شي (Node بس).
   التشغيل من مجلد المشروع:   node tools/serve.js
   بعدها افتح المتصفح على:    http://localhost:5577
   للإيقاف: Ctrl + C */
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const PORT = Number(process.argv[2]) || 5577;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8"
};

http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(ROOT, p);
  // ما نسمح بالطلوع برا مجلد المشروع
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end("ممنوع"); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); return res.end("الصفحة مو موجودة"); }
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store" // المتصفح يجيب آخر تعديل دايم
    });
    res.end(data);
  });
}).listen(PORT, () => {
  console.log(`\n  ✓ اللعبة شغالة: http://localhost:${PORT}\n  للإيقاف: Ctrl + C\n`);
});
