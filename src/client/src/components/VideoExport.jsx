// @doc docs/product/features/video-export.md
import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import './VideoExport.css';

export default function VideoExport({ chapterId, chapterTitle, disabled }) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState('chapter');
  const [resolution, setResolution] = useState('1080p');
  const [state, setState] = useState('idle');
  const [progress, setProgress] = useState({ percent: 0, label: '' });
  const [message, setMessage] = useState('');
  const [output, setOutput] = useState('');
  const busy = state === 'exporting' || state === 'canceling';
  const trigger = useRef(null);
  const dialog = useRef(null);
  useEffect(() => window.electronAPI?.onVideoExportProgress?.(setProgress), []);
  useEffect(() => window.electronAPI?.onVideoExportRequested?.(() => {
    if (disabled) return;
    trigger.current = document.activeElement;
    setOpen(true);
  }), [disabled]);
  useEffect(() => {
    if (!open) return;
    dialog.current?.focus();
    const key = (event) => {
      if (event.key === 'Escape' && !busy) { setOpen(false); trigger.current?.focus(); }
      if (event.key === 'Tab') {
        const focusable = [...dialog.current.querySelectorAll('button:not(:disabled),select:not(:disabled)')];
        const first = focusable[0]; const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open, busy]);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const start = async () => {
    setState('exporting'); setMessage(''); setOutput('');
    setProgress({ percent: 0, label: '请选择视频保存位置…' });
    try {
      const result = await window.electronAPI.exportVideo({ scope, chapterId, resolution });
      if (result.canceled) { setState('idle'); setMessage('已取消导出'); }
      else if (!result.success) { setState('error'); setMessage(result.message || '导出失败，请重试'); }
      else { setState('done'); setOutput(result.outputPath); }
    } catch (error) { setState('error'); setMessage(`导出失败：${error.message}`); }
  };
  const cancel = async () => {
    setState('canceling');
    try { await window.electronAPI.cancelVideoExport(); }
    catch (error) { setState('exporting'); setMessage(`取消失败：${error.message}`); }
  };
  return <>
    {open && <div className="video-export-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) close(); }}>
      <section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="video-export-title" className="video-export-dialog">
        <header><h2 id="video-export-title">视频导出</h2><button aria-label="关闭导出窗口" disabled={busy} onClick={close}><X size={18} /></button></header>
        <p className="video-export-help">将时间线生成为 MP4 视频，保留素材原声和章节背景音乐。</p>
        <label>导出范围<select disabled={busy} value={scope} onChange={(e) => { setScope(e.target.value); setState('idle'); }}>
          <option value="chapter">当前章节{chapterTitle ? ` · ${chapterTitle}` : ''}</option><option value="project">整个项目 · 按章节顺序</option>
        </select></label>
        <label>分辨率<select disabled={busy} value={resolution} onChange={(e) => { setResolution(e.target.value); setState('idle'); }}><option value="1080p">1080p</option><option value="720p">720p</option></select></label>
        <p className="video-export-help">跟随项目画幅 · 30 帧/秒 · H.264 + AAC。图片按镜头时长展示，短视频停留末帧，缺失素材会提示修复。</p>
        {busy && <div role="status" aria-live="polite"><progress max="100" value={progress.percent} /><p>{state === 'canceling' ? '正在取消…' : `${progress.label} ${progress.percent}%`}</p></div>}
        {message && <p role={state === 'error' ? 'alert' : 'status'} className={state === 'error' ? 'video-export-error' : ''}>{message}</p>}
        {state === 'done' && <div role="status"><p>视频导出完成</p><p className="video-export-path">{output}</p><button className="video-export-secondary" onClick={() => window.electronAPI.revealVideoExport()}>在文件夹中显示</button></div>}
        <footer>{busy ? <button disabled={state === 'canceling'} onClick={cancel}>取消导出</button> : <><button onClick={close}>关闭</button><button className="video-export-primary" disabled={scope === 'chapter' && !chapterId} onClick={start}>{state === 'error' ? '重试导出' : '选择位置并导出'}</button></>}</footer>
      </section>
    </div>}
  </>;
}
