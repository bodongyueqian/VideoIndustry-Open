// Fixed settings.json editor: no arbitrary file path input.
const fs = require('fs');
const path = require('path');
function settingsPath(root) {
  if (!root) throw new Error('请先打开项目');
  const file = path.join(root, 'settings.json');
  if (fs.lstatSync(file).isSymbolicLink()) throw new Error('配置文件不能是符号链接');
  return file;
}
function readSettings(root) { return fs.readFileSync(settingsPath(root), 'utf8'); }
function validateSettings(text) {
  const value = JSON.parse(text);
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('settings.json 必须是 JSON 对象');
  for (const key of ['version', 'project_name', 'style_prompt', 'era', 'location', 'aspect_ratio', 'language']) {
    if (key in value && typeof value[key] !== 'string') throw new Error(`${key} 必须是字符串`);
  }
  return value;
}
function saveSettings(root, text, expected) {
  if (typeof text !== 'string' || text.length > 1024 * 1024) throw new Error('配置内容过大或格式不正确');
  validateSettings(text);
  const file = settingsPath(root);
  if (readSettings(root) !== expected) return { success: false, conflict: true, error: '磁盘配置已变化，草稿未保存。请重载或复制草稿后处理冲突。' };
  const temporary = file + `.edit-${process.pid}.tmp`;
  try {
    fs.writeFileSync(temporary, text, { flag: 'wx' });
    if (readSettings(root) !== expected) return { success: false, conflict: true, error: '磁盘配置已变化，请处理冲突。' };
    fs.renameSync(temporary, file);
  } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  return { success: true, data: text };
}
module.exports = { readSettings, saveSettings, validateSettings };
