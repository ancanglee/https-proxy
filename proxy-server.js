#!/usr/bin/env node
// https-proxy: HTTP/HTTPS forward proxy

const http = require("http");
const net = require("net");
const fs = require("fs");
const path = require("path");

const PORT = parseInt(process.env.PROXY_PORT || "8443", 10);
const AUTH = process.env.PROXY_AUTH || "";
const LOG_DIR = process.env.PROXY_LOG_DIR || ".";
const ENABLE_HTTPS = process.env.PROXY_ENABLE_HTTPS !== "false"; // 默认开启
const ENABLE_HTTP = process.env.PROXY_ENABLE_HTTP === "true";    // 默认关闭

fs.mkdirSync(LOG_DIR, { recursive: true });
const logStream = fs.createWriteStream(path.join(LOG_DIR, "https-proxy.log"), { flags: "a" });

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  logStream.write(line + "\n");
}

function checkAuth(req) {
  if (!AUTH) return true;
  const hdr = req.headers["proxy-authorization"] || "";
  return hdr === "Basic " + Buffer.from(AUTH).toString("base64");
}

const server = http.createServer((req, res) => {
  if (!ENABLE_HTTP) {
    res.writeHead(405);
    res.end("HTTP proxy disabled");
    return;
  }

  if (!checkAuth(req)) {
    res.writeHead(407);
    res.end("Proxy Authentication Required");
    return;
  }

  const url = new URL(req.url);
  const src = `${req.socket.remoteAddress}:${req.socket.remotePort}`;
  log(`[http] ${src} -> ${url.host}${url.pathname}`);

  const proxyReq = http.request(url, { method: req.method, headers: req.headers }, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  });

  proxyReq.on("error", (err) => {
    log(`[http-err] ${src} -> ${url.host} ${err.message}`);
    res.writeHead(502);
    res.end("Bad Gateway");
  });

  req.pipe(proxyReq);
});

server.on("connect", (req, clientSocket, head) => {
  if (!ENABLE_HTTPS) {
    clientSocket.write("HTTP/1.1 405 HTTPS proxy disabled\r\n\r\n");
    clientSocket.destroy();
    return;
  }

  if (!checkAuth(req)) {
    log(`[auth-fail] ${clientSocket.remoteAddress}`);
    clientSocket.write("HTTP/1.1 407 Proxy Authentication Required\r\n\r\n");
    clientSocket.destroy();
    return;
  }

  const [host, portStr] = req.url.split(":");
  const port = parseInt(portStr || "443", 10);
  const src = `${clientSocket.remoteAddress}:${clientSocket.remotePort}`;
  log(`[https] ${src} -> ${host}:${port}`);

  const targetSocket = net.connect(port, host, () => {
    clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    if (head.length > 0) targetSocket.write(head);
    targetSocket.pipe(clientSocket);
    clientSocket.pipe(targetSocket);
  });

  targetSocket.on("error", (err) => {
    log(`[target-err] ${src} -> ${host}:${port} ${err.message}`);
    clientSocket.write("HTTP/1.1 502 Bad Gateway\r\n\r\n");
    clientSocket.destroy();
  });

  clientSocket.on("error", (err) => {
    log(`[client-err] ${src} ${err.message}`);
    targetSocket.destroy();
  });
});

const modes = [ENABLE_HTTPS && "HTTPS", ENABLE_HTTP && "HTTP"].filter(Boolean).join("+") || "NONE";
server.listen(PORT, () => {
  log(`https-proxy listening on :${PORT} [${modes}]` + (AUTH ? " (auth enabled)" : " (no auth)"));
});
