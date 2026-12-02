import React, { useEffect, useRef, useState } from 'react';
import { Film, Mic, Music, Minus, Plus, RotateCcw } from 'lucide-react';
import { toMediaUrl } from '../utils/mediaUrl';
import './timeline-overrides.css';
import AudioTrackDialog from './AudioTrackDialog';
import { isAudio } from '../../services/chapterAudio';
const trackTypes = [{ kind: 'narration', label: '旁白', Icon: Mic }, { kind: 'audio', label: '音频', Icon: Music }];

// Picture positioning stays read-only; audio settings persist through the main process.
export default function Timeline({ timelineItems = [], projectPath, mediaRevision, activeShotId, playheadTime, onSelectShot, onSeek, chapterTitle = '', audioTracks = [], chapterId, onSaveAudio, onAudioEdit }) {
  const frame = useRef(null);
  const resizeStart = useRef(null);
  const [height, setHeight] = useState(280);
  const [audioDialog, setAudioDialog] = useState(null);
  const [notice, setNotice] = useState('');
  const openAudio = (kind, track) => { onAudioEdit?.(); setNotice(''); if (track?.legacy) { setNotice('此音频来自原有时间线或章节配乐，可通过项目文件调整。'); return; } setAudioDialog({ kind, track }); };
  const [width, setWidth] = useState(800);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const move = (event) => {
      const start = resizeStart.current;
      if (start) setHeight(clampHeight(start.height + start.y - event.clientY));
    };
    const stop = () => { resizeStart.current = null; };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', stop);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('blur', stop);
    };
  }, []);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    if (frame.current) observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  const total = timelineItems.at(-1)?.timelineEnd || 0;
  const pixels = Math.max(1, width - 144) / Math.max(total, 1) * zoom;
  const contentWidth = Math.max(width, total * pixels + 144);
  const rawStep = 76 / pixels;
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(rawStep, 0.1)));
  const step = [1, 2, 5, 10].map((n) => n * magnitude).find((n) => n >= rawStep) || magnitude * 10;
  const ticks = Array.from({ length: Math.floor(total / step) + 1 }, (_, index) => index * step);
  const seek = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(total, (event.clientX - rect.left - 112) / pixels)));
  };
  return <section className="timeline-shell" style={{ flexBasis: height }} aria-label="当前章节时间轴">
    <div className="timeline-resize-handle" role="separator" aria-label="调整时间轴高度" aria-orientation="horizontal" aria-valuemin={240} aria-valuemax={520} aria-valuenow={height} tabIndex={0}
      onKeyDown={(event) => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); setHeight(clampHeight(height + (event.key === 'ArrowUp' ? 20 : -20))); } }}
      onPointerDown={(event) => { if (event.button !== 0) return; event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); resizeStart.current = { y: event.clientY, height }; }} />
    <div className="timeline-toolbar"><div className="timeline-summary"><span className="timeline-context" title={chapterTitle}>章节{chapterTitle ? ` · ${chapterTitle}` : ''}</span><span className="text-gray-400 font-normal shrink-0">{total.toFixed(1)}s</span></div>
      <div className="timeline-zoom-controls">
        {onSaveAudio && <button disabled={!total || !chapterId} onClick={() => openAudio('narration')}><Plus size={13} />添加音频</button>}
        <button aria-label="缩小时间轴" onClick={() => setZoom((n) => Math.max(0.5, n / 1.5))}><Minus size={13} /></button>
        <button aria-label="适配时间轴" onClick={() => { setZoom(1); frame.current.scrollLeft = 0; }}><RotateCcw size={13} />适配时间轴</button>
        <button aria-label="放大时间轴" onClick={() => setZoom((n) => Math.min(16, n * 1.5))}><Plus size={13} /></button>
      </div>
    </div>
    {notice && <div className="timeline-audio-notice" role="status">{notice}<button aria-label="关闭提示" onClick={() => setNotice('')}>×</button></div>}
    <div ref={frame} className="timeline-scroll">
      {total ? <div className="timeline-content" style={{ width: contentWidth }} onPointerDown={(event) => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); seek(event); }} onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) seek(event); }} onPointerUp={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}>
        <div className="timeline-ruler">{ticks.map((time) => <span key={time} style={{ left: 112 + time * pixels }}>{clock(time)}</span>)}</div>
        <div className="timeline-track"><div className="timeline-track-label"><Film size={13} />画面</div>{timelineItems.map((item, index) => {
          if (isAudio(item)) return null;
          const thumbnail = item.first_frame || item.firstFrame || (/\.(png|jpe?g|webp|gif)$/i.test(item.file_path || '') ? item.file_path : '');
          return <button key={item.id || index} data-timeline-shot={item.id} aria-label={item.title} aria-pressed={item.id === activeShotId} className={`timeline-clip ${item.id === activeShotId ? 'selected' : ''}`} style={{ left: 112 + item.timelineStart * pixels, width: Math.max(2, item.timelineDuration * pixels - 3), backgroundImage: thumbnail ? `linear-gradient(90deg, #102c36aa, #102c3655), url("${toMediaUrl(thumbnail, projectPath, mediaRevision)}")` : undefined }} onPointerDown={(event) => event.stopPropagation()} onClick={() => { onSelectShot(item.id); onSeek(item.timelineStart); }}><span>S{String(index + 1).padStart(2, '0')} · {item.title}</span><small>{item.timelineDuration}s</small></button>;
        })}</div>
        {trackTypes.map(({ kind, label, Icon }) => {
          const items = audioTracks.filter((track) => track.kind === kind);
          const laneEnds = [];
          const placed = items.slice().sort((a, b) => a.timelineStart - b.timelineStart).map((track) => {
            let lane = laneEnds.findIndex((end) => end <= track.timelineStart);
            if (lane < 0) lane = laneEnds.length;
            laneEnds[lane] = track.timelineEnd;
            return { track, lane };
          });
          return <div key={kind} className={`timeline-audio-row ${kind}`} style={{ height: Math.max(1, laneEnds.length) * 36 + 8 }}>
            <div className="timeline-track-label"><Icon size={13} /><span>{label}</span>{onSaveAudio && <button disabled={!total} aria-label={`添加${label}`} onPointerDown={(event) => event.stopPropagation()} onClick={() => openAudio(kind)}><Plus size={12} /></button>}</div>
            {!items.length && <span className="timeline-audio-empty">暂无{label}</span>}
            {placed.map(({ track, lane }) => <button key={track.id} data-timeline-audio={track.id} className="timeline-audio-clip" style={{ left: 112 + track.timelineStart * pixels, width: Math.max(3, track.timelineDuration * pixels - 3), top: 4 + lane * 36 }}
              title={`${track.title || track.text || track.description || label} · ${track.timelineStart.toFixed(1)}s–${track.timelineEnd.toFixed(1)}s · 音量 ${Math.round(track.volume * 100)}%${track.loop ? ' · 循环' : ''}`}
              aria-label={`${label}：${track.title || track.text || track.description || '音频'}，打开设置`}
              onPointerDown={(event) => event.stopPropagation()} onClick={() => { onSeek(track.timelineStart); openAudio(kind, track); }}>
              <Icon size={13} /><span>{track.title || track.text || track.description || (track.file_path || '').split('/').pop() || label}</span><small>{track.volume === 0 ? '静音' : track.loop ? '循环' : `${track.timelineDuration.toFixed(1)}s`}</small>
            </button>)}
          </div>;
        })}
        <div className="timeline-playhead" style={{ left: 112 + Math.min(total, playheadTime) * pixels }} />
      </div> : <div className="timeline-empty">当前章节暂无时间线</div>}
    </div>
    {audioDialog && <AudioTrackDialog {...audioDialog} total={total} time={playheadTime} onClose={() => setAudioDialog(null)} onSave={onSaveAudio} />}
  </section>;
}
function clampHeight(value) { return Math.round(Math.max(240, Math.min(520, window.innerHeight * 0.65, value))); }
function clock(value) { const minutes = Math.floor(value / 60); const seconds = value % 60; return `${String(minutes).padStart(2, '0')}:${seconds.toFixed(seconds % 1 ? 1 : 0).padStart(2, '0')}`; }
