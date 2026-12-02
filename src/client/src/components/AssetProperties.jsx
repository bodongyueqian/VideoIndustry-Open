// @doc docs/product/features/asset-preview-selection.md
import React from 'react';
import { getAssetMediaType, getAssetSources } from '../utils/assetPreview';

export default function AssetProperties({ asset, details = {}, metadata = {} }) {
  if (!asset) return <div className="asset-properties text-sm text-gray-400">选择一个素材后查看属性。</div>;
  const type = getAssetMediaType(asset);
  const duration = metadata.duration ?? asset.duration ?? details.duration;
  const seconds = Array.isArray(duration) ? Number(duration[1]) - Number(duration[0]) : duration;
  const prompts = [
    ['Prompt', asset.prompt || asset.shot_prompt?.prompt],
    ['图片 Prompt', asset.image_prompt || asset.shot_prompt?.image_prompt || details.image_prompt],
    ['视频 Prompt', asset.video_prompt || asset.shot_prompt?.video_prompt || details.video_prompt],
    ['负向 Prompt', asset.negative_prompt || asset.shot_prompt?.negative_prompt],
  ].filter(([, value]) => typeof value === 'string' && value.trim());
  const information = [
    ['名称', asset.title || asset.name || asset.id],
    ['类型', { image: '图片', video: '视频', audio: '音频' }[type] || '素材'],
    ['文件', getAssetSources(asset)[0]],
    ['尺寸', metadata.width && metadata.height ? `${metadata.width} × ${metadata.height}` : asset.resolution || details.resolution],
    ['时长', seconds != null && seconds !== '' ? `${typeof seconds === 'number' ? Math.round(seconds * 100) / 100 : seconds} 秒` : ''],
    ['画幅', asset.ratio || details.ratio],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '');
  const description = asset.description || asset.content || details.description;
  return <div className="asset-properties custom-scrollbar">
    <h3 className="text-sm font-semibold text-gray-200">素材属性</h3>
    <dl className="asset-property-list">{information.map(([label, value]) => <div key={label} className="asset-property-row"><dt>{label}</dt><dd>{String(value)}</dd></div>)}</dl>
    {description && <section><h4>描述</h4><p>{String(description)}</p></section>}
    {prompts.map(([label, value]) => <section key={label}><h4>{label}</h4><p>{value}</p></section>)}
    {!description && !prompts.length && <p className="text-gray-500">此素材没有附带描述或 Prompt。</p>}
  </div>;
}
