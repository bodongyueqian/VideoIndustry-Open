// @doc docs/product/features/native-project-window.md
import React, { useEffect, useState } from 'react';
import { ProjectWindowTitleContext } from './ProjectWindowTitle';
import './DesktopTitleBar.css';

/** Mount once around App so every route reserves the native traffic lights. */
export default function DesktopTitleBar({ children }) {
  const [projectTitle, setProjectTitle] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const inset = Boolean(window.electronAPI) && /Mac/i.test(navigator.platform);
  useEffect(() => {
    let disposed = false;
    let timer;
    const sync = async () => {
      if (!document.hasFocus()) return;
      try {
        const status = await window.electronAPI?.getFullscreenStatus?.();
        if (!disposed && status) setFullscreen(Boolean(status.isFullScreen));
      } catch { /* Retain the last known native layout if the window is closing. */ }
    };
    // Native macOS fullscreen changes the viewport; wait for that transition's
    // resize events to settle, then query the existing main-process API.
    const resized = () => { clearTimeout(timer); timer = setTimeout(sync, 150); };
    sync();
    // A maximized window can enter native fullscreen without changing viewport
    // dimensions, so resize alone is insufficient. Keep visible windows in sync.
    const poll = window.electronAPI?.getFullscreenStatus ? setInterval(() => {
      if (document.visibilityState === 'visible') sync();
    }, 750) : undefined;
    window.addEventListener('resize', resized);
    window.addEventListener('focus', sync);
    return () => { disposed = true; clearTimeout(timer); clearInterval(poll); window.removeEventListener('resize', resized); window.removeEventListener('focus', sync); };
  }, []);
  return (
    <ProjectWindowTitleContext.Provider value={setProjectTitle}>
    <div className={`desktop-window ${projectTitle ? 'has-project' : ''} ${fullscreen ? 'is-fullscreen' : ''}`}>
      {/* Electron handles dragging and native title-bar double-click behavior. */}
      {(inset || projectTitle) && <div className="desktop-title-bar">
        {projectTitle && <h1 className="desktop-project-title" title={projectTitle}>{projectTitle}</h1>}
      </div>}
      <div className="desktop-window-content">{children}</div>
    </div>
    </ProjectWindowTitleContext.Provider>
  );
}
