// DocMind Local desktop app: the whole Local edition is bundled (web/) and served from app://docmind, so it works with no internet.
const { app, BrowserWindow, net, protocol, session, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const SCHEME = "app";
const ORIGIN = "app://docmind";
const WEB = path.join(__dirname, "..", "web");
// The window title is the productName written by desktop/build-installers.mjs (DOCMIND_PRODUCT_NAME).
const APP_TITLE = require(path.join(__dirname, "..", "package.json")).productName || app.getName();

// Must run before "ready", or IndexedDB, fetch, workers and crypto.subtle don't work on app://.
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

function serve(req) {
  const { host, pathname } = new URL(req.url);
  if (host !== "docmind") return new Response("Not found", { status: 404 });
  const file = path.normalize(path.join(WEB, decodeURIComponent(pathname)));
  // Only files inside the bundled folder; anything else (or a folder) gets the app page.
  const inside = file.startsWith(WEB + path.sep) && path.extname(file) !== "";
  return net.fetch(pathToFileURL(inside ? file : path.join(WEB, "index.html")).toString());
}

function createWindow() {
  const ses = session.fromPartition("persist:docmind-app");
  ses.protocol.handle(SCHEME, serve);
  // Let the app talk to a model server on this computer without extra setup (Ollama/LM Studio CORS).
  ses.webRequest.onHeadersReceived({ urls: ["http://localhost/*", "http://127.0.0.1/*", "http://localhost:*/*", "http://127.0.0.1:*/*"] }, (d, cb) => {
    const h = { ...d.responseHeaders };
    h["Access-Control-Allow-Origin"] = [ORIGIN];
    h["Access-Control-Allow-Headers"] = ["*"];
    h["Access-Control-Allow-Methods"] = ["GET, POST, OPTIONS"];
    cb({ responseHeaders: h, statusLine: d.method === "OPTIONS" ? "HTTP/1.1 204 No Content" : d.statusLine });
  });
  const win = new BrowserWindow({
    width: 1280, height: 860, title: APP_TITLE, backgroundColor: "#f6f3ec",
    webPreferences: { partition: "persist:docmind-app", contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (new URL(url).origin !== ORIGIN) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.loadURL(`${ORIGIN}/index.html#/local`);
}

app.whenReady().then(createWindow);
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
