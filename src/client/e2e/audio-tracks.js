#!/usr/bin/env node
// @covers Timeline, AudioPlayback, project:mutateAudio, production media protocol
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { app, BrowserWindow, dialog } = require('electron');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-tracks-ui-'));
const project = path.join(root, 'project');
fs.mkdirSync(path.join(project, 'chapters'), { recursive: true });
app.setPath('userData', path.join(root, 'user'));
const write = (name, data) => fs.writeFileSync(path.join(project, name), JSON.stringify(data));
write('settings.json', { project_name: '声音轨道验收' });
write('story.json', { chapters: [{ id: 'one', title: '第一章' }, { id: 'two', title: '第二章' }] });
const ffmpeg = require('ffmpeg-static');
execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x183a52:s=960x540', '-frames:v', '1', path.join(project, 'still.png')]);
execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x183a52:s=160x90:d=0.4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(project, 'short.mp4')]);
const source = path.join(root, '旁白.wav');
execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=5', source]);
fs.copyFileSync(source, path.join(project, 'music.wav'));
write('chapters/one.json', { id: 'one', title: '第一章', custom: '保留', timeline: [
  { id: 'shot1', title: '短视频保持末帧', type: 'shot', file_path: 'short.mp4', first_frame: 'still.png', duration: 2 },
  { id: 'shot2', title: '图片与声音', type: 'shot', file_path: 'still.png', duration: 4 },
], background_music: [{ file_path: 'music.wav', description: '原有背景音乐', volume: 0.2 }] });
write('chapters/two.json', { id: 'two', title: '第二章', timeline: [{ id: 'shot3', title: '第二章画面', file_path: 'still.png', duration: 2 }] });
let cancel = false;
dialog.showOpenDialog = async () => cancel ? { canceled: true, filePaths: [] } : { canceled: false, filePaths: [source] };
process.env.NODE_ENV = 'production';
process.env.VIDEOINDUSTRY_E2E_PROJECT = project;
require('../main');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0]; win.setSize(1440, 960);
  const js = (code) => win.webContents.executeJavaScript(code);
  const waitFor = async (code) => { for (let i = 0; i < 160; i++) { if (await js(code)) return; await delay(50); } throw new Error(`等待超时：${code}`); };
  const click = (selector) => js(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const set = (selector, value) => js(`(() => { const n = document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(n, ${JSON.stringify(value)}); n.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const submit = () => js(`document.querySelector('.audio-track-dialog form').requestSubmit()`);
  const readChapter = () => JSON.parse(fs.readFileSync(path.join(project, 'chapters/one.json')));
  try {
    await waitFor(`document.querySelectorAll('.timeline-audio-row').length === 2`);
    assert.ok(win.webContents.getURL().startsWith('file:'));
    assert.equal(await js(`document.querySelectorAll('[data-timeline-audio]').length`), 1);
    await click('[aria-label="添加旁白"]');
    await waitFor(`!!document.querySelector('dialog[open]')`);
    await set('.audio-track-dialog input[type=number]', '1');
    // First number belongs to start; duration is the second number across labels.
    await js(`(() => { const n=document.querySelectorAll('.audio-track-dialog input[type=number]')[1]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(n,'3');n.dispatchEvent(new Event('input',{bubbles:true})); })()`);
    await submit();
    await waitFor(`!document.querySelector('dialog[open]') && document.querySelectorAll('[data-timeline-audio]').length === 2`);
    const added = readChapter().audio_tracks[0];
    assert.equal(added.start, 1); assert.equal(added.duration, 3);
    assert.ok(fs.existsSync(path.join(project, added.file_path)));
    await click('[aria-label="播放"]');
    await waitFor(`document.querySelector('audio[data-audio-id="${added.id}"]')?.currentTime > .2 && !document.querySelector('audio[data-audio-id="${added.id}"]').paused`);
    await waitFor(`document.querySelector('.video-preview-clock').textContent.startsWith('00:02')`);
    assert.ok(await js(`!document.querySelector('audio[data-audio-id="${added.id}"]').paused`), '短视频结束后旁白停止');
    await click('[aria-label="暂停"]');
    await waitFor(`[...document.querySelectorAll('audio')].every(a=>a.paused)`);
    await click(`[data-timeline-audio="${added.id}"]`);
    await waitFor(`!!document.querySelector('dialog[open]')`);
    await set('.audio-track-dialog input[type=range]', '0.35');
    await submit();
    await waitFor(`!document.querySelector('dialog[open]')`);
    assert.equal(readChapter().audio_tracks[0].volume, 0.35);
    assert.equal(readChapter().custom, '保留');
    const outputDir = path.resolve(__dirname, '../test-output/audio-tracks'); fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(path.join(outputDir, 'timeline.png'), (await win.webContents.capturePage()).toPNG());
    await click('[aria-label="添加音频"]');
    await waitFor(`!!document.querySelector('dialog[open]')`);
    fs.writeFileSync(path.join(outputDir, 'settings.png'), (await win.webContents.capturePage()).toPNG());
    cancel = true; await submit(); await delay(200);
    assert.ok(await js(`!!document.querySelector('dialog[open]')`));
    assert.equal(readChapter().audio_tracks.length, 1);
    await click('[aria-label="关闭音频设置"]');
    cancel = false;
    await click('[aria-label="添加音频"]');
    await waitFor(`!!document.querySelector('dialog[open]')`);
    await submit();
    await waitFor(`!document.querySelector('dialog[open]') && document.querySelectorAll('[data-timeline-audio]').length === 3`);
    assert.equal(readChapter().audio_tracks.length, 2);
    assert.equal(readChapter().audio_tracks[1].type, 'audio');
    assert.ok(await js(`(() => {const clips=[...document.querySelectorAll('.timeline-audio-row.audio .timeline-audio-clip')];return clips.length===2 && clips[0].offsetTop!==clips[1].offsetTop;})()`), '多个音频未分行显示');
    fs.writeFileSync(path.join(outputDir, 'timeline.png'), (await win.webContents.capturePage()).toPNG());
    await click('[aria-label="添加音频"]');
    await waitFor(`!!document.querySelector('dialog[open]')`);
    assert.ok(await js(`(() => { const r=document.querySelector('dialog').getBoundingClientRect(); return Math.abs(r.left+r.width/2-innerWidth/2)<2 && Math.abs(r.top+r.height/2-innerHeight/2)<2; })()`), '音频设置未居中');
    fs.writeFileSync(path.join(outputDir, 'settings.png'), (await win.webContents.capturePage()).toPNG());
    await click('[aria-label="关闭音频设置"]');
    await click('[data-chapter-id="two"]');
    await waitFor(`document.querySelectorAll('[data-timeline-audio]').length === 0 && [...document.querySelectorAll('audio')].every(a=>a.paused)`);
    await click('[data-chapter-id="one"]');
    await waitFor(`document.querySelectorAll('[data-timeline-audio]').length === 3`);
    await click(`[data-timeline-audio="${added.id}"]`);
    await waitFor(`!!document.querySelector('dialog[open]')`);
    await click('.audio-remove');
    await waitFor(`!document.querySelector('dialog[open]') && document.querySelectorAll('[data-timeline-audio]').length === 2`);
    assert.equal(readChapter().audio_tracks.length, 1);
    assert.ok(fs.existsSync(path.join(project, added.file_path)));
    console.log(JSON.stringify({ success: true, checks: ['narration and multiple audio tracks', 'native picker import', 'persisted timing', 'short video with continuous audio', 'pause', 'volume save', 'picker cancellation', 'chapter isolation', 'remove reference preserves media'], screenshots: outputDir }));
  } catch (error) { console.error(error); process.exitCode = 1; }
  finally { win.destroy(); app.exit(process.exitCode || 0); }
});
