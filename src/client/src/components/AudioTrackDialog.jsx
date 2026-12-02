// @doc docs/product/features/audio-tracks.md
import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
export default function AudioTrackDialog({ track, kind, total, time, onClose, onSave }) {
  const dialog = useRef(null);
  const start = Math.min(time || 0, Math.max(0, total - 0.1));
  const [values, setValues] = useState(track ? { type: track.kind, start: track.timelineStart, duration: track.timelineDuration, offset: track.sourceStart, volume: track.volume, loop: track.loop }
    : { type: kind, start, duration: Math.max(0.1, total - start), offset: 0, volume: 1, loop: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current.showModal(); }, []);
  const save = async (action) => {
    setBusy(true); setError('');
    try {
      const result = await onSave({ action, id: track?.id, track: values });
      if (result.success) onClose();
      else if (!result.canceled) setError(result.error || '音频保存失败');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const field = (name, value) => setValues((old) => ({ ...old, [name]: value }));
  return <dialog ref={dialog} className="audio-track-dialog" onCancel={(event) => { if (busy) event.preventDefault(); else onClose(); }} aria-label={track ? '音频设置' : '添加音频'}>
    <form onSubmit={(event) => { event.preventDefault(); save(track ? 'update' : 'add'); }}>
      <header><strong>{track ? '音频设置' : '添加音频'}</strong><button type="button" aria-label="关闭音频设置" disabled={busy} onClick={onClose}><X size={18} /></button></header>
      {track && <p className="audio-dialog-title">{track.title || track.file_path}</p>}
      <label>声音类型<select value={values.type} disabled={busy} onChange={(event) => field('type', event.target.value)}><option value="narration">旁白</option><option value="audio">音频</option></select></label>
      {[['start', '开始时间（秒）', 0, Math.max(0, total - 0.01)], ['duration', '播放时长（秒）', 0.01, Math.max(0.01, total - values.start)], ['offset', '素材起点（秒）', 0, undefined]].map(([key, label, min, max]) => <label key={key}>{label}<input required type="number" step="any" min={min} max={max} disabled={busy} value={values[key]} onChange={(event) => field(key, event.target.value === '' ? '' : Number(event.target.value))} /></label>)}
      <label>音量 · {Math.round(values.volume * 100)}%<input type="range" min="0" max="1" step="0.01" disabled={busy} value={values.volume} onChange={(event) => field('volume', Number(event.target.value))} /></label>
      <label className="audio-loop"><input type="checkbox" checked={values.loop} disabled={busy} onChange={(event) => field('loop', event.target.checked)} />循环填满播放时长</label>
      <p className="audio-dialog-hint">短音频播完后留静音；开启循环可重复播放。添加的文件会复制到项目中。</p>
      {error && <p role="alert" className="audio-dialog-error">{error}</p>}
      <footer>{track && <button type="button" className="audio-remove" disabled={busy} onClick={() => save('delete')}>移出时间轴</button>}<button type="button" disabled={busy} onClick={onClose}>取消</button><button className="audio-save" disabled={busy}>{busy ? '正在保存…' : track ? '保存' : '选择音频并添加'}</button></footer>
    </form>
  </dialog>;
}
