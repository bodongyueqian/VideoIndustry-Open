// @covers src/utils/assetPreview.js, src/components/AssetMediaPreview.jsx
const path = require('path');
const { buildSync } = require('esbuild');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
function load(relative) {
  const result = buildSync({ entryPoints: [path.join(__dirname, '../src', relative)], bundle: true, write: false, format: 'cjs', platform: 'node', loader: { '.css': 'empty' }, external: ['react', 'lucide-react'] });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, module, module.exports);
  return module.exports;
}
const { getAssetMediaType, getAssetSources, getAssetKey, resolveSelectedAsset, releaseMedia } = load('utils/assetPreview.js');
const AssetMediaPreview = load('components/AssetMediaPreview.jsx').default;
const VideoPreview = load('components/VideoPreview.jsx').default;
const AssetProperties = load('components/AssetProperties.jsx').default;
// SSR cannot run layout cleanup; media node cleanup is exercised separately below.
const layoutWarning = jest.spyOn(console, 'error').mockImplementation((message, ...args) => {
  if (!String(message).includes('useLayoutEffect does nothing on the server')) throw new Error([message, ...args].join(' '));
});
afterAll(() => layoutWarning.mockRestore());

test('asset properties show recorded prompts and actual media metadata', () => {
  const html = renderToStaticMarkup(React.createElement(AssetProperties, {
    asset: { name: '海边镜头', file_path: 'clips/seaside.mp4', description: '黄昏海边' },
    details: { image_prompt: '灯塔与海面', video_prompt: '镜头缓慢推进' },
    metadata: { width: 1920, height: 1080, duration: 3.25 },
  }));
  for (const text of ['海边镜头', '黄昏海边', '视频', 'clips/seaside.mp4', '1920 × 1080', '3.25 秒', '灯塔与海面', '镜头缓慢推进']) expect(html).toContain(text);
  expect(html).not.toContain('<video');
});

test('local files without prompts and empty asset properties have clear states', () => {
  const html = renderToStaticMarkup(React.createElement(AssetProperties, { asset: { name: 'local.png', path: 'assets/local.png' } }));
  expect(html).toContain('此素材没有附带描述或 Prompt');
  expect(html).not.toContain('图片 Prompt');
  expect(renderToStaticMarkup(React.createElement(AssetProperties))).toContain('选择一个素材后查看属性');
  const preview = renderToStaticMarkup(React.createElement(AssetMediaPreview, { asset: { path: 'local.png' } }));
  expect(preview).toContain('资产查看方式');
  expect(preview).toContain('>预览</button>');
  expect(preview).toContain('>属性</button>');
});

test.each([
  [{ path: 'assets/图 #1.PNG' }, 'image'],
  [{ type: 'shot', file_path: 'scenes/clip.MOV' }, 'video'],
  [{ url: 'https://example.test/clip.webm?token=1' }, 'video'],
  [{ path: 'file:///tmp/sound.ogg?revision=2' }, 'audio'],
  [{ path: 'videoindustry-media://local/tmp/sound.opus' }, 'audio'],
  [{ type: 'music', file_path: 'assets/music.wav' }, 'audio'],
  [{ type: 'voice', src: 'blob:voice' }, 'audio'],
  [{ type: 'narration', path: 'assets/speech.mp3' }, 'audio'],
  [{ type: 'character', path: 'assets/person.json', reference_image: 'assets/person.webp' }, 'image'],
  [{ src: 'data:audio/wav;base64,AAAA' }, 'audio'],
])('recognizes imported, bare and legacy media: %j', (asset, type) => {
  expect(getAssetMediaType(asset)).toBe(type);
  expect(getAssetSources(asset).length).toBeGreaterThan(0);
});

test('chooses real media instead of descriptors or video thumbnails, preserves fallback order', () => {
  expect(getAssetSources({ type: 'video', path: 'asset.json', file_path: 'clip.mp4', previewPath: 'thumb.png', url: 'backup.mov' })).toEqual(['clip.mp4', 'backup.mov']);
  expect(getAssetSources({ type: 'character', path: 'person.json' })).toEqual([]);
  expect(getAssetSources({ type: 'text', path: 'speech.md' })).toEqual([]);
});

test('defaults to global media, keeps selection across reorder/revision, falls back on deletion and empties', () => {
  const pending = { id: 'pending', type: 'character' };
  const image = { id: 'image', path: 'a.png' };
  const audio = { id: 'audio', path: 'a.mp3' };
  expect(resolveSelectedAsset([pending, image, audio])).toBe(image);
  const updated = { ...audio, title: 'externally updated' };
  expect(resolveSelectedAsset([updated, image], getAssetKey(audio))).toBe(updated);
  expect(resolveSelectedAsset([pending, image], getAssetKey(audio))).toBe(image);
  expect(resolveSelectedAsset([], getAssetKey(audio))).toBeNull();
  expect(resolveSelectedAsset([pending])).toBe(pending);
});

test.each([['image', 'a.png', '<img', false], ['video', 'a.mp4', '<video', true], ['audio', 'a.wav', '<audio', true]])('renders %s in the proper central element', (type, file, tag, controls) => {
  const html = renderToStaticMarkup(React.createElement(AssetMediaPreview, { asset: { title: type, path: file }, projectPath: '/tmp/project', mediaRevision: 7 }));
  expect(html).toContain(tag);
  expect(html).toContain('revision=7');
  expect(html.includes('controls=""')).toBe(controls);
  expect(html).not.toContain('autoplay');
  expect(html).not.toContain('aspect-square');
  if (type === 'audio') expect(html).not.toContain('<img');
});

test('shows distinct no-assets and no-media states', () => {
  expect(renderToStaticMarkup(React.createElement(AssetMediaPreview))).toContain('当前项目还没有资产');
  expect(renderToStaticMarkup(React.createElement(AssetMediaPreview, { asset: { id: 'pending', type: 'character' } }))).toContain('此资产暂无可预览的媒体');
});

test('releases every old video/audio source and metadata when leaving preview', () => {
  const nodes = Array.from({ length: 3 }, () => ({ pause: jest.fn(), removeAttribute: jest.fn(), load: jest.fn() }));
  const root = { querySelectorAll: jest.fn(() => nodes) };
  releaseMedia(root);
  expect(root.querySelectorAll).toHaveBeenCalledWith('video, audio');
  for (const node of nodes) {
    expect(node.pause).toHaveBeenCalledTimes(1);
    expect(node.removeAttribute).toHaveBeenCalledWith('src');
    expect(node.load).toHaveBeenCalledTimes(1);
    expect(node.pause.mock.invocationCallOrder[0]).toBeLessThan(node.load.mock.invocationCallOrder[0]);
  }
  expect(() => releaseMedia(null)).not.toThrow();
});


test('chapter and asset previews do not reserve a subtitle row', () => {
  const assetHtml = renderToStaticMarkup(React.createElement(AssetMediaPreview, { asset: { title: '参考图片', path: 'a.png' } }));
  const shotHtml = renderToStaticMarkup(React.createElement(VideoPreview, { activeShot: { title: '海边镜头' } }));
  for (const html of [assetHtml, shotHtml]) {
    expect(html).not.toContain('preview-header');
    expect(html).not.toContain('preview-title');
  }
  expect(assetHtml).toContain('alt="参考图片"');
});
