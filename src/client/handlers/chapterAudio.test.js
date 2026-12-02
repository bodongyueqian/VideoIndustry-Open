// @covers services/chapterAudio.ts, services/audioTracks.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chapterAudio } = require('../dist-main/services/chapterAudio');
const { mutateAudio } = require('../services/audioTracks');
test('legacy narration retains sequential timing, overlays do not extend chapter, music loops', () => {
  const tracks = chapterAudio({ timeline: [{ duration: 3 }, { type: 'narration', duration: [1, 3] }],
    audio_tracks: [{ id: 'voice', type: 'narration', start: 1, duration: 8, offset: 2 }, { type: 'sound', start: 8, duration: 2 }],
    background_music: [{ file_path: 'music.mp3' }] }, 5);
  expect(tracks).toHaveLength(3);
  expect(tracks[0]).toMatchObject({ timelineStart: 3, timelineEnd: 5, sourceStart: 1, legacy: true });
  expect(tracks[1]).toMatchObject({ timelineStart: 1, timelineEnd: 5, sourceStart: 2 });
  expect(tracks[1].kind).toBe('narration');
  expect(tracks[2].kind).toBe('audio');
  expect(tracks[2]).toMatchObject({ timelineStart: 0, timelineEnd: 5, volume: 0.6, loop: true });
});
test('audio edits copy without overwriting, preserve unrelated fields and chapter isolation, reject invalid data', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'audio-tracks-'));
  try {
    fs.mkdirSync(path.join(root, 'chapters'));
    const file = path.join(root, 'chapters/first.json');
    const original = { chapter_id: 'one', custom: { keep: true }, timeline: [{ duration: 5 }], background_music: [{ file_path: 'old.wav' }] };
    fs.writeFileSync(file, JSON.stringify(original));
    fs.writeFileSync(path.join(root, 'chapters/two.json'), '{"timeline":[]}');
    const source = path.join(root, 'voice.wav'); fs.writeFileSync(source, 'audio');
    const track = { type: 'audio', start: 1, duration: 3, offset: 0, volume: 0.8, loop: false };
    const added = mutateAudio(root, 'one', { action: 'add', track }, source);
    const second = mutateAudio(root, 'one', { action: 'add', track }, source);
    expect(second.file_path).not.toBe(added.file_path);
    expect(fs.readFileSync(path.join(root, added.file_path), 'utf8')).toBe('audio');
    mutateAudio(root, 'one', { action: 'update', id: added.id, track: { ...track, start: 2, volume: 0 } });
    let current = JSON.parse(fs.readFileSync(file));
    expect(current).toMatchObject(original);
    expect(current.audio_tracks[0]).toMatchObject({ id: added.id, start: 2, volume: 0 });
    const before = fs.readFileSync(file, 'utf8');
    expect(() => mutateAudio(root, 'one', { action: 'update', id: added.id, track: { ...track, start: 4 } })).toThrow('时长');
    expect(() => mutateAudio(root, '../two', { action: 'delete', id: added.id })).toThrow('章节不存在');
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
    expect(fs.readFileSync(path.join(root, 'chapters/two.json'), 'utf8')).toBe('{"timeline":[]}');
    mutateAudio(root, 'one', { action: 'delete', id: added.id });
    expect(JSON.parse(fs.readFileSync(file)).audio_tracks).toHaveLength(1);
    expect(fs.existsSync(path.join(root, added.file_path))).toBe(true);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
