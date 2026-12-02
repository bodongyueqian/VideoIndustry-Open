// @covers handlers/nativeProjectWindow.js, handlers/project.js (open/validate only)
jest.mock('electron', () => ({ dialog: {} }));
jest.mock('./config', () => ({ getCacheDir: jest.fn() }));
jest.mock('../services/projectWatcher', () => ({ projectWatcher: { start: jest.fn() } }));
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getCacheDir } = require('./config');
const { projectWatcher } = require('../services/projectWatcher');
const project = require('./project');
const { windowAppearance, loadWorkspace, installProjectMenu } = require('./nativeProjectWindow');

let root;
let win;
let dialog;
let Menu;
let open;
let openPath;
function fixture(name, settings = {}) {
  const directory = path.join(root, name);
  fs.mkdirSync(directory);
  if (settings !== undefined) fs.writeFileSync(path.join(directory, 'settings.json'), JSON.stringify(settings));
  return directory;
}
beforeEach(() => {
  jest.clearAllMocks();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'videoindustry-native-window-'));
  getCacheDir.mockReturnValue(path.join(root, 'app-data', 'cache'));
  project.setCurrentProject(null);
  win = { isDestroyed: jest.fn(() => false), loadURL: jest.fn().mockResolvedValue(), loadFile: jest.fn().mockResolvedValue(), show: jest.fn(), focus: jest.fn() };
  dialog = { showOpenDialog: jest.fn(), showMessageBox: jest.fn().mockResolvedValue({ response: 0 }) };
  Menu = { buildFromTemplate: jest.fn((template) => template), setApplicationMenu: jest.fn() };
  ({ openProjectFromMenu: open, openProjectPath: openPath } = installProjectMenu({
    app: { isPackaged: true }, BrowserWindow: { getFocusedWindow: () => win, getAllWindows: () => [win] },
    Menu, dialog, project, createWindow: jest.fn(), platform: 'darwin', environment: {},
  }));
});
afterEach(() => {
  project.setCurrentProject(null);
  fs.rmSync(root, { recursive: true, force: true });
});

test('uses inset native controls on macOS and retains the standard roles and shortcut', () => {
  expect(windowAppearance('darwin')).toMatchObject({ titleBarStyle: 'hiddenInset', backgroundColor: '#1a1a1a', trafficLightPosition: { x: 14, y: 12 } });
  expect(windowAppearance('win32').titleBarStyle).toBe('default');
  const template = Menu.buildFromTemplate.mock.calls[0][0];
  expect(template.map((item) => item.role || item.label)).toEqual(['appMenu', 'File', 'editMenu', 'viewMenu', 'windowMenu']);
  expect(template[1].submenu[0]).toMatchObject({ accelerator: 'CmdOrCtrl+O', click: open });
});

test('cancel retains the current project, its watcher, and the current page', async () => {
  const current = fixture('current');
  project.setCurrentProject(current);
  projectWatcher.start.mockClear();
  dialog.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });
  await open();
  expect(project.getCurrentProject()).toBe(current);
  expect(projectWatcher.start).not.toHaveBeenCalled();
  expect(win.loadFile).not.toHaveBeenCalled();
  expect(dialog.showMessageBox).not.toHaveBeenCalled();
});

test('opens and switches existing projects through the real handler and packaged file route', async () => {
  const first = fixture('工程 A #?');
  const next = fixture('工程 B');
  for (const directory of [first, next]) {
    dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [directory] });
    await open();
    expect(project.getCurrentProject()).toBe(directory);
    expect(win.loadFile).toHaveBeenLastCalledWith(path.resolve(__dirname, '../dist/index.html'), { query: { projectPath: directory }, hash: '/project' });
  }
  expect(dialog.showOpenDialog.mock.calls[0][1].properties).toEqual(['openDirectory']);
  expect(fs.existsSync(path.join(root, 'app-data'))).toBe(false);
  expect(dialog.showMessageBox).not.toHaveBeenCalled();
});

