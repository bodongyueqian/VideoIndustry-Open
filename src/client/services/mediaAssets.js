// @doc docs/product/features/chapter-workspace.md
const fs = require('fs');
const path = require('path');
const MEDIA = /\.(mp4|mov|m4v|webm|png|jpe?g|webp|gif|mp3|wav|m4a|aac|flac|ogg|opus)$/i;
function discoverMedia(projectRoot) {
  const assets = [];
  const visit = (dir) => {
    if (!fs.existsSync(dir) || fs.lstatSync(dir).isSymbolicLink()) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile() && MEDIA.test(entry.name)) {
        const relative = path.relative(projectRoot, full).split(path.sep).join('/');
        assets.push({ id: `media:${relative}`, name: entry.name, title: entry.name, path: relative, file_path: relative, status: 'ready' });
      }
    }
  };
  visit(path.join(projectRoot, 'assets'));
  return assets;
}
function importMedia(projectRoot, sources) {
  if (!projectRoot) throw new Error('请先打开项目');
  if (!Array.isArray(sources) || !sources.length || sources.length > 100) throw new Error('请拖入 1–100 个本地媒体文件');
  const destination = path.join(projectRoot, 'assets');
  fs.mkdirSync(destination, { recursive: true });
  if (fs.realpathSync(destination) !== path.join(fs.realpathSync(projectRoot), 'assets')) throw new Error('assets 不能是符号链接');
  return sources.map((source) => {
    try {
      if (typeof source !== 'string' || !path.isAbsolute(source) || !MEDIA.test(source)) throw new Error('不支持的媒体文件');
      const stat = fs.lstatSync(source);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('只支持普通媒体文件');
      const name = path.basename(source);
      const ext = path.extname(name);
      let attempt = 0;
      while (true) {
        const targetName = attempt ? `${path.basename(name, ext)}-${attempt}${ext}` : name;
        try {
          fs.copyFileSync(source, path.join(destination, targetName), fs.constants.COPYFILE_EXCL);
          return { success: true, path: `assets/${targetName}` };
        } catch (error) {
          if (error.code !== 'EEXIST') throw error;
          attempt += 1;
        }
      }
    } catch (error) { return { success: false, name: path.basename(String(source)), error: error.message }; }
  });
}
module.exports = { discoverMedia, importMedia };
