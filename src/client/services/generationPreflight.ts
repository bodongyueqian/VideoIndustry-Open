// @arch docs/src/client/架构设计.md
// @doc docs/product/数据结构设计.md
// @test handlers/project-cli.test.js

import fs from 'node:fs'
import path from 'node:path'

const {
  compilePromptInput,
  resolveInsideProject,
} = require('./promptCompiler') as {
  compilePromptInput: (options: Record<string, unknown>) => {
    compilerVersion: string
    kind: GenerationKind
    projectPath: string
    promptPath: string
    resolvedPromptPath: string
    settings: JsonObject
    shot: JsonObject
    input: Record<string, unknown>
    referencedAssets: Array<{ id?: string; name?: string; type?: string; path?: string; reference_image?: string }>
    unresolvedRefs: Array<{ syntax?: string }>
  }
  resolveInsideProject: (projectPath: string, targetPath: string, label: string) => string
}

type JsonObject = Record<string, unknown>
type GenerationKind = 'image' | 'video'

export type GenerationIssue = {
  level: 'error' | 'warning'
  code: string
  message: string
  path?: string
}

export type PreflightOptions = {
  projectPath: string
  promptPath?: string
  timelineItem?: JsonObject
  kind: GenerationKind
  outputPath?: string
  allowGenerateFirstFrame?: boolean
}

export type GenerationPreflight = {
  projectPath: string
  promptPath: string
  resolvedPromptPath: string
  shot: JsonObject
  settings: JsonObject
  issues: GenerationIssue[]
  prompt: string
  referenceImages: string[]
  firstFrame?: string
  ratio?: string
  resolution?: string
  duration?: number
  input: Record<string, unknown>
  compilerVersion?: string
  referencedAssets?: Array<{ id?: string; name?: string; type?: string; path?: string; reference_image?: string }>
}

const REMOTE_OR_DATA_URI_RE = /^(https?:\/\/|data:|asset:\/\/)/i

function isRemoteOrDataUri(value: string): boolean {
  return REMOTE_OR_DATA_URI_RE.test(value)
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value)
  return undefined
}

function normalizeRelPath(targetPath: string): string {
  return targetPath.split(path.sep).join(path.posix.sep)
}

function readJsonIfExists(filePath: string, fallback: JsonObject = {}): JsonObject {
  if (!fs.existsSync(filePath)) return fallback
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as JsonObject
}

function toProjectRelative(projectPath: string, targetPath: string): string {
  if (isRemoteOrDataUri(targetPath)) return targetPath
  return normalizeRelPath(path.relative(path.resolve(projectPath), path.resolve(targetPath)))
}

function asStringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []
}

function unique(items: string[]): string[] {
  return [...new Set(items.filter((item) => item.trim().length > 0))]
}

function promptPathFrom(options: PreflightOptions): string | undefined {
  return asString(options.promptPath) || asString(options.timelineItem?.prompt_path) || asString(options.timelineItem?.promptPath)
}

function issueFromCompilerError(error: unknown, promptPath?: string): GenerationIssue {
  const message = error instanceof Error ? error.message : String(error)
  if (message.includes('缺少 prompt_path')) return { level: 'error', code: 'missing_prompt_path', message }
  if (message.includes('prompt 文件不存在')) return { level: 'error', code: 'missing_prompt_file', message, path: promptPath }
  if (message.includes('未解析的资产引用')) return { level: 'error', code: 'missing_asset', message, path: promptPath }
  if (message.includes('必须在项目目录内')) return { level: 'error', code: 'path_outside_project', message, path: promptPath }
  return { level: 'error', code: 'prompt_compile_failed', message, path: promptPath }
}

function assertLocalFileExists(projectPath: string, reference: string, label: string): GenerationIssue | undefined {
  if (isRemoteOrDataUri(reference)) return undefined
  const resolved = resolveInsideProject(projectPath, reference, label)
  if (!fs.existsSync(resolved)) {
    return { level: 'error', code: 'missing_media', message: `${label}不存在: ${reference}`, path: reference }
  }
  return undefined
}

function referenceImagesFromShotAndAssets(shot: JsonObject, referencedAssets: GenerationPreflight['referencedAssets']): string[] {
  return unique([
    ...asStringList(shot.reference_images),
    ...asStringList(shot.referenceImages),
    ...((referencedAssets || []).map((asset) => asString(asset.reference_image)).filter((item): item is string => Boolean(item))),
  ])
}

