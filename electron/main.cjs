// DocMind Local desktop app: a window onto DocMind Local with its own private, persistent storage on this computer.
const { app, BrowserWindow, session, shell } = require("electron");

const APP_URL = process.env.DOCMIND_URL || "https://pixel-perfect-prompt-543.lovable.app/local";
const ORIGIN = new URL(APP_URL).origin;

function createWindow() {
  const ses = session.fromPartition("persist:docmind");
  // Let the app talk to a model server on this computer without extra setup (Ollama/LM Studio CORS).
  ses.webRequest.onHeadersReceived({ urls: ["http://localhost/*", "http://127.0.0.1/*", "http://localhost:*/*", "http://127.0.0.1:*/*"] }, (d, cb) => {
    const h = { ...d.responseHeaders };
    h["Access-Control-Allow-Origin"] = [ORIGIN];
    h["Access-Control-Allow-Headers"] = ["*"];
    h["Access-Control-Allow-Methods"] = ["GET, POST, OPTIONS"];
    cb({ responseHeaders: h, statusLine: d.method === "OPTIONS" ? "HTTP/1.1 204 No Content" : d.statusLine });
  });
  const win = new BrowserWindow({
    width: 1280, height: 860, title: "DocMind Local", backgroundColor: "#f6f3ec",
    webPreferences: { partition: "persist:docmind", contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (new URL(url).origin !== ORIGIN) { e.preventDefault(); shell.openExternal(url); } });
  win.loadURL(APP_URL).catch(() => win.loadURL("data:text/html,<h2 style='font-family:sans-serif;padding:2rem'>DocMind needs internet the first time it opens. After that it works offline.</h2>"));
}

app.whenReady().then(createWindow);
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
