// @arch docs/src/client/架构设计.md
// @doc docs/product/数据结构设计.md
// @test handlers/promptCompiler.test.js

const fs = require('fs');
const path = require('path');

const COMPILER_VERSION = 'prompt-compiler/v1';
const REMOTE_OR_DATA_URI_RE = /^(https?:\/\/|data:|asset:\/\/)/i;
const ASSET_REF_RE = /\[asset:([^\]\s]+)\]|\[([^\]]+)\]/g;

function readJsonIfExists(filePath, fallback = {}) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function asString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function asStringArray(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim()) : [];
}

function asNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return undefined;
}

function normalizeRelPath(targetPath) {
  return targetPath.split(path.sep).join(path.posix.sep);
}

function resolveInsideProject(projectPath, targetPath, label) {
  if (!asString(targetPath)) throw new Error(`${label} 不能为空`);

  if (REMOTE_OR_DATA_URI_RE.test(targetPath)) return targetPath;

  const projectRoot = path.resolve(projectPath);
  const resolved = path.resolve(projectRoot, targetPath);
  const relative = path.relative(projectRoot, resolved);

  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`${label} 必须在项目目录内`);
  }

  return resolved;
}

function toProjectRelative(projectPath, targetPath) {
  if (!targetPath || REMOTE_OR_DATA_URI_RE.test(targetPath)) return targetPath;
  const projectRoot = path.resolve(projectPath);
  const resolved = path.resolve(targetPath);
  const relative = path.relative(projectRoot, resolved);
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return targetPath;
  return normalizeRelPath(relative);
}

function uniqueStrings(items) {
  return [...new Set(items.filter((item) => typeof item === 'string' && item.trim()))];
}

function walkJsonFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkJsonFiles(fullPath));
    if (entry.isFile() && entry.name.endsWith('.json')) files.push(fullPath);
  }
  return files.sort();
}

function loadProjectAssets(projectPath) {
  const assetsDir = path.join(projectPath, 'assets');
  const byId = new Map();
  const byName = new Map();
  const assets = [];

  for (const filePath of walkJsonFiles(assetsDir)) {
    const asset = readJsonIfExists(filePath, null);
    if (!asset || typeof asset !== 'object') continue;

    const id = asString(asset.id) || path.basename(filePath, '.json');
    const name = asString(asset.name) || id;
    const normalized = {
      ...asset,
      id,
      name,
      type: asString(asset.type) || path.basename(path.dirname(filePath)),
      path: toProjectRelative(projectPath, filePath),
    };

    assets.push(normalized);
    byId.set(id, normalized);
    byName.set(name, normalized);
  }

  return { assets, byId, byName };
}

function extractAssetRefs(text) {
  const refs = [];
  if (!text || typeof text !== 'string') return refs;

  for (const match of text.matchAll(ASSET_REF_RE)) {
    if (match[1]) refs.push({ syntax: match[0], kind: 'id', value: match[1].trim() });
    if (match[2]) refs.push({ syntax: match[0], kind: 'name', value: match[2].trim() });
  }

  return refs;
}

function collectReferencedAssets(texts, assetIndex) {
  const referencedAssets = [];
  const unresolvedRefs = [];
  const seen = new Set();

  for (const text of texts) {
    for (const ref of extractAssetRefs(text)) {
      const asset = ref.kind === 'id' ? assetIndex.byId.get(ref.value) : assetIndex.byName.get(ref.value);
      if (!asset) {
        unresolvedRefs.push(ref);
        continue;
      }
      if (!seen.has(asset.id)) {
        seen.add(asset.id);
        referencedAssets.push(asset);
      }
    }
  }

  return { referencedAssets, unresolvedRefs };
}

function formatSettingsBlock(settings) {
  const parts = [];
  const stylePrompt = asString(settings.style_prompt) || asString(settings.stylePrompt);
  if (stylePrompt) parts.push(`全局风格：${stylePrompt}`);
  if (asString(settings.era)) parts.push(`时代：${asString(settings.era)}`);
  if (asString(settings.location)) parts.push(`全局地点：${asString(settings.location)}`);
  if (asString(settings.language)) parts.push(`语言：${asString(settings.language)}`);
  return parts;
}

function formatAssetBlock(asset) {
  const parts = [`资产「${asset.name}」(${asset.type || 'asset'}:${asset.id})`];
  if (asString(asset.description)) parts.push(`描述：${asString(asset.description)}`);
  if (asString(asset.image_prompt) || asString(asset.imagePrompt)) parts.push(`视觉设定：${asString(asset.image_prompt) || asString(asset.imagePrompt)}`);
  return parts.join('；');
}

function formatShotLanguage(shot) {
  const fieldMap = [
    ['shot_size', '景别'],
    ['camera_angle', '机位/角度'],
    ['camera_motion', '镜头运动'],
    ['subject_action', '主体动作'],
    ['scene_action', '环境动作'],
    ['transition', '转场'],
    ['mood', '情绪'],
    ['continuity_notes', '连续性'],
  ];

  return fieldMap
    .map(([key, label]) => {
      const value = asString(shot[key]);
      return value ? `${label}：${value}` : null;
    })
    .filter(Boolean);
}

