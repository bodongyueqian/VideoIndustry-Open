// @doc docs/product/features/video-export.md
// @test handlers/videoExport.test.js
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { fileURLToPath } = require('node:url');
const { chapterAudio } = require('../dist-main/services/chapterAudio');
const bundledFfmpeg = require('ffmpeg-static');
const ffmpegPath = bundledFfmpeg.replace(/app\.asar([/\\])/, 'app.asar.unpacked$1');

function checkCanceled(signal) {
  if (signal?.aborted) throw new Error('导出已取消');
}

function run(args, signal, onTime) {
  checkCanceled(signal);
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, ['-hide_banner', '-nostdin', ...args], { windowsHide: true });
    let stderr = '';
    let pending = '';
    let killTimer;
    const abort = () => { child.kill('SIGTERM'); killTimer = setTimeout(() => child.kill('SIGKILL'), 2000); };
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    child.stderr.on('data', (data) => { stderr = (stderr + data).slice(-12000); });
    child.stdout.on('data', (data) => {
      pending += data;
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) {
        if (line.startsWith('out_time_us=')) onTime?.(Number(line.slice(12)) / 1000000);
      }
    });
    child.on('error', (error) => {
      signal?.removeEventListener('abort', abort);
      reject(new Error(`无法启动视频编码器：${error.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(killTimer);
      signal?.removeEventListener('abort', abort);
      if (signal?.aborted) reject(new Error('导出已取消'));
      else if (code !== 0) reject(new Error(`视频编码失败：${stderr.slice(-1800)}`));
      else resolve(stderr);
    });
  });
}

// Uses the bundled encoder itself; packaged apps do not require a system ffprobe.
async function inspectMedia(file, signal) {
  const metadata = await run(['-i', file, '-map', '0', '-c', 'copy', '-t', '0', '-f', 'null', '-'], signal);
  return { video: /Stream .*Video:/.test(metadata), audio: /Stream .*Audio:/.test(metadata) };
}

function localMedia(root, value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label}缺少素材，请先生成或导入素材`);
  let target = value;
  if (target.startsWith('file:')) target = fileURLToPath(target);
  else if (/^[a-z][a-z\d+.-]*:\/\//i.test(target)) throw new Error(`${label}需要项目内的本地素材`);
  try { target = fs.realpathSync(path.resolve(root, target)); }
  catch { throw new Error(`${label}素材不存在或无法读取，请检查素材路径`); }
  const relative = path.relative(fs.realpathSync(root), target);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error(`${label}素材路径超出项目目录`);
  if (!fs.statSync(target).isFile()) throw new Error(`${label}素材不是文件`);
  return target;
}

function makeExportPlan(project, root, { scope = 'chapter', chapterId, resolution = '1080p' } = {}) {
  if (!['chapter', 'project'].includes(scope)) throw new Error('请选择有效的导出范围');
  if (!['720p', '1080p'].includes(resolution)) throw new Error('请选择有效的分辨率');
  const loaded = project.chapters || [];
  const indexed = project.story?.chapters || [];
  const ordered = [...indexed, ...loaded.filter((c) => !indexed.some((i) => (i.chapter_id || i.id) === (c.chapter_id || c.id)))].map((c) =>
    ({ ...c, ...loaded.find((l) => (l.chapter_id || l.id) === (c.chapter_id || c.id)) }));
  const selected = scope === 'chapter' ? ordered.filter((c) => (c.chapter_id || c.id) === chapterId) : ordered;
  if (!selected.length) throw new Error('没有可导出的章节');
  const chapters = selected.map((chapter) => {
    const title = chapter.title || chapter.chapter_id || chapter.id;
    const clips = (chapter.timeline || []).map((item, index) => {
      const label = `${title} · 镜头 ${index + 1}`;
      let start = 0;
      let duration = item.duration ?? 5;
      if (Array.isArray(duration) && duration.length === 2) {
        start = duration[0];
        duration = duration[1] - duration[0];
      }
      if (!Number.isFinite(start) || start < 0 || !Number.isFinite(duration) || duration <= 0) throw new Error(`${label}时长无效`);
      const file = localMedia(root, item.file_path || item.filePath || item.video_path || item.first_frame || item.firstFrame, label);
      return { file, start, duration, label, volume: item.volume ?? 1, image: /\.(png|jpe?g|webp|gif)$/i.test(file) };
    });
    const duration = clips.reduce((sum, clip) => sum + clip.duration, 0);
    const music = chapterAudio(chapter, duration).filter((item) => item.origin !== 'timeline').map((item) => {
      if (!Number.isFinite(item.volume) || item.volume < 0 || item.volume > 1) throw new Error(`${title}音频音量应在 0 到 1 之间`);
      if (!Number.isFinite(item.timelineStart) || item.timelineStart < 0 || !Number.isFinite(item.timelineDuration) || item.timelineDuration <= 0 || !Number.isFinite(item.sourceStart) || item.sourceStart < 0) throw new Error(`${title}音频时间无效`);
      return { file: localMedia(root, item.file_path || item.filePath, `${title}音频`), volume: item.volume, start: item.timelineStart, duration: item.timelineDuration, offset: item.sourceStart, loop: item.loop };
    });
    return { title, clips, music, duration };
  }).filter((chapter) => chapter.clips.length);
  if (!chapters.length) throw new Error('时间线为空，无法导出视频');
  const ratio = project.settings?.aspect_ratio || '16:9';
  const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(ratio);
  if (!match || +match[1] <= 0 || +match[2] <= 0) throw new Error('项目画幅比例无效');
  const aspect = +match[1] / +match[2];
  const short = resolution === '720p' ? 720 : 1080;
  const width = Math.round((aspect >= 1 ? short * aspect : short) / 2) * 2;
  const height = Math.round((aspect >= 1 ? short : short / aspect) / 2) * 2;
  if (width < 2 || height < 2 || width > 7680 || height > 7680) throw new Error('项目画幅比例超出支持范围');
  return { chapters, width, height, fps: 30, duration: chapters.reduce((sum, c) => sum + c.duration, 0) };
}

async function renderExport(plan, outputPath, { signal, onProgress = () => {} } = {}) {
  checkCanceled(signal);
  // Work beside destination so publishing is an atomic rename, including external drives.
  const work = fs.mkdtempSync(path.join(path.dirname(outputPath), '.videoindustry-export-'));
  const sources = plan.chapters.flatMap((c) => [...c.clips, ...c.music]).map((c) => c.file);
  if (sources.some((file) => path.resolve(outputPath) === file || (fs.existsSync(outputPath) && fs.realpathSync(outputPath) === file))) {
    fs.rmSync(work, { recursive: true, force: true });
    throw new Error('导出位置不能覆盖项目源素材');
  }
  let lastPercent = 0;
  const report = (value) => { lastPercent = Math.max(lastPercent, value.percent); onProgress({ ...value, percent: lastPercent }); };
  const encode = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2'];
  let completed = 0;
  const progress = (seconds, label) => report({ percent: Math.min(95, Math.floor((completed + seconds) / plan.duration * 90)), label });
  const concat = async (files, name) => {
    const list = path.join(work, `${name}.txt`);
    fs.writeFileSync(list, files.map((file) => `file '${path.basename(file)}'`).join('\n'));
    const output = path.join(work, `${name}.mp4`);
    await run(['-y', '-f', 'concat', '-safe', '0', '-i', list, ...(name === 'final' ? [...encode, '-r', String(plan.fps), '-t', String(plan.duration)] : ['-c', 'copy']), '-movflags', '+faststart', output], signal);
    return output;
  };
  try {
    const chapterFiles = [];
    for (const [ci, chapter] of plan.chapters.entries()) {
      const parts = [];
      for (const [si, clip] of chapter.clips.entries()) {
        checkCanceled(signal);
        progress(0, `正在导出 ${clip.label}`);
        const metadata = await inspectMedia(clip.file, signal);
        if (!metadata.video && !metadata.audio) throw new Error(`${clip.label}不含可用的音视频`);
        const args = ['-y'];
        if (clip.image) args.push(...(/\.gif$/i.test(clip.file) ? ['-stream_loop', '-1'] : ['-loop', '1']));
        if (clip.start && !clip.image) args.push('-ss', String(clip.start));
        args.push('-i', clip.file);
        args.push('-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo`);
        if (!metadata.video) args.push('-f', 'lavfi', '-i', `color=c=black:s=${plan.width}x${plan.height}:r=${plan.fps}`);
        const part = path.join(work, `clip-${ci}-${si}.mp4`);
        args.push('-map', metadata.video ? '0:v:0' : '2:v:0', '-map', metadata.audio ? '0:a:0' : '1:a:0',
          '-vf', `scale=${plan.width}:${plan.height}:force_original_aspect_ratio=decrease,pad=${plan.width}:${plan.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${plan.fps},tpad=stop_mode=clone:stop_duration=${clip.duration}`,
          '-af', `volume=${clip.volume},apad,asetpts=PTS-STARTPTS`, '-t', String(clip.duration), ...encode, '-progress', 'pipe:1', part);
        await run(args, signal, (seconds) => progress(Math.min(seconds, clip.duration), `正在导出 ${clip.label}`));
        completed += clip.duration;
        parts.push(part);
      }
      let chapterFile = await concat(parts, `chapter-${ci}`);
      if (chapter.music.length) {
        report({ percent: Math.floor(completed / plan.duration * 90), label: `正在混合 ${chapter.title} 音频` });
        const args = ['-y', '-i', chapterFile];
        for (const [mi, music] of chapter.music.entries()) {
          const track = path.join(work, `music-${ci}-${mi}.wav`);
          // Materialize each finite music bed before mixing, avoiding infinite-input
          // demuxer queues when stream-copying video alongside amix.
          await run(['-y', ...(music.loop ? ['-stream_loop', '-1'] : []), '-i', music.file, '-vn', '-af', `apad,atrim=start=${music.offset}:duration=${music.duration},asetpts=PTS-STARTPTS,adelay=${Math.round(music.start * 1000)}:all=1,apad`, '-t', String(chapter.duration), '-ar', '48000', '-ac', '2', track], signal);
          args.push('-i', track);
        }
        const filters = chapter.music.map((music, i) => `[${i + 1}:a]volume=${music.volume}[m${i}]`);
        filters.push(`[0:a]${chapter.music.map((_, i) => `[m${i}]`).join('')}amix=inputs=${chapter.music.length + 1}:duration=first:normalize=0[a]`);
        const mixed = path.join(work, `mixed-${ci}.mp4`);
        await run([...args, '-filter_complex', filters.join(';'), '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-t', String(chapter.duration), mixed], signal);
        chapterFile = mixed;
      }
      chapterFiles.push(chapterFile);
    }
    onProgress({ percent: 98, label: '正在保存视频' });
    const final = await concat(chapterFiles, 'final');
    checkCanceled(signal);
    fs.renameSync(final, outputPath);
    onProgress({ percent: 100, label: '导出完成' });
    return { success: true, outputPath };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

module.exports = { makeExportPlan, renderExport, inspectMedia };
