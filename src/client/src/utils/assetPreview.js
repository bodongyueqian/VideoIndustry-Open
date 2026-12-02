// @doc docs/product/features/asset-preview-selection.md
// @test handlers/assetPreview.test.js
const mediaFields = ['file_path', 'filePath', 'path', 'url', 'src', 'previewPath', 'reference_image', 'referenceImage'];
const audioTypes = ['audio', 'music', 'voice', 'narration'];
export function inferAssetMediaType(value) {
  const raw = String(value || '').toLowerCase();
  // Local filenames may contain literal # and ?. Only URLs have query/fragment syntax.
  const path = /^[a-z][a-z0-9+.-]*:/i.test(raw) && !raw.startsWith('data:') ? raw.split(/[?#]/)[0] : raw;
  if (/^data:image\//.test(path) || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/.test(path)) return 'image';
  if (/^data:video\//.test(path) || /\.(mp4|mov|webm|m4v)$/.test(path)) return 'video';
  if (/^data:audio\//.test(path) || /\.(mp3|wav|m4a|aac|flac|ogg|opus)$/.test(path)) return 'audio';
  return '';
}
export function getAssetMediaType(asset) {
  const declared = String(asset?.type || asset?.mediaType || '').toLowerCase();
  if (audioTypes.includes(declared)) return 'audio';
  if (['video', 'image'].includes(declared)) return declared;
  return mediaFields.map((field) => inferAssetMediaType(asset?.[field])).find(Boolean)
    || (['character', 'location', 'prop'].includes(declared) ? 'image' : '');
}
export function getAssetSources(asset) {
  const type = getAssetMediaType(asset);
  if (!type) return [];
  // JSON/Markdown descriptors are metadata, never media playback sources.
  const fields = type === 'image'
    ? ['reference_image', 'referenceImage', 'file_path', 'filePath', 'previewPath', 'path', 'url', 'src']
    : mediaFields;
  return [...new Set(fields.map((field) => asset?.[field]).filter((value) => {
    if (typeof value !== 'string' || !value.trim() || /\.(json|md)(?:[?#]|$)/i.test(value)) return false;
    const inferred = inferAssetMediaType(value.trim());
    return !inferred || inferred === type;
  }).map((value) => value.trim()))];
}
export function getAssetKey(asset) {
  if (!asset) return '';
  return String(asset.id || asset.file_path || asset.filePath || asset.path || asset.url || asset.src || asset.reference_image || asset.referenceImage || asset.previewPath || asset.name || '');
}
export function resolveSelectedAsset(assets = [], selectedKey = '') {
  return assets.find((asset) => getAssetKey(asset) === selectedKey)
    || assets.find((asset) => getAssetSources(asset).length)
    || assets[0] || null;
}
export function releaseMedia(root) {
  root?.querySelectorAll('video, audio').forEach((media) => {
    media.pause();
    media.removeAttribute('src');
    media.load();
  });
}
