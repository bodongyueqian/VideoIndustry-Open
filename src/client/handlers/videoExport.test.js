// @covers services/videoExport.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const ffmpeg = require('ffmpeg-static');
const { makeExportPlan, renderExport, inspectMedia } = require('../services/videoExport');
let root;
const media = (name, args) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...args, path.join(root, name)]);
const chapter = (id, timeline, extra = {}) => ({ id, title: id, timeline, ...extra });
const shot = (file_path, duration = 0.4) => ({ file_path, duration });
const plan = (chapters, options = {}) => makeExportPlan({ chapters }, root, { scope: 'project', resolution: '720p', ...options });
beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'video-export-'));
  media('red.mp4', ['-f', 'lavfi', '-i', 'color=c=red:s=160x90:d=1', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac']);
  media('blue.mp4', ['-f', 'lavfi', '-i', 'color=c=blue:s=90x160:d=0.3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p']);
  media('green.png', ['-f', 'lavfi', '-i', 'color=c=green:s=160x90', '-frames:v', '1']);
  media('music.wav', ['-f', 'lavfi', '-i', 'sine=frequency=200:duration=0.3']);
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
test('chapter selection, indexed project order and trim ranges', () => {
  const chapters = [chapter('two', [shot('blue.mp4')]), chapter('one', [shot('red.mp4', [0.2, 0.8])])];
  const project = { settings: { aspect_ratio: '9:16' }, chapters, story: { chapters: [{ id: 'one' }, { id: 'two' }] } };
  const result = makeExportPlan(project, root, { scope: 'project', resolution: '720p' });
  expect(result.chapters.map((c) => c.title)).toEqual(['one', 'two']);
  expect(result.chapters[0].clips[0].start).toBe(0.2);
  expect(result.chapters[0].clips[0].duration).toBeCloseTo(0.6);
  expect([result.width, result.height]).toEqual([720, 1280]);
  expect(makeExportPlan(project, root, { chapterId: 'two' }).chapters).toHaveLength(1);
});
test('rejects missing media, empty timelines, invalid durations and escaped paths', () => {
  expect(() => plan([chapter('one', [])])).toThrow('时间线为空');
  expect(() => plan([chapter('one', [shot('missing.mp4')])])).toThrow();
  expect(() => plan([chapter('one', [shot('red.mp4', -1)])])).toThrow('时长无效');
  const outside = path.join(os.tmpdir(), `outside-${Date.now()}.mp4`);
  fs.writeFileSync(outside, 'outside');
  fs.symlinkSync(outside, path.join(root, 'escape.mp4'));
  try { expect(() => plan([chapter('one', [shot('escape.mp4')])])).toThrow('超出项目目录'); }
  finally { fs.unlinkSync(outside); }
});
test('renders images, trimmed audio video, short silent video and narration with music into playable MP4', async () => {
  const result = plan([
    chapter('one', [shot('red.mp4', [0.2, 0.6]), shot('blue.mp4', 0.6)], { background_music: [{ file_path: 'music.wav', volume: 0.3 }] }),
    chapter('two', [shot('green.png'), { type: 'narration', ...shot('music.wav') }]),
  ]);
  const output = path.join(root, 'result.mp4');
  const progress = [];
  await renderExport(result, output, { onProgress: (p) => progress.push(p.percent) });
  expect(await inspectMedia(output)).toEqual({ video: true, audio: true });
  execFileSync(ffmpeg, ['-v', 'error', '-xerror', '-i', output, '-f', 'null', '-']);
  expect(progress.at(-1)).toBe(100);
  const pixel = execFileSync(ffmpeg, ['-v', 'error', '-ss', '1.2', '-i', output, '-frames:v', '1', '-vf', 'scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
  expect(pixel[1]).toBeGreaterThan(pixel[0] + 30);
  expect(pixel[1]).toBeGreaterThan(pixel[2] + 30);
  const stderr = spawnSync(ffmpeg, ['-i', output], { encoding: 'utf8' }).stderr;
  expect(stderr).toMatch(/Duration: 00:00:01\.[89]/);
  expect(stderr).toMatch(/1280x720/);
  expect(fs.readdirSync(root).filter((name) => name.startsWith('.videoindustry-export-'))).toEqual([]);
}, 60000);
test('cancel cleans partial files and preserves destination; source overwrite is rejected', async () => {
  const result = plan([chapter('one', [shot('red.mp4', 20)])]);
  const output = path.join(root, 'keep.mp4');
  fs.writeFileSync(output, 'existing export');
  const controller = new AbortController();
  await expect(renderExport(result, output, { signal: controller.signal, onProgress: (p) => { if (p.percent > 0) controller.abort(); } })).rejects.toThrow('取消');
  expect(fs.readFileSync(output, 'utf8')).toBe('existing export');
  await expect(renderExport(result, path.join(root, 'red.mp4'))).rejects.toThrow('源素材');
  expect(fs.readdirSync(root).filter((name) => name.startsWith('.videoindustry-export-'))).toEqual([]);
});
test('corrupt media fails without publishing a partial video', async () => {
  fs.writeFileSync(path.join(root, 'bad.mp4'), 'bad');
  const output = path.join(root, 'bad-output.mp4');
  await expect(renderExport(plan([chapter('one', [shot('bad.mp4')])]), output)).rejects.toThrow('编码失败');
  expect(fs.existsSync(output)).toBe(false);
});

test('overlay audio starts at chapter time, trims source, ends on time and supports looping', async () => {
  const result = plan([chapter('overlay', [shot('green.png', 2)], { audio_tracks: [
    { id: 'legacy-custom', type: 'narration', file_path: 'music.wav', start: 0.5, duration: 0.8, offset: 0.1, volume: 0.5, loop: true },
    { id: 'effect', type: 'sound', file_path: 'music.wav', start: 1.5, duration: 0.4, offset: 0, volume: 0, loop: false },
  ] })]);
  expect(result.chapters[0].music).toHaveLength(2);
  const output = path.join(root, 'overlay.mp4');
  await renderExport(result, output);
  const pcm = execFileSync(ffmpeg, ['-v', 'error', '-i', output, '-vn', '-ar', '48000', '-ac', '1', '-f', 'f32le', '-']);
  const rms = (from, to) => {
    let energy = 0, count = 0;
    for (let i = Math.floor(from * 48000); i < Math.floor(to * 48000); i++) { energy += pcm.readFloatLE(i * 4) ** 2; count++; }
    return Math.sqrt(energy / count);
  };
  expect(rms(0.1, 0.4)).toBeLessThan(0.001);
  expect(rms(0.6, 0.8)).toBeGreaterThan(0.015);
  expect(rms(1, 1.2)).toBeGreaterThan(0.015);
  expect(rms(1.5, 1.8)).toBeLessThan(0.001);
}, 60000);
