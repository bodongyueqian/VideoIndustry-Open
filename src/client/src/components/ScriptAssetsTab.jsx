import { toMediaUrl } from '../utils/mediaUrl';
import { getAssetKey, getAssetMediaType } from '../utils/assetPreview';
import React, { useMemo, useState } from 'react';
import { AudioLines, ChevronDown, Image as ImageIcon, PlayCircle, Search } from 'lucide-react';

const assetTypes = ['全部', '视频', '角色', '地点', '图片', '音频', '道具', '旁白'];

export default function ScriptAssetsTab({ assets = [], projectPath = '', mediaRevision = 0, selectedAsset = null, onSelectAsset }) {
  const [dropStatus, setDropStatus] = useState('');
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const handleDrop = async (event) => {
    event.preventDefault();
    setDragging(false);
    if (importing) return;
    const paths = Array.from(event.dataTransfer.files).map((file) => file.path).filter(Boolean);
    setImporting(true);
    try {
      const result = await window.electronAPI.importMedia(paths);
      if (!result.success) throw new Error(result.error);
      const imported = result.data.filter((item) => item.success).length;
      const errors = result.data.filter((item) => !item.success).map((item) => `${item.name}：${item.error}`);
      setDropStatus(`已导入 ${imported} 个文件${errors.length ? '；' + errors.join('；') : ''}`);
    } catch (error) { setDropStatus(`导入失败：${error.message}`); }
    finally { setImporting(false); }
  };
  const [query, setQuery] = useState('');
  const [selectedType, setSelectedType] = useState('全部');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const filteredAssets = useMemo(
    () => assets.filter(asset => (selectedType === '全部' || matchAssetType(asset, selectedType))
      && `${asset.title || ''} ${asset.name || ''} ${asset.id || ''} ${asset.path || ''}`.toLowerCase().includes(query.trim().toLowerCase())),
    [assets, selectedType, query],
  );

  return (
    <div data-asset-drop-zone onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; setDragging(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }} onDrop={handleDrop} className={`flex flex-col flex-1 min-h-0 bg-[var(--workspace-sidebar)] text-gray-100 ${dragging ? 'ring-2 ring-inset ring-cyan-300' : ''}`}>
      {/* 资产工具栏 */}
      <div className="flex items-center gap-2 px-4 py-3 bg-[var(--workspace-sidebar)]">
        <div className="relative min-w-[86px]">
          <button 
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="flex items-center gap-2 w-full justify-between px-3 py-1.5 bg-[#20232D] hover:bg-[#262A35] border border-[#262A35] rounded-lg text-xs text-gray-200 transition-colors"
          >
            {selectedType}
            <ChevronDown size={14} className={`transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* 下拉选择框 */}
          {isDropdownOpen && (
            <div className="absolute top-full left-0 mt-1 w-28 bg-[#444647] border border-[#262A35] shadow-xl rounded-xl z-20 py-1">
              {assetTypes.map(type => (
                <div 
                  key={type}
                  onClick={() => { setSelectedType(type); setIsDropdownOpen(false); }}
                  className="px-4 py-2 text-xs text-gray-300 hover:bg-[#223445] hover:text-[#4CC3FF] cursor-pointer"
                >
                  {type}
                </div>
              ))}
            </div>
          )}
        </div>
        <label className="asset-search">
          <Search size={13} aria-hidden="true" />
          <input aria-label="搜索资产" placeholder="搜索资产" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>

      {(importing || dropStatus) && <div role="status" className="px-4 pb-3 text-[11px] text-gray-400">{importing ? '正在复制媒体…' : dropStatus}</div>}
      {/* 资产网格列表 */}
      <div className="flex-1 overflow-y-auto px-4 pb-4 custom-scrollbar bg-[var(--workspace-sidebar)]">
        {assets.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-gray-500 text-center px-6">
            当前项目还没有资产。资产会从项目的 JSON / Markdown 和本地媒体文件中读取。
          </div>
        ) : filteredAssets.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-gray-500 text-center px-6">
            当前筛选下没有资产。
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
          {filteredAssets.map((asset) => (
            <button
              type="button"
              key={getAssetKey(asset)}
              data-asset-id={getAssetKey(asset)}
              aria-pressed={getAssetKey(selectedAsset) === getAssetKey(asset)}
              aria-label={`预览${asset.title || asset.name || asset.id || '资产'}`}
              title={asset.title || asset.name || asset.id || '资产'}
              onClick={() => onSelectAsset?.(asset)}
              className={`group text-left relative bg-[var(--workspace-card)] border rounded-xl overflow-hidden focus-visible:outline-2 focus-visible:outline-cyan-300 transition-all ${getAssetKey(selectedAsset) === getAssetKey(asset) ? 'border-cyan-300 ring-1 ring-cyan-300 bg-[#1d3036]' : 'border-[#1F222B] hover:border-[#2F3542]'}`}
            >
              {/* 媒体预览区域 */}
              <div className="aspect-video bg-[#1F222B] flex items-center justify-center relative overflow-hidden">
                <AssetPreview key={mediaRevision} asset={asset} projectPath={projectPath} mediaRevision={mediaRevision} />
              </div>
              <div className="truncate px-2 py-2 text-[11px] leading-4 text-gray-300">
                {asset.title || asset.name || asset.id || '未命名素材'}
              </div>
            </button>
          ))}
          </div>
        )}
      </div>
    </div>
  );
}

function AssetPreview({ asset, projectPath, mediaRevision }) {
  const type = normalizeAssetType(asset);
  const [failedSources, setFailedSources] = useState(() => new Set());
  const markFailed = (source) => {
    if (!source) return;
    setFailedSources((previous) => {
      const next = new Set(previous);
      next.add(source);
      return next;
    });
  };

  switch (type) {
    case 'video':
      return <VideoPreviewAsset asset={asset} projectPath={projectPath} mediaRevision={mediaRevision} failedSources={failedSources} onSourceError={markFailed} />;
    case 'image':
    case 'character':
    case 'location':
    case 'prop':
      return <ImagePreviewAsset asset={asset} projectPath={projectPath} mediaRevision={mediaRevision} failedSources={failedSources} onSourceError={markFailed} />;
    case 'music':
    case 'voice':
    case 'narration':
    case 'audio':
      return <div className="w-full h-full flex items-center justify-center bg-[#20232d]" aria-hidden="true"><AudioLines size={28} className="text-gray-400" /></div>;
    case 'text':
      return (
        <div className="p-3 text-[10px] text-gray-300 leading-relaxed overflow-hidden">
          {asset.content || asset.description || '暂无文本内容'}
        </div>
      );
    default:
      return <PlaceholderPreview asset={asset} />;
  }
}

function VideoPreviewAsset({ asset, projectPath, mediaRevision, failedSources, onSourceError }) {
  const posterPath = pickFirstExisting([
    asset.thumb,
    asset.thumbnail,
    asset.thumbnailPath,
    asset.firstFramePath,
    asset.first_frame,
    asset.firstFrame,
    asset.poster,
    asset.cover,
    asset.previewImage,
  ], failedSources);
  const videoPath = pickFirstExisting([
    asset.previewPath,
    asset.file_path,
    asset.filePath,
    asset.path,
    asset.url,
    asset.src,
  ], failedSources);

  return (
    <>
      {posterPath ? (
        <img
          src={toMediaUrl(posterPath, projectPath, mediaRevision)}
          className="w-full h-full object-cover"
          alt=""
          onError={() => onSourceError(posterPath)}
        />
      ) : videoPath ? (
        <video
          src={toMediaUrl(videoPath, projectPath, mediaRevision)}
          className="w-full h-full object-cover"
          muted
          playsInline
          preload="metadata"
          onError={() => onSourceError(videoPath)}
        />
      ) : (
        <PlaceholderPreview asset={asset} />
      )}
      <div className="absolute inset-0 flex items-center justify-center bg-black/10 pointer-events-none" aria-hidden="true">
        <PlayCircle size={26} className="text-white/90 drop-shadow" />
      </div>
    </>
  );
}

function ImagePreviewAsset({ asset, projectPath, mediaRevision, failedSources, onSourceError }) {
  const imagePath = pickFirstExisting([
    asset.previewPath,
    asset.reference_image,
    asset.referenceImage,
    asset.file_path,
    asset.filePath,
    asset.path,
    asset.url,
    asset.src,
  ], failedSources);

  if (!imagePath) {
    return <PlaceholderPreview asset={asset} />;
  }

  return (
    <img
      src={toMediaUrl(imagePath, projectPath, mediaRevision)}
      className="w-full h-full object-cover"
      alt=""
      onError={() => onSourceError(imagePath)}
    />
  );
}

function PlaceholderPreview({ asset }) {
  const type = normalizeAssetType(asset);
  if (type === 'text') {
      return (
        <div className="p-3 text-[10px] text-gray-300 leading-relaxed overflow-hidden">
          {asset.content || asset.description || '暂无文本内容'}
        </div>
      );
  }

  return (
    <div className="w-full h-full flex items-center justify-center bg-[#1F222B]">
      {getAssetMediaType(asset) === 'image' && <ImageIcon size={26} className="text-gray-500" aria-hidden="true" />}
    </div>
  );
}


function matchAssetType(asset, label) {
  const type = normalizeAssetType(asset);
  if (label === '视频') return type === 'video';
  if (label === '角色') return type === 'character';
  if (label === '地点') return type === 'location';
  if (label === '图片') return type === 'image';
  if (label === '音频') return ['audio', 'music', 'voice', 'narration'].includes(type);
  if (label === '道具') return type === 'prop';
  if (label === '旁白') return type === 'narration' || type === 'text' || type === 'voice';
  return true;
}

function normalizeAssetType(asset) {
  const rawType = String(asset?.type || asset?.mediaType || '').toLowerCase();
  if (rawType === 'shot') return getAssetMediaType(asset) || 'asset';
  if (rawType === 'music' || rawType === 'voice' || rawType === 'narration') return rawType;
  if (rawType) return rawType;
  return getAssetMediaType(asset) || 'asset';
}

function pickFirstExisting(candidates, failedSources) {
  return candidates.find((candidate) => typeof candidate === 'string' && candidate.trim() && !failedSources.has(candidate.trim()))?.trim() || '';
}
