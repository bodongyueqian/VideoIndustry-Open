// @doc docs/product/features/native-project-window.md
// @test handlers/nativeProjectWindow.test.js
const path = require('path');

const WORKSPACE_BACKGROUND = '#1a1a1a';

function windowAppearance(platform = process.platform) {
  return {
    backgroundColor: WORKSPACE_BACKGROUND,
    ...(platform === 'darwin' ? {
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 14, y: 12 },
    } : { titleBarStyle: 'default' }),
  };
}

// Keep the development BrowserRouter and packaged HashRouter routes equivalent.
function loadWorkspace(win, { isPackaged, environment = process.env, clientRoot = path.join(__dirname, '..') }, projectPath) {
  if (!isPackaged && environment.NODE_ENV !== 'production') {
    const url = new URL(environment.VITE_DEV_SERVER_URL || 'http://localhost:3000');
    url.pathname = projectPath ? '/project' : '/';
    url.search = '';
    url.hash = '';
    if (projectPath) url.searchParams.set('projectPath', projectPath);
    return win.loadURL(url.toString());
  }
  return win.loadFile(path.join(clientRoot, 'dist', 'index.html'), projectPath
    ? { query: { projectPath }, hash: '/project' }
    : {});
}

function installProjectMenu({ app, BrowserWindow, Menu, dialog, project, createWindow, platform = process.platform, environment = process.env }) {
  let opening = false;
  let openQueue = Promise.resolve();
  const openProjectPathNow = async (projectPath) => {
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows().find((candidate) => !candidate.isDestroyed()) || createWindow();
    try {
      const result = await project.openProject(projectPath);
      if (!result?.success) throw new Error(result?.error || '无法读取所选工程');
      if (win.isDestroyed()) return;
      await loadWorkspace(win, { isPackaged: app.isPackaged, environment }, project.getCurrentProject());
      if (win.isMinimized?.()) win.restore();
      win.show();
      win.focus();
    } catch (error) {
      const options = { type: 'error', title: '打开工程失败', message: '无法打开所选工程', detail: error.message, buttons: ['好'] };
      if (!win.isDestroyed()) await dialog.showMessageBox(win, options);
      else await dialog.showMessageBox(options);
    }
  };
  const openProjectPath = (projectPath) => {
    openQueue = openQueue.catch(() => {}).then(() => openProjectPathNow(projectPath));
    return openQueue;
  };
  const openProjectFromMenu = async () => {
    if (opening) return;
    opening = true;
    let win;
    try {
      win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows().find((candidate) => !candidate.isDestroyed()) || createWindow();
      const selection = await dialog.showOpenDialog(win, {
        title: '打开工程', buttonLabel: '打开工程', properties: ['openDirectory'],
      });
      if (!selection.canceled && selection.filePaths?.length) await openProjectPath(selection.filePaths[0]);
    } catch (error) {
      const options = { type: 'error', title: '打开工程失败', message: '无法打开所选工程', detail: error.message, buttons: ['好'] };
      if (win && !win.isDestroyed()) await dialog.showMessageBox(win, options);
      else await dialog.showMessageBox(options);
    } finally {
      opening = false;
    }
  };

  const template = [
    ...(platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: '打开工程…', accelerator: 'CmdOrCtrl+O', click: openProjectFromMenu },
      { id: 'export-video', label: '导出视频…', accelerator: 'CmdOrCtrl+Shift+E', click: () => {
        if (!project.getCurrentProject()) return;
        const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows().find((candidate) => !candidate.isDestroyed());
        if (win && !win.isDestroyed()) win.webContents.send('video:requestExport');
      } },
      { type: 'separator' },
      { role: platform === 'darwin' ? 'close' : 'quit' },
    ] },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ];
  const nativeMenu = Menu.buildFromTemplate(template);
  const fileMenu = nativeMenu.items?.find((item) => item.label === 'File')?.submenu;
  fileMenu?.on?.('menu-will-show', () => {
    const item = nativeMenu.getMenuItemById('export-video');
    if (item) item.enabled = Boolean(project.getCurrentProject());
  });
  Menu.setApplicationMenu(nativeMenu);
  return { openProjectFromMenu, openProjectPath };
}

function projectPathFromArgs(args, cwd = process.cwd()) {
  const index = args.indexOf('--project');
  const candidate = index >= 0
    ? args.slice(index + 1).filter((arg) => !arg.startsWith('-')).at(-1)
    : args.find((arg) => !arg.startsWith('-'));
  return candidate && !candidate.startsWith('-') ? path.resolve(cwd, candidate) : null;
}

module.exports = { windowAppearance, loadWorkspace, installProjectMenu, projectPathFromArgs };