function emptyPreflight(projectRoot: string, options: PreflightOptions, issue: GenerationIssue): GenerationPreflight {
  return {
    projectPath: projectRoot,
    promptPath: promptPathFrom(options) || '',
    resolvedPromptPath: '',
    shot: {},
    settings: readJsonIfExists(path.join(projectRoot, 'settings.json'), {}),
    issues: [issue],
    prompt: asString(options.timelineItem?.description) || '',
    referenceImages: [],
    input: {},
  }
}

export function preflightGeneration(options: PreflightOptions): GenerationPreflight {
  const projectRoot = path.resolve(options.projectPath)
  const timelineItem = {
    ...(options.timelineItem || {}),
    ...(options.promptPath ? { prompt_path: options.promptPath } : {}),
  }
  const promptPath = promptPathFrom({ ...options, timelineItem })

  let compiled: ReturnType<typeof compilePromptInput>
  try {
    compiled = compilePromptInput({
      projectPath: projectRoot,
      timelineItem,
      kind: options.kind,
      absolutePaths: false,
      strictAssets: false,
    })
  } catch (error) {
    return emptyPreflight(projectRoot, options, issueFromCompilerError(error, promptPath))
  }

  const issues: GenerationIssue[] = []
  const shot = compiled.shot || {}
  const settings = compiled.settings || {}
  const input = compiled.input || {}
  const prompt = asString(input.prompt) || ''

  if (!prompt.trim()) {
    issues.push({ level: 'error', code: 'missing_prompt', message: 'prompt compiler 输出为空：请补充 image_prompt、video_prompt、prompt 或结构化镜头语言字段', path: compiled.promptPath })
  }

  for (const ref of compiled.unresolvedRefs || []) {
    const syntax = ref.syntax || '未知引用'
    issues.push({ level: 'error', code: 'missing_asset', message: `资产引用不存在: ${syntax}`, path: compiled.promptPath })
  }

  const localReferenceSources = referenceImagesFromShotAndAssets(shot, compiled.referencedAssets)
  for (const reference of localReferenceSources) {
    const asset = compiled.referencedAssets?.find((item) => item.reference_image === reference)
    const label = asset?.id ? `资产 ${asset.id} 的参考图` : '参考图'
    const issue = assertLocalFileExists(projectRoot, reference, label)
    if (issue) issues.push(issue)
  }

  const settingsRatio = asString(settings.aspect_ratio) || asString(settings.aspectRatio)
  const shotRatio = asString(shot.ratio) || asString(shot.aspect_ratio) || asString(shot.aspectRatio)
  if (settingsRatio && shotRatio && settingsRatio !== shotRatio) {
    issues.push({
      level: 'warning',
      code: 'ratio_conflict',
      message: `全局 aspect_ratio(${settingsRatio}) 与镜头 ratio(${shotRatio}) 不一致`,
      path: compiled.promptPath,
    })
  }

  const firstFrameRel = asString(shot.first_frame) || asString(shot.firstFrame)
  let firstFrame = asString(input.firstFrame)
  if (options.kind === 'video') {
    if (firstFrameRel) {
      const issue = assertLocalFileExists(projectRoot, firstFrameRel, '视频首帧')
      if (issue) issues.push(issue)
      firstFrame = isRemoteOrDataUri(firstFrameRel) ? firstFrameRel : toProjectRelative(projectRoot, resolveInsideProject(projectRoot, firstFrameRel, '视频首帧'))
    } else if (options.allowGenerateFirstFrame) {
      issues.push({ level: 'warning', code: 'need_first_frame', message: '视频缺少 first_frame，需要先生成首帧', path: compiled.promptPath })
      firstFrame = undefined
    } else {
      issues.push({ level: 'error', code: 'missing_first_frame', message: '视频生成缺少 first_frame，请先生成首帧或允许自动生成首帧', path: compiled.promptPath })
      firstFrame = undefined
    }
  }

  return {
    projectPath: projectRoot,
    promptPath: compiled.promptPath,
    resolvedPromptPath: compiled.resolvedPromptPath,
    shot,
    settings,
    issues,
    prompt,
    referenceImages: asStringList(input.referenceImages),
    firstFrame,
    ratio: asString(input.ratio) || asString(input.aspectRatio),
    resolution: asString(input.resolution),
    duration: asNumber(input.duration),
    input,
    compilerVersion: compiled.compilerVersion,
    referencedAssets: compiled.referencedAssets,
  }
}

export function assertNoPreflightErrors(preflight: GenerationPreflight): void {
  const errors = preflight.issues.filter((issue) => issue.level === 'error')
  if (errors.length > 0) throw new Error(errors.map((issue) => issue.message).join('；'))
}

export { resolveInsideProject }
