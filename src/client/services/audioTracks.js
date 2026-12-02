// @arch docs/src/client/架构设计.md
// @doc docs/product/features/audio-tracks.md
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { importMedia } = require('./mediaAssets');
const { clipDuration } = require('../dist-main/services/chapterAudio');
const AUDIO = /\.(mp3|wav|m4a|aac|flac|ogg|opus)$/i;
function chapterFile(root, chapterId) {
  if (!root) throw new Error('请先打开项目');
  const dir = path.join(root, 'chapters');
  for (const name of fs.readdirSync(dir).filter((name) => name.endsWith('.json'))) {
    const file = path.join(dir, name);
    const relative = path.relative(fs.realpathSync(root), fs.realpathSync(file));
    if (relative.startsWith('..') || path.isAbsolute(relative)) continue;
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if ((data.chapter_id || data.id || name.slice(0, -5)) === chapterId) return { file, data };
  }
  throw new Error('章节不存在，请重新选择章节');
}
function validTrack(track, total) {
  if (!['narration', 'audio', 'music', 'sound'].includes(track.type)) throw new Error('请选择声音类型');
  if (!Number.isFinite(track.start) || track.start < 0 || track.start >= total) throw new Error('开始时间应在章节范围内');
  if (!Number.isFinite(track.duration) || track.duration <= 0 || track.duration > total - track.start + 0.001) throw new Error('时长应在章节剩余范围内');
  if (!Number.isFinite(track.offset) || track.offset < 0) throw new Error('素材起点无效');
  if (!Number.isFinite(track.volume) || track.volume < 0 || track.volume > 1) throw new Error('音量应在 0 到 1 之间');
  if (typeof track.loop !== 'boolean') throw new Error('循环设置无效');
}
function mutateAudio(root, chapterId, request, source) {
  const { file, data } = chapterFile(root, chapterId);
  const total = (data.timeline || []).reduce((sum, item) => sum + clipDuration(item), 0);
  const tracks = data.audio_tracks || [];
  if (!Array.isArray(tracks)) throw new Error('章节音轨格式无效');
  let track;
  if (request.action === 'delete') {
    if (!tracks.some((item) => item.id === request.id)) throw new Error('音频已被修改或移除，请刷新后重试');
    data.audio_tracks = tracks.filter((item) => item.id !== request.id);
  } else {
    const fields = request.track || {};
    const editable = { type: fields.type, start: fields.start, duration: fields.duration, offset: fields.offset, volume: fields.volume, loop: fields.loop };
    validTrack(editable, total);
    if (request.action === 'add') {
      if (typeof source !== 'string' || !AUDIO.test(source)) throw new Error('请选择音频文件');
      const imported = importMedia(root, [source])[0];
      if (!imported.success) throw new Error(imported.error);
      track = { ...editable, id: randomUUID(), file_path: imported.path, title: path.basename(source) };
      data.audio_tracks = [...tracks, track];
    } else if (request.action === 'update') {
      const index = tracks.findIndex((item) => item.id === request.id);
      if (index < 0) throw new Error('音频已被修改或移除，请刷新后重试');
      track = { ...tracks[index], ...editable };
      data.audio_tracks = tracks.map((item, i) => i === index ? track : item);
    } else throw new Error('无效的音频操作');
  }
  const temporary = `${file}.${randomUUID()}.tmp`;
  try { fs.writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' }); fs.renameSync(temporary, file); }
  finally { fs.rmSync(temporary, { force: true }); }
  return track;
}
module.exports = { mutateAudio };
