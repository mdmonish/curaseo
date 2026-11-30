import http from "node:http";
import fs from "node:fs";
import type { AddressInfo } from "node:net";

/** A deliberately weak local website used by the end-to-end tests. */
const pages: Record<string, string> = {
  "/": `<!doctype html><html><head><title>Home</title>
    <script src="/js/jquery-1.12.4.min.js"></script>
    <meta name="generator" content="WordPress 5.2.1"></head>
    <body><h1>Sharma Bakery</h1><h1>Order now</h1>
    <p>Fresh eggless cakes, cookies and custom birthday cakes baked every morning in Lajpat Nagar, Delhi since 1998.</p>
    <img src="/img/chocolate-truffle-cake.jpg"><img src="/img/IMG_2034.jpg"><img src="/img/icon-phone.png" width="16" height="16">
    <a href="/about">About</a> <a href="/cakes">Cakes</a> <a href="/missing">Old page</a>
    <a href="tel:+919812345678">Call</a> <a href="https://instagram.com/sharmabakery">Instagram</a>
    </body></html>`,
  "/about": `<!doctype html><html lang="en"><head><title>About</title><meta name="viewport" content="width=device-width"></head>
    <body><h1>About us</h1><p>We are a family bakery.</p></body></html>`,
  "/cakes": `<!doctype html><html lang="en"><head><title>Cakes | Sharma Bakery</title><meta name="viewport" content="width=device-width">
    <meta name="description" content="Cakes"></head>
    <body><h1>Cakes</h1><p>${"Chocolate truffle, pineapple and red velvet cakes made to order. ".repeat(40)}</p></body></html>`,
};

export async function startFixtureSite(): Promise<{ origin: string; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0]!;
    res.setHeader("Server", "Apache/2.4.29 (Ubuntu)");
    res.setHeader("X-Powered-By", "PHP/7.2");
    if (path === "/.well-known/seo-platform-verify.txt" && fs.existsSync("/tmp/verify-token")) {
      res.writeHead(200, { "content-type": "text/plain" });
      return res.end(fs.readFileSync("/tmp/verify-token", "utf8"));
    }
    if (path === "/.env") {
      res.writeHead(200, { "content-type": "text/plain" });
      return res.end("DB_PASSWORD=hunter2\nAPI_KEY=abc\n");
    }
    const html = pages[path];
    if (!html) {
      res.writeHead(404, { "content-type": "text/html" });
      return res.end("<h1>Not found</h1>");
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "set-cookie": "session=abc; Path=/" });
    res.end(html);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { origin: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(() => r())) };
}
