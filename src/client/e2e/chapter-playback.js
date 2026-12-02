#!/usr/bin/env node
// @covers src/components/VideoPreview.jsx, src/pages/Project.jsx
// Production Electron regression with temporary generated media only.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const { app, BrowserWindow } = require('electron');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chapter-playback-'));
const project = path.join(root, 'project');
app.setPath('userData', path.join(root, 'user-data'));
const write = (name, data) => {
  const file = path.join(project, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
};
write('settings.json', { project_name: '章节播放回归验证' });
write('story.json', { chapters: [{ id: 'chapter_001', title: '第一章' }, { id: 'chapter_002', title: '第二章' }] });
for (const [id, color] of [['one', 'blue'], ['two', 'purple']]) {
  execFileSync(require('ffmpeg-static'), ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=160x90:d=1`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(project, `${id}.mp4`)]);
}
const shot = (id) => ({ id, type: 'shot', title: id, file_path: `${id}.mp4`, duration: 1 });
write('chapters/chapter_001.json', { id: 'chapter_001', title: '第一章', timeline: [shot('one'), shot('two')] });
write('chapters/chapter_002.json', { id: 'chapter_002', title: '第二章', timeline: [shot('one')] });
process.env.NODE_ENV = 'production';
process.env.VIDEOINDUSTRY_E2E_PROJECT = project;
require('../main');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  const js = (code) => win.webContents.executeJavaScript(code);
  const waitFor = async (code) => {
    for (let i = 0; i < 160; i++) {
      if (await js(code)) return;
      await delay(50);
    }
    throw new Error(`等待状态超时：${code}`);
  };
  const video = `([...document.querySelectorAll('video')].find(v=>v.classList.contains('opacity-100')))`;
  const play = () => js(`document.querySelector('[aria-label=播放]').click()`);
  const stopped = `!!document.querySelector('[aria-label=播放]') && [...document.querySelectorAll('video')].every(v=>v.paused)`;
  try {
    await delay(1000);
    await waitFor(`document.querySelectorAll('[data-shot-id]').length===2 && ${video}?.readyState>=2`);
    await play();
    await waitFor(`${video}?.src.includes('two.mp4') && ${video}?.currentTime>.1`);
    await waitFor(stopped);
    assert.match(await js(`document.querySelector('.video-preview-clock').textContent`), /00:02\s*\/\s*00:02/);
    await delay(1500);
    assert.ok(await js(stopped), '章节结束后最后一段又开始播放');
    assert.equal(await js(`document.querySelector('[data-chapter-id=chapter_001]').getAttribute('aria-current')`), 'page');
    await play();
    await waitFor(`${video}?.src.includes('one.mp4') && ${video}?.currentTime>.05 && ${video}?.currentTime<.8`);
    await waitFor(`${video}?.src.includes('two.mp4') && ${video}?.currentTime>.1`);
    // Both native events may arrive before React commits the stopped state.
    await js(`(()=>{const v=${video};v.currentTime=v.duration;v.dispatchEvent(new Event('timeupdate'));v.dispatchEvent(new Event('ended'));})()`);
    await waitFor(stopped);
    await delay(1300);
    assert.ok(await js(stopped), '重复结束事件重新开启播放');
    await play();
    await waitFor(`!!document.querySelector('[aria-label=暂停]')`);
    await js(`document.querySelector('[data-chapter-id=chapter_002]').click()`);
    await waitFor(`document.querySelectorAll('[data-shot-id]').length===1 && ${stopped}`);
    await play();
    await waitFor(`!!document.querySelector('[aria-label=暂停]')`);
    await waitFor(stopped);
    await delay(1200);
    assert.ok(await js(stopped), '单镜头章节结束后循环播放');
    console.log(JSON.stringify({ success: true, checks: ['continuous shots', 'stop at chapter end', 'no last-shot loop', 'restart from chapter start', 'duplicate completion events', 'chapter switch stops playback', 'single-shot chapter ends'] }));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    win.destroy();
    app.exit(process.exitCode || 0);
  }
});
