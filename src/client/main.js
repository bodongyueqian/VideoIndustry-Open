const { app, BrowserWindow, ipcMain, protocol, nativeTheme, Menu, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { projectWatcher } = require('./services/projectWatcher');
const handlers = require('./handlers');
const { windowAppearance, loadWorkspace, installProjectMenu, projectPathFromArgs } = require('./handlers/nativeProjectWindow');

let pendingProjectPath = projectPathFromArgs(process.argv.slice(process.defaultApp ? 2 : 1));
let projectWindow;
const singleInstance = app.requestSingleInstanceLock({ projectPath: pendingProjectPath });
if (!singleInstance) app.quit();
app.on('second-instance', async (_event, argv, workingDirectory, data) => {
  // Some Electron/macOS versions omit additionalData and reorder Chromium switches.
  const args = argv.slice(1);
  if (process.defaultApp) {
    const entry = args.findIndex(arg => !arg.startsWith('-'));
    if (entry >= 0) args.splice(entry, 1);
  }
  const requested = data?.projectPath || projectPathFromArgs(args, workingDirectory);
  if (requested && projectWindow) await projectWindow.openProjectPath(requested);
  else if (requested) pendingProjectPath = requested;
  else {
    const win = BrowserWindow.getAllWindows()[0] || createWindow();
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
});
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (projectWindow) void projectWindow.openProjectPath(filePath);
  else pendingProjectPath = filePath;
});

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'videoindustry-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

function registerMediaProtocol() {
  protocol.handle('videoindustry-media', async (request) => {
    const currentProject = handlers.project.getCurrentProject();
    if (!currentProject) return new Response('No project opened', { status: 404 });

    const url = new URL(request.url);
    const encodedPath = url.hostname === 'local'
      ? url.pathname
      : `${url.hostname}${url.pathname}`;
    const mediaPath = decodeURIComponent(encodedPath);
    const projectRoot = path.resolve(currentProject);
    const targetPath = path.isAbsolute(mediaPath)
      ? path.resolve(mediaPath)
      : path.resolve(projectRoot, mediaPath);
    if (targetPath !== projectRoot && !targetPath.startsWith(projectRoot + path.sep)) {
      return new Response('Forbidden', { status: 403 });
    }
    if (!fs.existsSync(targetPath)) return new Response('Not found', { status: 404 });

    const stat = fs.statSync(targetPath);
    const range = request.headers.get('range');
    if (range) {
      const match = range.match(/bytes=(\d*)-(\d*)/);
      const start = match?.[1] ? Number(match[1]) : 0;
      const end = match?.[2] ? Number(match[2]) : stat.size - 1;
      const safeStart = Math.max(0, Math.min(start, stat.size - 1));
      const safeEnd = Math.max(safeStart, Math.min(end, stat.size - 1));
      const chunk = fs.readFileSync(targetPath).subarray(safeStart, safeEnd + 1);
      return new Response(chunk, {
        status: 206,
        headers: {
          'Content-Type': getMimeType(targetPath),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
          'Content-Range': `bytes ${safeStart}-${safeEnd}/${stat.size}`,
          'Content-Length': String(chunk.length),
        },
      });
    }

    const buffer = fs.readFileSync(targetPath);
    return new Response(buffer, {
      headers: {
        'Content-Type': getMimeType(targetPath),
        'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
        'Content-Length': String(stat.size),
      },
    });
  });
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.mp4' || ext === '.m4v') return 'video/mp4';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.wav') return 'audio/wav';
  return 'application/octet-stream';
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 800,
    height: 600,
    ...windowAppearance(),
    minWidth: 900,
    minHeight: 640,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.workspaceReady = loadWorkspace(mainWindow, { isPackaged: app.isPackaged }, process.env.VIDEOINDUSTRY_E2E_PROJECT);

  // Start maximized so it fills the screen but keeps the window controls visible
  mainWindow.maximize();
  return mainWindow;
}

/**
 * 注册所有 IPC 路由
 * 自动从 handlers.routes 中读取并注册
 */
function registerIpcHandlers() {
  const routes = handlers.routes;

  // 自动注册所有路由
  Object.entries(routes).forEach(([routeName, handler]) => {
    ipcMain.handle(routeName, async (event, ...args) => {
      return handler(...args);
    });
  });
}

nativeTheme.themeSource = 'dark';

app.whenReady().then(async () => {
  if (!singleInstance) return;
  if (process.platform === 'darwin') app.dock.setIcon(path.join(__dirname, 'icon.png'));
  // 注册所有 IPC 处理器
  registerIpcHandlers();
  require('./handlers/videoExport').registerVideoExportIpc({ ipcMain, dialog, BrowserWindow, shell, project: handlers.project });
  registerMediaProtocol();

  // 创建窗口
  const win = createWindow();
  projectWindow = installProjectMenu({ app, BrowserWindow, Menu, dialog, project: handlers.project, createWindow });
  ipcMain.handle('window:openProject', () => projectWindow.openProjectFromMenu());
  await win.workspaceReady;
  if (pendingProjectPath) {
    const requested = pendingProjectPath;
    pendingProjectPath = null;
    await projectWindow.openProjectPath(requested);
  }

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

projectWatcher.on('change', (payload) => {
  BrowserWindow.getAllWindows().forEach((win) => {
    if (!win.isDestroyed()) win.webContents.send('project:changed', payload);
  });
});

app.on('before-quit', () => projectWatcher.stop());

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});
