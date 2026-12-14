// Local-only preview at the GitHub Pages project path. Never serve the checkout.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import { pathToFileURL } from "node:url";

const types = {
  "index.html": "text/html; charset=utf-8", "site.js": "text/javascript",
  "site.css": "text/css", "mark.svg": "image/svg+xml", "walkthrough.webm": "video/webm",
  "fleet.png": "image/png", "cache.png": "image/png", "changes.png": "image/png", "social.png": "image/png"
};

export async function startPreview() {
  const base = "/clustergauge/";
  const server = createServer(async (req, res) => {
    const name = req.url.slice(base.length) || "index.html";
    if (req.headers.host !== "127.0.0.1:" + server.address().port ||
        req.method !== "GET" || !req.url.startsWith(base) || !Object.hasOwn(types, name)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const bytes = await readFile(new URL("../marketing/" + name, import.meta.url));
      res.writeHead(200, { "Content-Type": types[name], "Content-Length": bytes.length,
        "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" });
      res.end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { server, url: "http://127.0.0.1:" + server.address().port + base };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startPreview();
  console.log("Open", url, "in your browser. Press Ctrl+C to stop.");
}
