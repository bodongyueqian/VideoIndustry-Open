// @covers services/projectWatcher.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ProjectWatcher, isProjectFile } = require('../services/projectWatcher');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(predicate) {
  const deadline = Date.now() + 4000;
  while (!predicate() && Date.now() < deadline) await sleep(20);
  expect(predicate()).toBeTruthy();
}

describe('current project filesystem watcher (real temporary files)', () => {
  let root;
  let watcher;
  let events;
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'vi-watch-'));
    watcher = new ProjectWatcher({ debounceMs: 80 });
    events = [];
    watcher.on('change', (event) => events.push(event));
  });
  afterEach(() => {
    watcher.stop();
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('debounces writes, observes new subdirectories, atomic replacement and same-path media overwrite', async () => {
    watcher.start(root);
    fs.mkdirSync(path.join(root, 'chapters'));
    fs.writeFileSync(path.join(root, 'chapters', 'one.json'), '{}');
    fs.writeFileSync(path.join(root, 'story.md'), 'one');
    fs.writeFileSync(path.join(root, 'story.md'), 'two');
    await until(() => events.length === 1);
    expect(events[0].projectPath).toBe(root);
    await sleep(150);
    expect(events).toHaveLength(1);
    fs.writeFileSync(path.join(root, '.replacement.tmp'), '{"title":"new"}');
    fs.renameSync(path.join(root, '.replacement.tmp'), path.join(root, 'chapters', 'one.json'));
    await until(() => events.length === 2);
    expect(events[1].paths.some((item) => item.endsWith('one.json'))).toBe(true);
    fs.writeFileSync(path.join(root, 'shot.png'), 'first');
    await until(() => events.length === 3);
    fs.writeFileSync(path.join(root, 'shot.png'), 'replacement');
    await until(() => events.length === 4);
    expect(events[3].revision).toBeGreaterThan(events[2].revision);
  });

  test('ignores sessions, logs, hidden directories, dependencies and temporary files', async () => {
    for (const dir of ['.videoindustry/agent-sessions', '.git', 'node_modules', 'logs']) {
      fs.mkdirSync(path.join(root, dir), { recursive: true });
    }
    watcher.start(root);
    for (const name of ['.videoindustry/agent-sessions/a.jsonl', '.git/index', 'node_modules/a.json', 'logs/agent.json', 'story.md.tmp', 'agent.log']) {
      fs.writeFileSync(path.join(root, name), 'ignored');
    }
    await sleep(350);
    expect(events).toHaveLength(0);
    expect(isProjectFile('scenes/new/shot.json')).toBe(true);
    expect(isProjectFile('a\\.cache\\file')).toBe(false);
  });

  test('switches projects, cancels pending notifications and releases all handles on stop', async () => {
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'vi-watch-other-'));
    try {
      watcher.start(root);
      fs.writeFileSync(path.join(root, 'story.md'), 'old pending');
      await sleep(25);
      watcher.start(other);
      fs.writeFileSync(path.join(root, 'story.md'), 'old ignored');
      fs.writeFileSync(path.join(other, 'story.md'), 'new');
      await until(() => events.length === 1);
      expect(events[0].projectPath).toBe(other);
      watcher.start(other); // idempotent, keeps one listener
      fs.writeFileSync(path.join(other, 'story.md'), 'pending at shutdown');
      await sleep(25);
      watcher.stop();
      fs.writeFileSync(path.join(other, 'story.md'), 'after shutdown');
      await sleep(250);
      expect(events).toHaveLength(1);
      expect(watcher.watcher).toBeNull();
      expect(watcher.timer).toBeNull();
    } finally {
      fs.rmSync(other, { recursive: true, force: true });
    }
  });
});
