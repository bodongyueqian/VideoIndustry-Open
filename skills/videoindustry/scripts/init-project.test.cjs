const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

test('initializes a portable empty project and refuses to overwrite user work', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vi-init-'));
  const root = path.join(temp, '龟兔赛跑 with spaces');
  const script = path.join(__dirname, 'init-project.cjs');
  const args = [script, '--project', root, '--title', '龟兔赛跑'];
  try {
    assert.equal(spawnSync(process.execPath, args).status, 0);
    const story = JSON.parse(fs.readFileSync(path.join(root, 'story.json')));
    assert.deepEqual(story.chapters, []);
    assert.equal(story.title, '龟兔赛跑');
    for (const folder of ['chapters', 'assets/characters', 'assets/locations', 'assets/props', 'scenes', 'outputs']) assert.ok(fs.statSync(path.join(root, folder)).isDirectory());
    const original = '用户已经写好的故事';
    fs.writeFileSync(path.join(root, 'story.md'), original);
    assert.notEqual(spawnSync(process.execPath, args).status, 0);
    assert.equal(fs.readFileSync(path.join(root, 'story.md'), 'utf8'), original);
    const link = path.join(temp, 'linked-project');
    fs.symlinkSync(root, link);
    assert.notEqual(spawnSync(process.execPath, [script, '--project', link, '--title', 'other']).status, 0);
    assert.equal(fs.readFileSync(path.join(root, 'story.md'), 'utf8'), original);
  } finally { fs.rmSync(temp, {recursive:true, force:true}); }
});
