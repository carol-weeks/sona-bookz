// SPDX-License-Identifier: AGPL-3.0-or-later
// Book Adventures With Sona for Windows: shows the app (www) in a window that NVDA, JAWS and Narrator can read.
// It only goes on the internet to the Internet Archive, where the LibriVox books are.
// Copyright (C) 2026 Carol and Josh (jhdrummer3).
"use strict";
const { app, BrowserWindow, Menu, ipcMain, session, protocol, net, shell } = require("electron");
const path = require("path");
const { pathToFileURL } = require("url");
// The app is served as app://bookz/, a secure address, so it can keep downloaded books.
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();
let win = null;
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
ipcMain.on("reader", e => { e.returnValue = app.accessibilitySupportEnabled; });
const WWW = path.join(__dirname, "www");
const allowed = u => /^(app|blob|devtools|data):/.test(u) || /^https:\/\/([a-z0-9-]+\.)*archive\.org\//.test(u);
app.whenReady().then(() => {
  protocol.handle("app", req => {
    const p = path.normalize(path.join(WWW, decodeURIComponent(new URL(req.url).pathname)));
    if (!p.startsWith(WWW + path.sep)) return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(p).toString());
  });
  session.defaultSession.webRequest.onBeforeRequest((d, done) => done({ cancel: !allowed(d.url) }));
  session.defaultSession.setPermissionRequestHandler((_w, _p, done) => done(false));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "&File", submenu: [{ role: "quit", label: "E&xit" }] },
    { role: "editMenu" },
    { label: "&View", submenu: [{ role: "zoomIn" }, { role: "zoomOut" }, { role: "resetZoom" }, { role: "togglefullscreen" }] }
  ]));
  win = new BrowserWindow({ width: 1000, height: 780, title: "Book Adventures With Sona", icon: path.join(__dirname, "icon.ico"),
    webPreferences: { preload: path.join(__dirname, "preload.js"), sandbox: true, contextIsolation: true, nodeIntegration: false } });
  // The Graphic Audio Books shelf's store button opens the GraphicAudio store in the web browser.
  win.webContents.setWindowOpenHandler(d => { if (d.url.startsWith("https://www.graphicaudio.net/")) shell.openExternal(d.url); return { action: "deny" }; });
  win.webContents.on("will-navigate", e => { if (!e.url.startsWith("app://")) e.preventDefault(); });
  win.loadURL("app://bookz/index.html");
});
app.on("window-all-closed", () => app.quit());