test.each(['ordinary', 'broken-settings', 'array-settings', 'broken-story', 'broken-chapter'])('%s fails without replacing the current valid project or creating config', async (kind) => {
  const current = fixture('current');
  project.setCurrentProject(current);
  const directory = fixture('candidate', {});
  if (kind === 'ordinary') fs.unlinkSync(path.join(directory, 'settings.json'));
  if (kind === 'broken-settings') fs.writeFileSync(path.join(directory, 'settings.json'), '{');
  if (kind === 'array-settings') fs.writeFileSync(path.join(directory, 'settings.json'), '[]');
  if (kind === 'broken-story') fs.writeFileSync(path.join(directory, 'story.json'), '{');
  if (kind === 'broken-chapter') {
    fs.mkdirSync(path.join(directory, 'chapters'));
    fs.writeFileSync(path.join(directory, 'chapters/chapter.json'), '{');
  }
  const before = fs.readdirSync(directory);
  dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [directory] });
  await open();
  expect(project.getCurrentProject()).toBe(current);
  expect(projectWatcher.start).toHaveBeenLastCalledWith(current);
  expect(win.loadFile).not.toHaveBeenCalled();
  expect(dialog.showMessageBox).toHaveBeenCalledWith(win, expect.objectContaining({ type: 'error', detail: expect.any(String) }));
  expect(fs.readdirSync(directory)).toEqual(before);
  expect(fs.existsSync(path.join(root, 'app-data/recent-projects.json'))).toBe(false);
});

test('development navigation encodes project paths and clears stale query/hash', async () => {
  const directory = '/tmp/工程 #1? & test';
  await loadWorkspace(win, { isPackaged: false, environment: { VITE_DEV_SERVER_URL: 'http://localhost:3210/?old=1#stale' } }, directory);
  const url = new URL(win.loadURL.mock.calls[0][0]);
  expect(url.origin).toBe('http://localhost:3210');
  expect(url.pathname).toBe('/project');
  expect(url.searchParams.get('projectPath')).toBe(directory);
  expect(url.searchParams.has('old')).toBe(false);
  expect(url.hash).toBe('');
  await loadWorkspace(win, { isPackaged: false, environment: { NODE_ENV: 'production' } }, directory);
  expect(win.loadFile).toHaveBeenCalled();
});

test('prevents concurrent open dialogs and allows another attempt after an error', async () => {
  let finish;
  dialog.showOpenDialog.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const pending = open();
  await open();
  expect(dialog.showOpenDialog).toHaveBeenCalledTimes(1);
  finish({ canceled: true });
  await pending;
  dialog.showOpenDialog.mockRejectedValueOnce(new Error('目录选择器不可用'));
  await open();
  expect(dialog.showMessageBox).toHaveBeenCalledWith(win, expect.objectContaining({ detail: '目录选择器不可用' }));
  dialog.showOpenDialog.mockResolvedValueOnce({ canceled: true });
  await open();
  expect(dialog.showOpenDialog).toHaveBeenCalledTimes(3);
});

test('directory argument opens directly without a picker or history storage', async () => {
  const directory = fixture('skill 工程');
  await openPath(directory);
  expect(project.getCurrentProject()).toBe(directory);
  expect(dialog.showOpenDialog).not.toHaveBeenCalled();
  expect(win.loadFile).toHaveBeenCalledWith(path.resolve(__dirname, '../dist/index.html'), { query: { projectPath: directory }, hash: '/project' });
  expect(fs.existsSync(path.join(root, 'app-data'))).toBe(false);
});

test('parses explicit and positional directory arguments with spaces and relative paths', () => {
  const { projectPathFromArgs } = require('./nativeProjectWindow');
  expect(projectPathFromArgs(['--project', './项目 A'], '/tmp')).toBe('/tmp/项目 A');
  expect(projectPathFromArgs(['/tmp/项目 B'])).toBe('/tmp/项目 B');
  expect(projectPathFromArgs([])).toBeNull();
  expect(projectPathFromArgs(['--project'])).toBeNull();
  expect(projectPathFromArgs(['--project', '--debug'])).toBeNull();
  expect(projectPathFromArgs(['--project', '--allow-file-access-from-files', '/tmp/项目 B'])).toBe('/tmp/项目 B');
});


test('File export opens the renderer dialog only for an existing project', () => {
  win.webContents = { send: jest.fn() };
  const entry = Menu.buildFromTemplate.mock.calls[0][0][1].submenu.find((item) => item.id === 'export-video');
  expect(entry).toMatchObject({ label: '导出视频…', accelerator: 'CmdOrCtrl+Shift+E' });
  entry.click();
  expect(win.webContents.send).not.toHaveBeenCalled();
  project.setCurrentProject(fixture('export-project'));
  entry.click();
  expect(win.webContents.send).toHaveBeenCalledWith('video:requestExport');
  win.isDestroyed.mockReturnValue(true);
  entry.click();
  expect(win.webContents.send).toHaveBeenCalledTimes(1);
});
