const { app, BrowserWindow, protocol, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');

app.setName('LumiTone');

const APP_ROOT = path.join(__dirname, 'dist-web');
const DEV_URL = process.env.LUMITONE_DEV_URL || '';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.wasm': 'application/wasm',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};

function mimeFor(filePath) {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

// 自定义安全协议：让打包后的页面拥有稳定的 app://lumitone 源，ES Module 与 Web Worker 都能正常工作
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1040,
    minHeight: 700,
    show: false,
    backgroundColor: '#0c0d10',
    title: 'LumiTone 拾光调色',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0c0d10',
      symbolColor: '#d8d3cb',
      height: 58,
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // 外部链接一律交给系统浏览器，不在应用窗口内打开
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const current = mainWindow.webContents.getURL();
    if (url !== current && !url.startsWith('app://lumitone/') && !url.startsWith(DEV_URL)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  if (DEV_URL) {
    mainWindow.loadURL(DEV_URL);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadURL('app://lumitone/index.html');
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerAppProtocol() {
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url);
      if (url.host !== 'lumitone') return new Response('Not found', { status: 404 });
      let rel = decodeURIComponent(url.pathname || '/');
      if (!rel || rel === '/') rel = '/index.html';
      const filePath = path.normalize(path.join(APP_ROOT, rel));
      const rootWithSep = APP_ROOT.endsWith(path.sep) ? APP_ROOT : APP_ROOT + path.sep;
      if (!filePath.startsWith(rootWithSep)) {
        return new Response('Forbidden', { status: 403 });
      }
      const data = await fs.readFile(filePath);
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': mimeFor(filePath),
          'Cache-Control': 'no-cache',
        },
      });
    } catch (err) {
      return new Response('Not found', { status: 404 });
    }
  });
}

function registerIpc() {
  ipcMain.handle('lumitone:save-image', async (event, payload) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
      const dataUrl = payload && typeof payload.dataUrl === 'string' ? payload.dataUrl : '';
      const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
      if (!match) throw new Error('导出数据无效');
      const mime = match[1];
      const defaultName = (payload && typeof payload.defaultName === 'string' && payload.defaultName) || 'LumiTone.jpg';
      const isPng = mime.includes('png');
      const ext = isPng ? 'png' : 'jpg';
      let suggested = defaultName.replace(/[\\/:*?"<>|]/g, '_');
      if (!/\.(jpe?g|png)$/i.test(suggested)) suggested += `.${ext}`;
      const pictures = app.getPath('pictures');
      // 自动化测试钩子：设置 LUMITONE_AUTOSAVE_DIR 时跳过系统保存对话框，直接写入该目录
      const autoSaveDir = process.env.LUMITONE_AUTOSAVE_DIR;
      let filePath;
      if (autoSaveDir) {
        await fs.mkdir(autoSaveDir, { recursive: true });
        filePath = path.join(autoSaveDir, suggested);
      } else {
        const picked = await dialog.showSaveDialog(win, {
          title: '导出调色照片',
          buttonLabel: '保存',
          defaultPath: path.join(pictures, suggested),
          filters: isPng
            ? [{ name: 'PNG 图片（无损）', extensions: ['png'] }]
            : [{ name: 'JPEG 图片', extensions: ['jpg', 'jpeg'] }],
          properties: ['createDirectory', 'showOverwriteConfirmation'],
        });
        if (picked.canceled || !picked.filePath) return { canceled: true };
        filePath = picked.filePath;
      }
      await fs.writeFile(filePath, Buffer.from(match[2], 'base64'));
      return { saved: true, path: filePath };
    } catch (err) {
      return { saved: false, error: err && err.message ? err.message : String(err) };
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.lumitone.app');
    Menu.setApplicationMenu(null);
    if (!DEV_URL && fsSync.existsSync(APP_ROOT)) registerAppProtocol();
    registerIpc();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}