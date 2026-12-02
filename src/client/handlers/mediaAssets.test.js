const fs = require('fs');
const os = require('os');
const path = require('path');
const { importMedia, discoverMedia } = require('../services/mediaAssets');
const { readSettings, saveSettings } = require('../services/settingsFile');
let root;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'vi-assets-')); });
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
test('copies explicit files, preserves source, handles collisions and discovers nested bare media', () => {
  const project = path.join(root, 'project'); fs.mkdirSync(project);
  const source = path.join(root, 'sample.png'); fs.writeFileSync(source, 'original');
  expect(importMedia(project, [source, source]).map((item) => item.path)).toEqual(['assets/sample.png', 'assets/sample-1.png']);
  fs.mkdirSync(path.join(project, 'assets/nested')); fs.writeFileSync(path.join(project, 'assets/nested/raw.mp4'), 'video');
  fs.symlinkSync(source, path.join(project, 'assets/link.png'));
  expect(discoverMedia(project).map((item) => item.path).sort()).toEqual(['assets/nested/raw.mp4', 'assets/sample-1.png', 'assets/sample.png']);
  expect(fs.readFileSync(source, 'utf8')).toBe('original');
  expect(importMedia(project, [root, path.join(root, 'missing.png')]).every((item) => !item.success)).toBe(true);
});
test('rejects symlink asset destination', () => {
  const project = path.join(root, 'project'); fs.mkdirSync(project);
  const outside = path.join(root, 'outside'); fs.mkdirSync(outside); fs.symlinkSync(outside, path.join(project, 'assets'));
  expect(() => importMedia(project, ['/tmp/image.png'])).toThrow('符号链接');
  expect(discoverMedia(project)).toEqual([]);
});
test('settings raw text preserves unknown fields and rejects invalid data or stale saves', () => {
  const file = path.join(root, 'settings.json'); const original = '{"aspect_ratio":"16:9","unknown":{"path":"assets/a.png"}}'; fs.writeFileSync(file, original);
  const next = '{"aspect_ratio":"9:16","unknown":{"path":"assets/a.png"}}';
  expect(saveSettings(root, next, readSettings(root)).success).toBe(true);
  expect(readSettings(root)).toBe(next);
  expect(saveSettings(root, original, original).conflict).toBe(true);
  expect(() => saveSettings(root, '{broken', next)).toThrow();
  expect(() => saveSettings(root, '{"aspect_ratio":12}', next)).toThrow('字符串');
  expect(readSettings(root)).toBe(next);
});
