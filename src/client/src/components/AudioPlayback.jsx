// @doc docs/product/features/audio-tracks.md
import React, { useEffect, useRef, useState } from 'react';
import { toMediaUrl } from '../utils/mediaUrl';
export default function AudioPlayback({ tracks, playheadTime, isPlaying, projectPath, mediaRevision }) {
  return <>{tracks.map((track) => <AudioClip key={`${track.id}:${mediaRevision}`} track={track} time={playheadTime} playing={isPlaying} url={toMediaUrl(track.file_path || track.filePath, projectPath, mediaRevision)} />)}</>;
}
function AudioClip({ track, time, playing, url }) {
  const ref = useRef(null);
  const [ready, setReady] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    const audio = ref.current;
    if (!audio) return;
    audio.volume = Math.max(0, Math.min(1, track.volume));
    audio.loop = track.loop;
    const active = time >= track.timelineStart && time < track.timelineEnd;
    if (!active || !playing) audio.pause();
    if (!active || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    const raw = time - track.timelineStart + track.sourceStart;
    const position = track.loop ? raw % audio.duration : Math.min(raw, audio.duration);
    if (Math.abs(audio.currentTime - position) > (playing ? 0.2 : 0.01)) audio.currentTime = position;
    if (playing && position < audio.duration) audio.play().catch(() => setError('音频无法播放'));
  }, [time, playing, track, ready]);
  useEffect(() => { const audio = ref.current; return () => audio?.pause(); }, []);
  return <><audio ref={ref} src={url || undefined} preload="metadata" data-audio-id={track.id} onLoadedMetadata={() => setReady((n) => n + 1)} onError={() => setError('音频文件无法读取')} />{error && <span className="audio-playback-error" role="status">{track.title || track.description || '音频'}：{error}</span>}</>;
}
