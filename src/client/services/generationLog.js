// @arch docs/src/client/架构设计.md
// @doc docs/product/数据结构设计.md
// @test handlers/promptCompiler.test.js

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { COMPILER_VERSION } = require('./promptCompiler');

const LOG_SCHEMA_VERSION = 'generation-log/v1';
const REMOTE_OR_DATA_URI_RE = /^(https?:\/\/|data:|asset:\/\/)/i;

function normalizeRelPath(targetPath) {
  return targetPath.split(path.sep).join(path.posix.sep);
}

function isRemoteOrDataUri(value) {
  return typeof value === 'string' && REMOTE_OR_DATA_URI_RE.test(value);
}

function toProjectRelative(projectPath, targetPath) {
  if (!targetPath || isRemoteOrDataUri(targetPath)) return targetPath;
  const projectRoot = path.resolve(projectPath);
  const resolved = path.resolve(targetPath);
  const relative = path.relative(projectRoot, resolved);
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return targetPath;
  return normalizeRelPath(relative);
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function safeSlug(value, fallback = 'generation') {
  const source = typeof value === 'string' && value.trim() ? value.trim() : fallback;
  return source.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || fallback;
}

function hashShort(value) {
  return crypto.createHash('sha1').update(value).digest('hex').slice(0, 10);
}

function defaultLogPath(projectPath, record) {
  const generatedAt = record.generated_at || new Date().toISOString();
  const stamp = generatedAt.replace(/[:.]/g, '-');
  const promptSlug = safeSlug(record.prompt_path || record.kind || 'generation');
  const outputSlug = safeSlug(record.output_path || 'no-output');
  const hash = hashShort(JSON.stringify({
    kind: record.kind,
    prompt_path: record.prompt_path,
    output_path: record.output_path,
    generated_at: generatedAt,
  }));
  return path.join(projectPath, '.videoindustry', 'logs', 'generation', `${stamp}_${promptSlug}_${outputSlug}_${hash}.json`);
}

function compactSettings(settings) {
  if (!settings || typeof settings !== 'object') return {};
  return JSON.parse(JSON.stringify(settings));
}

function normalizeReferencedAssets(assets) {
  if (!Array.isArray(assets)) return [];
  return assets.map((asset) => ({
    id: asset.id,
    name: asset.name,
    type: asset.type,
    path: asset.path,
    reference_image: asset.reference_image,
  }));
}

function buildGenerationLogRecord({
  compiled,
  providerInput,
  providerOutput,
  outputPath,
  generatedAt = new Date().toISOString(),
  status = 'success',
  error,
  source = 'unknown',
}) {
  if (!compiled || typeof compiled !== 'object') throw new Error('缺少 compiled prompt context');

  const input = providerInput || compiled.input || {};
  const projectPath = compiled.projectPath || '';
  const outputRel = outputPath ? toProjectRelative(projectPath, outputPath) : toProjectRelative(projectPath, input.outputPath);

  return {
    schema_version: LOG_SCHEMA_VERSION,
    generated_at: generatedAt,
    status,
    source,
    kind: compiled.kind,
    compiler_version: compiled.compilerVersion || COMPILER_VERSION,
    project_path: projectPath,
    prompt_path: compiled.promptPath,
    output_path: outputRel,
    settings: compactSettings(compiled.settings),
    referenced_assets: normalizeReferencedAssets(compiled.referencedAssets),
    referenceImages: Array.isArray(input.referenceImages) ? input.referenceImages : [],
    provider_prompt: input.prompt || '',
    ratio: input.ratio || input.aspectRatio,
    resolution: input.resolution || input.size,
    duration: input.duration,
    first_frame: input.firstFrame,
    model: input.model,
    provider: providerOutput && providerOutput.provider,
    provider_task_id: providerOutput && providerOutput.taskId,
    provider_url: providerOutput && (providerOutput.videoUrl || providerOutput.imageUrl),
    prompt_context: {
      shot: compiled.shot || {},
      timeline_item: compiled.timelineItem || undefined,
      resolved_prompt_path: compiled.resolvedPromptPath ? toProjectRelative(projectPath, compiled.resolvedPromptPath) : undefined,
    },
    error: error ? String(error) : undefined,
  };
}

function writeGenerationLog(projectPath, record, logPath) {
  const targetPath = logPath || defaultLogPath(projectPath, record);
  ensureDir(path.dirname(targetPath));
  fs.writeFileSync(targetPath, JSON.stringify(record, null, 2), 'utf-8');
  return targetPath;
}

function saveGenerationLog(projectPath, options) {
  const record = buildGenerationLogRecord(options);
  const logPath = writeGenerationLog(projectPath, record, options && options.logPath);
  return {
    ...record,
    log_path: toProjectRelative(projectPath, logPath),
  };
}

function generationLogsDir(projectPath) {
  return path.join(projectPath, '.videoindustry', 'logs', 'generation');
}

function assertProjectPath(projectPath) {
  if (!projectPath || typeof projectPath !== 'string') {
    throw new Error('未打开任何项目');
  }
  return path.resolve(projectPath);
}

function safeReadJson(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  return JSON.parse(content);
}

function sanitizeGenerationLog(record, logPath) {
  const safeRecord = record && typeof record === 'object' ? record : {};
  return {
    log_path: logPath,
    schema_version: safeRecord.schema_version,
    generated_at: safeRecord.generated_at,
    status: safeRecord.status || 'unknown',
    source: safeRecord.source,
    kind: safeRecord.kind,
    compiler_version: safeRecord.compiler_version,
    prompt_path: safeRecord.prompt_path,
    output_path: safeRecord.output_path,
    settings: safeRecord.settings || {},
    referenced_assets: Array.isArray(safeRecord.referenced_assets) ? safeRecord.referenced_assets : [],
    referenceImages: Array.isArray(safeRecord.referenceImages) ? safeRecord.referenceImages : [],
    provider_prompt: safeRecord.provider_prompt || '',
    ratio: safeRecord.ratio,
    resolution: safeRecord.resolution,
    duration: safeRecord.duration,
    first_frame: safeRecord.first_frame,
    model: safeRecord.model,
    provider: safeRecord.provider,
    provider_task_id: safeRecord.provider_task_id,
    provider_url: safeRecord.provider_url,
    prompt_context: safeRecord.prompt_context || {},
    error: safeRecord.error,
  };
}

function toLogRelativePath(projectPath, filePath) {
  return normalizeRelPath(path.relative(projectPath, filePath));
}

function resolveGenerationLogPath(projectPath, logPath) {
  const projectRoot = assertProjectPath(projectPath);
  const logsRoot = generationLogsDir(projectRoot);
  if (!logPath || typeof logPath !== 'string') throw new Error('缺少 generation log 路径');
  if (!logPath.endsWith('.json')) throw new Error('只允许读取 generation JSON 日志');

  const resolved = path.resolve(projectRoot, logPath);
  const relativeToLogs = path.relative(logsRoot, resolved);
  if (relativeToLogs.startsWith('..') || path.isAbsolute(relativeToLogs)) {
    throw new Error('generation log 路径必须位于 .videoindustry/logs/generation 内');
  }
  return resolved;
}

function listGenerationLogs(projectPath, options = {}) {
  const projectRoot = assertProjectPath(projectPath);
  const logsRoot = generationLogsDir(projectRoot);
  const limit = Math.max(1, Math.min(Number(options.limit) || 50, 200));
  if (!fs.existsSync(logsRoot)) {
    return { logs: [], total: 0, logs_dir: '.videoindustry/logs/generation' };
  }

  const files = fs.readdirSync(logsRoot)
    .filter((name) => name.endsWith('.json'))
    .map((name) => path.join(logsRoot, name));

  const records = files.map((filePath) => {
    const stats = fs.statSync(filePath);
    const logPath = toLogRelativePath(projectRoot, filePath);
    try {
      const record = sanitizeGenerationLog(safeReadJson(filePath), logPath);
      return {
        log_path: logPath,
        generated_at: record.generated_at,
        status: record.status,
        kind: record.kind,
        prompt_path: record.prompt_path,
        output_path: record.output_path,
        provider: record.provider,
        error: record.error,
        mtimeMs: stats.mtimeMs,
      };
    } catch (error) {
      return {
        log_path: logPath,
        generated_at: stats.mtime.toISOString(),
        status: 'error',
        error: `日志解析失败: ${error.message}`,
        mtimeMs: stats.mtimeMs,
      };
    }
  }).sort((a, b) => {
    const aTime = Date.parse(a.generated_at || '') || a.mtimeMs || 0;
    const bTime = Date.parse(b.generated_at || '') || b.mtimeMs || 0;
    return bTime - aTime;
  });

  return {
    logs: records.slice(0, limit).map(({ mtimeMs, ...record }) => record),
    total: records.length,
    logs_dir: '.videoindustry/logs/generation',
  };
}

function readGenerationLog(projectPath, logPath) {
  const projectRoot = assertProjectPath(projectPath);
  const resolved = resolveGenerationLogPath(projectRoot, logPath);
  if (!fs.existsSync(resolved)) throw new Error('generation log 不存在');
  const relativeLogPath = toLogRelativePath(projectRoot, resolved);
  return sanitizeGenerationLog(safeReadJson(resolved), relativeLogPath);
}

module.exports = {
  LOG_SCHEMA_VERSION,
  buildGenerationLogRecord,
  defaultLogPath,
  saveGenerationLog,
  writeGenerationLog,
  listGenerationLogs,
  readGenerationLog,
  sanitizeGenerationLog,
};
