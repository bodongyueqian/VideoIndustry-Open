#!/usr/bin/env node
// @covers src/components/VideoExport.jsx, preload.js, handlers/videoExport.js
// Real production renderer / IPC / encoder. Save picker is stubbed to temporary paths.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { app, BrowserWindow, dialog, shell } = require('electron');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'video-export-ui-'));
const project = path.join(root, 'project');
fs.mkdirSync(path.join(project, 'chapters'), { recursive: true });
app.setPath('userData', path.join(root, 'user'));
const write = (file, data) => fs.writeFileSync(path.join(project, file), JSON.stringify(data));
write('settings.json', { project_name: '视频导出验收' });
write('story.json', { chapters: [{ id: 'one', title: '第一章' }, { id: 'two', title: '第二章' }] });
for (const [id, color] of [['one', 'blue'], ['two', 'purple']]) {
  execFileSync(require('ffmpeg-static'), ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=160x90:d=0.6`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(project, `${id}.mp4`)]);
  write(`chapters/${id}.json`, { id, title: id === 'one' ? '第一章' : '第二章', timeline: [{ id, file_path: `${id}.mp4`, duration: 0.6 }] });
}
let pickerCanceled = false;
let revealed = '';
const output = path.join(root, 'export.mp4');
dialog.showSaveDialog = async () => pickerCanceled ? { canceled: true } : { filePath: output, canceled: false };
shell.showItemInFolder = (file) => { revealed = file; };
process.env.NODE_ENV = 'production';
process.env.VIDEOINDUSTRY_E2E_PROJECT = project;
require('../main');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  const js = (code) => win.webContents.executeJavaScript(code);
  const waitFor = async (code) => {
    for (let i = 0; i < 300; i++) { if (await js(code)) return; await delay(50); }
    throw new Error(`等待超时：${code}`);
  };
  const clickText = (text) => js(`[...document.querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(text)})?.click()`);
  try {
    await waitFor(`!!document.querySelector('[data-chapter-id=one]')`);
    const icon = `[aria-label="视频导出"]`;
    assert.equal(await js(`document.querySelector('${icon}').textContent`), '');
    await js(`document.querySelector('${icon}').click()`);
    await waitFor(`!!document.querySelector('[role=dialog]')`);
    await js(`(()=>{const s=document.querySelectorAll('[role=dialog] select');s[0].value='project';s[0].dispatchEvent(new Event('change',{bubbles:true}));s[1].value='720p';s[1].dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await clickText('选择位置并导出');
    await waitFor(`document.querySelector('[role=dialog]').textContent.includes('视频导出完成')`);
    assert.ok(fs.statSync(output).size > 0);
    execFileSync(require('ffmpeg-static'), ['-v', 'error', '-xerror', '-i', output, '-f', 'null', '-']);
    const stderr = require('node:child_process').spawnSync(require('ffmpeg-static'), ['-i', output], { encoding: 'utf8' }).stderr;
    assert.match(stderr, /Duration: 00:00:01\.[23]/);
    await clickText('在文件夹中显示');
    await delay(50);
    assert.equal(revealed, output);
    const screenshots = path.resolve(__dirname, '../test-output/video-export');
    fs.mkdirSync(screenshots, { recursive: true });
    fs.writeFileSync(path.join(screenshots, 'export-complete.png'), (await win.webContents.capturePage()).toPNG());
    await clickText('关闭');
    // Button remains available in global assets view and dialog survives chapter switches.
    await clickText('资产');
    assert.ok(await js(`!!document.querySelector('${icon}')`));
    await js(`document.querySelector('${icon}').click()`);
    pickerCanceled = true;
    await clickText('选择位置并导出');
    await waitFor(`document.querySelector('[role=dialog]').textContent.includes('已取消导出')`);
    await clickText('关闭');
    await clickText('章节');
    await js(`document.querySelector('${icon}').click();document.querySelector('[data-chapter-id=two]').click()`);
    assert.ok(await js(`!!document.querySelector('[role=dialog]')`));
    pickerCanceled = false;
    fs.unlinkSync(path.join(project, 'two.mp4'));
    await clickText('选择位置并导出');
    await waitFor(`!!document.querySelector('[role=alert]')`);
    assert.ok(await js(`document.querySelector('[role=alert]').textContent.includes('素材')`));
    console.log(JSON.stringify({ success: true, checks: ['icon only', 'whole project selection', 'real MP4 export and decode', 'reveal result', 'assets view entry', 'save cancellation', 'dialog survives chapter switch', 'missing media feedback'], screenshots }));
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { win.destroy(); app.quit(); }
});
