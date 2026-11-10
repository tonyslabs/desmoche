// Desmoche de escritorio: una ventana que carga el juego en línea. Así siempre juegas la última versión
// (se actualiza solo con cada despliegue) y no hay nada que mantener aparte.
const { app, BrowserWindow, Menu, session, shell } = require('electron');
const path = require('path');

const URL_APP = process.env.DESMOCHE_URL || 'https://desmoche.drskxll.io';
const HOST = new URL(URL_APP).host;
// el login con Google solo funciona si el user agent no delata que es una ventana incrustada
const GOOGLE_HOSTS = ['accounts.google.com', 'accounts.youtube.com'];

app.setName('Desmoche');
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function create() {
  const ua = session.defaultSession.getUserAgent().replace(/\s*Electron\/\S+/i, '').replace(/\s*desmoche-desktop\/\S+/i, '');
  session.defaultSession.setUserAgent(ua);
  Menu.setApplicationMenu(null);

  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 360, minHeight: 560,
    backgroundColor: '#0B2A66', title: 'Desmoche', icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });

  win.loadURL(URL_APP);
  win.webContents.on('did-fail-load', (_e, code, desc, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) win.loadFile(path.join(__dirname, 'offline.html'), { query: { d: desc, u: URL_APP } });
  });

  const inApp = (u) => { try { const h = new URL(u).host; return h === HOST || GOOGLE_HOSTS.includes(h); } catch { return false; } };
  // lo que no es el juego (ni el login) se abre en el navegador del sistema
  win.webContents.setWindowOpenHandler(({ url }) => { if (!inApp(url) && /^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!inApp(url) && !url.startsWith('file:')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.on('closed', () => { win = null; });
}

app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());
