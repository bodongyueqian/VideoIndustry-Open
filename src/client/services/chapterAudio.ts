// @doc docs/product/features/audio-tracks.md
// @test handlers/chapterAudio.test.js
export type AudioItem = { [key: string]: any };
export function clipDuration(item: AudioItem): number {
  const value = item.duration ?? 5;
  return Array.isArray(value) ? value[1] - value[0] : value;
}
export function audioKind(item: AudioItem): string {
  if (['narration', 'voice'].includes(item.type)) return 'narration';
  return 'audio';
}
export function isAudio(item: AudioItem): boolean {
  return ['narration', 'voice', 'music', 'audio', 'sound', 'sfx'].includes(item.type)
    || /\.(mp3|wav|m4a|aac|flac|ogg|opus)(?:[?#].*)?$/i.test(item.file_path || item.filePath || '');
}
export function chapterAudio(chapter: AudioItem, total: number): AudioItem[] {
  let cursor = 0;
  const legacy = (chapter.timeline || []).flatMap((item: AudioItem, index: number) => {
    const duration = clipDuration(item);
    const start = cursor;
    cursor += duration;
    return isAudio(item) ? [{ ...item, id: `legacy-${index}`, kind: audioKind(item), timelineStart: start, timelineDuration: duration,
      sourceStart: Array.isArray(item.duration) ? item.duration[0] : 0, legacy: true, origin: 'timeline', volume: item.volume ?? 1, loop: false }] : [];
  });
  const overlay = (chapter.audio_tracks || []).map((item: AudioItem, index: number) => ({ ...item, id: item.id || `audio-${index}`, kind: audioKind(item),
    timelineStart: item.start ?? 0, timelineDuration: Math.max(0, Math.min(clipDuration(item), total - (item.start ?? 0))),
    legacy: false, origin: 'overlay', sourceStart: item.offset ?? 0, volume: item.volume ?? 1, loop: item.loop === true }));
  const music = (chapter.background_music || []).map((item: AudioItem, index: number) => ({ ...item, id: `bgm-${index}`, kind: 'audio',
    timelineStart: 0, timelineDuration: total, sourceStart: 0, volume: item.volume ?? 0.6, loop: true, legacy: true }));
  return [...legacy, ...overlay, ...music].map((item) => ({ ...item, timelineEnd: item.timelineStart + item.timelineDuration }))
    .filter((item) => item.timelineDuration > 0);
}
