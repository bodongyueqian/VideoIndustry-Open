import React, { useEffect, useState } from 'react';
import ScriptTabsHeader from './ScriptTabsHeader';
import ScriptAssetsTab from './ScriptAssetsTab';
import { ChevronRight, Film } from 'lucide-react';
import { toMediaUrl } from '../utils/mediaUrl';
import { inferAssetMediaType } from '../utils/assetPreview';
import './workspace-sidebar.css';

export default function ScriptPanel({ activeTab, onTabChange, chapters = [], activeChapterId, onSelectChapter, assets, selectedAsset, onSelectAsset, projectPath, mediaRevision, activeShotId, onSelectShot }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => setCollapsed(false), [activeChapterId]);
  return <aside className="workspace-sidebar w-[320px] shrink-0 text-gray-200 flex flex-col h-full overflow-hidden border-r border-white/10">
    <ScriptTabsHeader tabs={['章节', '资产']} activeTab={activeTab} onTabChange={onTabChange} />
    {activeTab === '资产' ? <ScriptAssetsTab selectedAsset={selectedAsset} onSelectAsset={onSelectAsset} assets={assets} projectPath={projectPath} mediaRevision={mediaRevision} /> : <div className="flex-1 overflow-y-auto p-4">
      <nav aria-label="章节列表" className="space-y-2">
        {chapters.map((chapter) => {
          const id = chapter.chapter_id || chapter.id;
          const selected = id === activeChapterId;
          const expanded = selected && !collapsed;
          const contentId = `chapter-shots-${encodeURIComponent(id)}`;
          return <div key={id} className="chapter-group">
            <button data-chapter-id={id} aria-current={selected ? 'page' : undefined} aria-expanded={expanded} aria-controls={contentId}
              onClick={() => { if (selected) setCollapsed((value) => !value); else { setCollapsed(false); onSelectChapter(id); } }}
              className={`chapter-toggle ${selected ? 'is-active' : ''}`}>
              <ChevronRight size={14} className={`chapter-chevron ${expanded ? 'is-expanded' : ''}`} aria-hidden="true" />
              <span className="chapter-name" title={chapter.title}>{chapter.title}</span>
              <span className="chapter-count">{chapter.scripts.length} 镜头</span>
            </button>
            <div id={contentId} hidden={!expanded}>
            {expanded && <div className="chapter-shots space-y-2" aria-label={`${chapter.title}的镜头`}>
        {chapter.scripts.map((shot, index) => {
          const thumbnail = shot.firstFrame || (inferAssetMediaType(shot.filePath) === 'image' ? shot.filePath : '');
          return <button key={shot.id} data-shot-id={shot.id} aria-pressed={shot.id === activeShotId} onClick={() => onSelectShot(shot.id)} className={`shot-card ${shot.id === activeShotId ? 'is-selected' : ''}`}>
            <div className="shot-thumbnail">{thumbnail ? <img src={toMediaUrl(thumbnail, projectPath, mediaRevision)} alt="" /> : <Film size={20} />}</div>
            <div className="min-w-0 flex-1">
              <div className="shot-card-title"><span>S{String(index + 1).padStart(2, '0')}</span><strong title={shot.title}>{shot.title}</strong></div>
              <p className="shot-description">{shot.content || '未填写镜头描述'}</p>
              <div className="mt-1 text-[11px] text-gray-400">{Array.isArray(shot.duration) ? shot.duration[1] - shot.duration[0] : shot.duration || 5}s · {shot.filePath || shot.firstFrame ? '有素材' : '缺素材'}</div>
            </div>
          </button>;
        })}
        {!chapter.scripts.length && <p className="px-2 py-3 text-xs text-gray-500">当前章节暂无镜头</p>}
            </div>}
            </div>
          </div>;
        })}
        {!chapters.length && <p className="text-xs text-gray-500">暂无章节</p>}
      </nav>
    </div>}
  </aside>;
}
