// Real production renderer and IPC; all fixtures and Chromium data are temporary.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, BrowserWindow, dialog, Menu } = require('electron');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'videoindustry-entry-'));
app.setPath('userData', path.join(root, 'chromium'));
process.env.VIDEOINDUSTRY_CONFIG_HOME = path.join(root, 'config');
process.env.NODE_ENV = 'production';
delete process.env.VIDEOINDUSTRY_E2E_PROJECT;
const fixture = (name) => {
  const directory = path.join(root, name);
  fs.mkdirSync(directory);
  fs.writeFileSync(path.join(directory, 'settings.json'), JSON.stringify({ project_name: name }));
  return directory;
};
const first = fixture('项目 A #?');
const second = fixture('项目 B');
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const assert = (value, message) => { if (!value) throw Error(message); };
const withProject = process.argv.includes('--with-project');
if (withProject) process.argv.push('--project', first);
require('../main');
app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  const js = source => win.webContents.executeJavaScript(source);
  const until = async source => {
    for (let i = 0; i < 80; i++) {
      try { if (await js(source)) return; } catch {}
      await wait(100);
    }
    throw Error(`Timed out: ${source}`);
  };
  if (!withProject) {
  await until(`document.querySelector('.project-welcome button')?.textContent.trim() === '打开项目'`);
  assert(await js('document.querySelectorAll("button").length === 1'), 'Empty workspace must have one button');
  assert(await js(`document.querySelector('.project-welcome h1')?.textContent === 'VideoIndustry'`), 'Brand name missing');
  assert(await js(`document.querySelector('.project-welcome__logo').getBoundingClientRect().width >= 280`), 'Welcome logo must be prominent');
  assert(Menu.getApplicationMenu().items.some(item => item.label === 'File'), 'File menu missing');
  dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
  await js('window.electronAPI.openProjectDialog()');
  assert(await js(`document.querySelector('.project-welcome button')?.textContent.trim() === '打开项目'`), 'Cancel changed empty state');
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [first] });
  await js("document.querySelector('.project-welcome button').click()");
  }
  await until(`document.querySelector('.desktop-project-title')?.textContent === '项目 A #?'`);
  const secondaryEntry = path.join(root, 'secondary.cjs');
  fs.writeFileSync(secondaryEntry, `require('electron').app.setPath('userData', ${JSON.stringify(app.getPath('userData'))});require(${JSON.stringify(path.resolve(__dirname, '../main.js'))});`);
  const secondary = require('child_process').spawn(process.execPath, [secondaryEntry, '--project', second], { stdio: ['ignore', 'pipe', 'pipe'] });
  secondary.stdout.on('data', data => process.stdout.write(data));
  secondary.stderr.on('data', data => process.stderr.write(data));
  secondary.on('error', error => { console.error(error); app.exit(1); });
  await until(`document.querySelector('.desktop-project-title')?.textContent === '项目 B'`);
  let errorShown = false;
  dialog.showMessageBox = async () => { errorShown = true; return { response: 0 }; };
  app.emit('open-file', { preventDefault() {} }, root);
  for (let i=0; i<40 && !errorShown; i++) await wait(50);
  assert(errorShown, 'Invalid project did not show error');
  assert(await js(`document.querySelector('.desktop-project-title')?.textContent === '项目 B'`), 'Invalid project replaced working project');
  assert(!fs.existsSync(path.join(root, 'config/recent-projects.json')), 'History file was created');
  const out = path.resolve(__dirname, '../../../test-output/project-entry-empty.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  require('../handlers/project').setCurrentProject(null);
  await win.loadFile(path.resolve(__dirname, '../dist/index.html'));
  await until(`document.querySelector('.project-welcome button')?.textContent.trim() === '打开项目'`);
  fs.writeFileSync(out, (await win.webContents.capturePage()).toPNG());
  win.unmaximize();
  win.setSize(900, 640);
  await until(`window.innerWidth <= 900`);
  assert(await js(`(() => {
    const rect = document.querySelector('.project-welcome button').getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= window.innerHeight && rect.left >= 0 && rect.right <= window.innerWidth;
  })()`), 'Open button must remain visible in a small window');
  await js(`document.querySelector('.project-welcome button').focus()`);
  assert(await js(`document.activeElement === document.querySelector('.project-welcome button')`), 'Open button must accept keyboard focus');
  fs.writeFileSync(out.replace('.png', '-compact.png'), (await win.webContents.capturePage()).toPNG());
  console.log(JSON.stringify({ success: true, checks: [...(withProject ? ['startup directory argument'] : ['empty workspace', 'cancel', 'open button IPC']), 'real second process directory switch', 'invalid directory preserves project', 'no recent project storage'], screenshot: out }));
}).then(() => app.quit()).catch(error => { console.error(error); app.exit(1); });
app.on('quit', () => fs.rmSync(root, { recursive: true, force: true }));
