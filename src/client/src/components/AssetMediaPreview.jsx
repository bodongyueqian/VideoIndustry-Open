// @doc docs/product/features/asset-preview-selection.md
// @test handlers/assetPreview.test.js
import React, { useLayoutEffect, useRef, useState } from 'react';
import { Music, Package } from 'lucide-react';
import { toMediaUrl } from '../utils/mediaUrl';
import { getAssetKey, getAssetMediaType, getAssetSources, releaseMedia } from '../utils/assetPreview';
import AssetProperties from './AssetProperties';
import './VideoPreview.css';

// Also wraps chapter playback, so leaving a preview releases every preloaded slot.
export function MediaPlaybackBoundary({ children }) {
  const root = useRef(null);
  useLayoutEffect(() => {
    const element = root.current;
    return () => {
      element?.querySelectorAll('video, audio').forEach((media) => media.pause());
      // StrictMode replays effects while the DOM remains mounted. Release sources
      // only after an actual removal, without interrupting that replay's metadata.
      queueMicrotask(() => { if (element && !element.isConnected) releaseMedia(element); });
    };
  }, []);
  return <div ref={root} className="flex flex-col flex-1 min-h-0">{children}</div>;
}

export default function AssetMediaPreview({ asset = null, details, projectTitle = '未命名项目', projectPath = '', mediaRevision = 0 }) {
  const identity = JSON.stringify([projectPath, getAssetKey(asset), getAssetSources(asset), mediaRevision]);
  return <MediaPlaybackBoundary key={identity}>
    <AssetContent asset={asset} details={details} projectTitle={projectTitle} projectPath={projectPath} mediaRevision={mediaRevision} />
  </MediaPlaybackBoundary>;
}

function AssetContent({ asset, details, projectTitle, projectPath, mediaRevision }) {
  const [failed, setFailed] = useState([]);
  const [activeTab, setActiveTab] = useState('preview');
  const [metadata, setMetadata] = useState({});
  const readMetadata = (event) => {
    const media = event.currentTarget;
    setMetadata({ width: media.videoWidth || media.naturalWidth, height: media.videoHeight || media.naturalHeight, duration: Number.isFinite(media.duration) ? media.duration : undefined });
  };
  const type = getAssetMediaType(asset);
  const source = getAssetSources(asset).find((path) => !failed.includes(path));
  const title = asset?.title || asset?.name || asset?.id || '资产预览';
  const url = toMediaUrl(source, projectPath, mediaRevision);
  const onError = () => setFailed((previous) => [...previous, source]);
  const empty = !asset ? '当前项目还没有资产。拖入图片、视频或音频即可预览。'
    : failed.length ? '媒体无法读取，文件可能已删除或格式不受支持。'
      : '此资产暂无可预览的媒体。';
  return <section data-asset-preview data-asset-id={getAssetKey(asset)} className="flex flex-col flex-1 min-h-0 bg-[var(--app-bg)] text-gray-200 overflow-hidden">
    {activeTab === 'preview' ? <MediaPlaybackBoundary><div className="asset-preview-body flex-1 min-h-0 min-w-0 flex flex-col">
      <div className="video-preview-stage relative flex-1 min-h-0 min-w-0 flex items-center justify-center overflow-hidden">
      {!source ? <div role="status" className="text-center text-sm text-gray-400 flex flex-col items-center gap-3"><Package size={32} /><p>{empty}</p></div>
        : type === 'image' ? <img key={url} src={url} alt={title} onLoad={readMetadata} onError={onError} className="absolute inset-0 w-full h-full object-contain" />
          : type === 'video' ? <video key={url} src={url} controls playsInline preload="metadata" aria-label={title} onLoadedMetadata={readMetadata} onError={onError} className="absolute inset-0 w-full h-full object-contain" />
            : <div className="w-full max-w-xl flex flex-col items-center gap-6"><Music size={48} className="text-cyan-300" /><p className="text-sm max-w-full truncate">{title}</p><audio key={url} src={url} controls preload="metadata" aria-label={title} onLoadedMetadata={readMetadata} onError={onError} className="w-full" /></div>}
      </div>
    </div></MediaPlaybackBoundary> : <AssetProperties asset={asset} details={details} metadata={metadata} />}
    <footer className="video-preview-controls mx-6 px-2">
      <div /><div />
      <div className="video-preview-actions"><div className="video-preview-tabs flex p-1 rounded-lg" role="group" aria-label="资产查看方式">
        <button aria-pressed={activeTab === 'preview'} onClick={() => setActiveTab('preview')} className={`px-4 py-1 text-[12px] rounded-md transition-all ${activeTab === 'preview' ? 'text-[#5EEAD4]' : 'text-gray-400 hover:text-white'}`}>预览</button>
        <button aria-pressed={activeTab === 'attributes'} onClick={() => setActiveTab('attributes')} className={`px-4 py-1 text-[12px] rounded-md transition-all ${activeTab === 'attributes' ? 'text-[#5EEAD4]' : 'text-gray-400 hover:text-white'}`}>属性</button>
      </div></div>
    </footer>
  </section>;
}
