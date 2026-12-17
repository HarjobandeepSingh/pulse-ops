import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import usage from "./api/usage.js";

const assets = new Map();
for (const [name, type] of Object.entries({
  "index.html": "text/html",
  "style.css": "text/css",
  "app.js": "text/javascript",
  "metrics.js": "text/javascript",
})) {
  assets.set("/" + name, {
    type,
    body: readFileSync(new URL("./public/" + name, import.meta.url)),
  });
}
const port = Number(process.env.PORT || 3000);
createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (path === "/api/usage") return usage(req, res);
  const asset = assets.get(path === "/" ? "/index.html" : path);
  if (!asset) return res.writeHead(404).end("Not found");
  res.writeHead(200, { "Content-Type": asset.type + "; charset=utf-8" });
  res.end(asset.body);
}).listen(port, () => console.log("Pulse running at http://localhost:" + port));