function buildPrompt({ basePrompt, settings, timelineItem, shot, referencedAssets, kind }) {
  const parts = [];
  parts.push(...formatSettingsBlock(settings));
  parts.push(...referencedAssets.map(formatAssetBlock));
  parts.push(...formatShotLanguage(shot));

  const timelineDescription = asString(timelineItem.description);
  if (timelineDescription) parts.push(`时间线描述：${timelineDescription}`);

  if (basePrompt) parts.push(`${kind === 'video' ? '视频提示词' : '画面提示词'}：${basePrompt}`);

  return uniqueStrings(parts).join('\n');
}

function resolveReferences(projectPath, references, { absolute = false } = {}) {
  return uniqueStrings(references).map((reference) => {
    if (REMOTE_OR_DATA_URI_RE.test(reference)) return reference;
    const resolved = resolveInsideProject(projectPath, reference, '参考素材路径');
    return absolute ? resolved : toProjectRelative(projectPath, resolved);
  });
}

function referenceImagesFromAssets(assets) {
  return assets
    .map((asset) => asString(asset.reference_image) || asString(asset.referenceImage))
    .filter(Boolean);
}

function readShotPrompt(projectPath, timelineItem) {
  const promptPath = asString(timelineItem.prompt_path) || asString(timelineItem.promptPath);
  if (!promptPath) throw new Error('生成型镜头缺少 prompt_path');

  const resolvedPromptPath = resolveInsideProject(projectPath, promptPath, 'prompt_path');
  if (!fs.existsSync(resolvedPromptPath)) throw new Error(`prompt 文件不存在: ${promptPath}`);

  return {
    promptPath,
    resolvedPromptPath,
    shot: readJsonIfExists(resolvedPromptPath, {}),
  };
}

function compilePromptInput(options) {
  const { projectPath, timelineItem = {}, kind = 'image', absolutePaths = false, strictAssets = true } = options || {};
  if (!projectPath) throw new Error('缺少 projectPath');
  if (!['image', 'video'].includes(kind)) throw new Error(`不支持的生成类型: ${kind}`);

  const projectRoot = path.resolve(projectPath);
  const settings = readJsonIfExists(path.join(projectRoot, 'settings.json'), {});
  const { promptPath, resolvedPromptPath, shot } = readShotPrompt(projectRoot, timelineItem);
  const assetIndex = loadProjectAssets(projectRoot);

  const promptTexts = [
    asString(timelineItem.description),
    asString(shot.image_prompt) || asString(shot.prompt),
    asString(shot.video_prompt),
  ].filter(Boolean);
  const { referencedAssets, unresolvedRefs } = collectReferencedAssets(promptTexts, assetIndex);

  if (strictAssets && unresolvedRefs.length > 0) {
    const labels = unresolvedRefs.map((ref) => ref.syntax).join(', ');
    throw new Error(`存在未解析的资产引用: ${labels}`);
  }

  const explicitReferences = [
    ...asStringArray(shot.reference_images),
    ...asStringArray(shot.referenceImages),
  ];
  const referenceImages = resolveReferences(projectRoot, [
    ...explicitReferences,
    ...referenceImagesFromAssets(referencedAssets),
  ], { absolute: absolutePaths });

  const imageBasePrompt = asString(shot.image_prompt) || asString(shot.prompt) || asString(timelineItem.description) || '';
  const videoBasePrompt = asString(shot.video_prompt) || asString(shot.prompt) || imageBasePrompt;
  const prompt = buildPrompt({
    basePrompt: kind === 'video' ? videoBasePrompt : imageBasePrompt,
    settings,
    timelineItem,
    shot,
    referencedAssets,
    kind,
  });

  const firstFrame = asString(shot.first_frame) || asString(shot.firstFrame);
  const input = {
    prompt,
    referenceImages,
    outputPath: undefined,
  };

  if (kind === 'image') {
    input.size = asString(shot.size);
    input.aspectRatio = asString(shot.aspect_ratio) || asString(shot.aspectRatio) || asString(shot.ratio) || asString(settings.aspect_ratio) || asString(settings.aspectRatio);
    input.model = asString(shot.image_model) || asString(shot.model);
  } else {
    input.firstFrame = firstFrame ? resolveReferences(projectRoot, [firstFrame], { absolute: absolutePaths })[0] : referenceImages[0];
    input.resolution = asString(shot.resolution);
    input.ratio = asString(shot.ratio) || asString(shot.aspect_ratio) || asString(shot.aspectRatio) || asString(settings.aspect_ratio) || asString(settings.aspectRatio);
    input.duration = asNumber(shot.duration) || asNumber(timelineItem.duration);
    input.model = asString(shot.video_model) || asString(shot.model);
    if (typeof shot.generate_audio === 'boolean') input.generateAudio = shot.generate_audio;
  }

  return {
    compilerVersion: COMPILER_VERSION,
    kind,
    projectPath: projectRoot,
    promptPath,
    resolvedPromptPath,
    settings,
    shot,
    timelineItem,
    input,
    referencedAssets: referencedAssets.map((asset) => ({
      id: asset.id,
      name: asset.name,
      type: asset.type,
      path: asset.path,
      reference_image: asString(asset.reference_image) || asString(asset.referenceImage),
    })),
    unresolvedRefs,
  };
}

function compileImageInput(options) {
  return compilePromptInput({ ...options, kind: 'image' });
}

function compileVideoInput(options) {
  return compilePromptInput({ ...options, kind: 'video' });
}

module.exports = {
  COMPILER_VERSION,
  compilePromptInput,
  compileImageInput,
  compileVideoInput,
  extractAssetRefs,
  loadProjectAssets,
  resolveInsideProject,
};
