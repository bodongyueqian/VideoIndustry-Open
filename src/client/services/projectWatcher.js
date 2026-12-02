// @arch docs/src/client/架构设计.md
// @test handlers/projectWatcher.test.js
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const IGNORED = new Set(['node_modules', 'dist', 'dist-main', 'coverage', 'agent-sessions', 'logs']);

function isProjectFile(filename) {
  if (!filename) return true;
  return !String(filename).split(/[\\/]/).some((part) => (
    part.startsWith('.') || IGNORED.has(part) || /(?:~|\.tmp|\.swp|\.part|\.log)$/i.test(part)
  ));
}

class ProjectWatcher extends EventEmitter {
  constructor({ debounceMs = 300 } = {}) {
    super();
    this.debounceMs = debounceMs;
    this.projectPath = null;
    this.watcher = null;
    this.timer = null;
    this.changedPaths = new Set();
    this.revision = 0;
    this.generation = 0;
  }

  start(projectPath) {
    const nextPath = projectPath ? path.resolve(projectPath) : null;
    if (nextPath === this.projectPath && this.watcher) return;
    this.stop();
    if (!nextPath) return;
    this.projectPath = nextPath;
    const generation = this.generation;
    try {
      this.watcher = fs.watch(nextPath, { recursive: true, persistent: false }, (_event, filename) => {
        if (generation !== this.generation || !isProjectFile(filename)) return;
        this.changedPaths.add(filename ? String(filename) : '');
        clearTimeout(this.timer);
        this.timer = setTimeout(() => {
          if (generation !== this.generation) return;
          this.timer = null;
          const paths = [...this.changedPaths];
          this.changedPaths.clear();
          this.emit('change', { projectPath: nextPath, paths, revision: ++this.revision });
        }, this.debounceMs);
        this.timer.unref?.();
      });
      this.watcher.on('error', (error) => {
        if (generation !== this.generation) return;
        this.stop();
        this.emit('warning', error);
      });
    } catch (error) {
      this.stop();
      this.emit('warning', error);
    }
  }

  stop() {
    this.generation += 1;
    clearTimeout(this.timer);
    this.timer = null;
    this.watcher?.close();
    this.watcher = null;
    this.projectPath = null;
    this.changedPaths.clear();
  }
}

const projectWatcher = new ProjectWatcher();
projectWatcher.on('warning', (error) => console.warn('项目文件监听失败:', error.message));
module.exports = { ProjectWatcher, projectWatcher, isProjectFile };
