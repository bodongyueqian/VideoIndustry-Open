// @arch docs/src/client/架构设计.md
// @doc docs/product/数据结构设计.md
// @test handlers/continuityChecker.test.js

import fs from 'node:fs'
import path from 'node:path'

const {
  extractAssetRefs,
  loadProjectAssets,
  resolveInsideProject,
} = require('./promptCompiler') as {
  extractAssetRefs: (text: string) => Array<{ syntax: string; kind: 'id' | 'name'; value: string }>
  loadProjectAssets: (projectPath: string) => {
    assets: ProjectAsset[]
    byId: Map<string, ProjectAsset>
    byName: Map<string, ProjectAsset>
  }
  resolveInsideProject: (projectPath: string, targetPath: string, label: string) => string
}

export const CONTINUITY_CHECKER_VERSION = 'continuity-checker/v1'

type JsonObject = Record<string, unknown>
type AssetType = 'character' | 'location' | 'prop' | string

export type ProjectAsset = JsonObject & {
  id: string
  name: string
  type?: AssetType
  path?: string
}

export type ContinuityIssue = {
  level: 'error' | 'warning' | 'info'
  code: string
  message: string
  chapterId?: string
  shotId?: string
  shotIndex?: number
  path?: string
  relatedPath?: string
  suggestion?: string
  evidence?: JsonObject
}

export type ContinuityShot = {
  id: string
  chapterId: string
  chapterTitle: string
  index: number
  timelineItem: JsonObject
  promptPath?: string
  promptResolvedPath?: string
  filePath?: string
  description: string
  shot: JsonObject
  texts: string[]
  referencedAssets: ProjectAsset[]
  referencedAssetIds: string[]
  unresolvedRefs: Array<{ syntax: string; kind: string; value: string }>
  characters: ProjectAsset[]
  locations: ProjectAsset[]
  props: ProjectAsset[]
  continuityNotes: string[]
  subjectAction?: string
  sceneAction?: string
  mood?: string
  timeOfDay?: string
  propStates: Record<string, string>
}

export type ContinuityCheckResult = {
  checkerVersion: string
  projectPath: string
  checkedAt: string
  issues: ContinuityIssue[]
  totals: {
    chapters: number
    shots: number
    errors: number
    warnings: number
    infos: number
  }
  chapters: Array<{
    chapterId: string
    title: string
    shots: ContinuityShot[]
  }>
}

export type ContinuityCheckOptions = {
  projectPath: string
  chapterId?: string
}

const CHARACTER_TYPES = new Set(['character', 'characters', '角色'])
const LOCATION_TYPES = new Set(['location', 'locations', '地点', 'scene'])
const PROP_TYPES = new Set(['prop', 'props', '道具'])
const REMOTE_OR_DATA_URI_RE = /^(https?:\/\/|data:|asset:\/\/)/i

const TIME_PATTERNS: Array<[string, RegExp]> = [
  ['dawn', /(凌晨|黎明|拂晓|破晓|清晨|早晨|晨光|日出|dawn|sunrise|morning)/i],
  ['day', /(白天|日间|正午|午后|阳光|daylight|daytime|noon|afternoon)/i],
  ['dusk', /(黄昏|傍晚|夕阳|日落|dusk|sunset|evening)/i],
  ['night', /(夜晚|深夜|黑夜|月光|夜色|night|midnight|moonlight)/i],
]

const PROP_STATE_PATTERNS: Array<[string, RegExp]> = [
  ['broken', /(破碎|碎裂|损坏|断裂|坏掉|broken|shattered|damaged)/i],
  ['intact', /(完整|完好|未损坏|intact|undamaged)/i],
  ['unlit', /(熄灭|暗淡|不发光|unlit|dark)/i],
  ['lit', /(?<!不)发光|点亮|亮起|闪烁|lit|glowing|shining/i],
  ['open', /(打开|开启|展开|open|opened)/i],
  ['closed', /(关闭|合上|收起|closed|shut)/i],
  ['held', /(拿着|握着|手持|举起|holding|held|carrying)/i],
  ['placed', /(放在|摆在|置于|位于|placed|on the|lying)/i],
]

const OPPOSITES: Record<string, string[]> = {
  dawn: ['night'],
  day: ['night'],
  night: ['dawn', 'day'],
  broken: ['intact'],
  intact: ['broken'],
  lit: ['unlit'],
  unlit: ['lit'],
  open: ['closed'],
  closed: ['open'],
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function asStringArray(value: unknown): string[] {
  if (typeof value === 'string' && value.trim()) return [value.trim()]
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim())
  return []
}

function normalizeRelPath(targetPath: string): string {
  return targetPath.split(path.sep).join(path.posix.sep)
}

function readJsonIfExists(filePath: string): JsonObject | undefined {
  if (!fs.existsSync(filePath)) return undefined
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as JsonObject
}

function readTextIfExists(filePath: string): string {
  if (!fs.existsSync(filePath)) return ''
  return fs.readFileSync(filePath, 'utf-8')
}

function isRemoteOrDataUri(value: string): boolean {
  return REMOTE_OR_DATA_URI_RE.test(value)
}

function toProjectRelative(projectPath: string, targetPath: string): string {
  if (isRemoteOrDataUri(targetPath)) return targetPath
  const projectRoot = path.resolve(projectPath)
  const resolved = path.resolve(targetPath)
  const relative = path.relative(projectRoot, resolved)
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return targetPath
  return normalizeRelPath(relative)
}

function listChapterFiles(projectPath: string): string[] {
  const chaptersDir = path.join(projectPath, 'chapters')
  if (!fs.existsSync(chaptersDir)) return []
  return fs.readdirSync(chaptersDir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => path.join(chaptersDir, file))
    .sort()
}

function chapterGoalText(projectPath: string, chapter: JsonObject, chapterId: string): string {
  const fields = [
    asString(chapter.summary),
    asString(chapter.goal),
    asString(chapter.story_goal),
    asString(chapter.storyGoal),
    asString(chapter.director_notes),
    asString(chapter.directorNotes),
  ].filter(Boolean) as string[]
  const contentPath = asString(chapter.content_path) || `chapters/${chapterId}.md`
  try {
    const resolved = resolveInsideProject(projectPath, contentPath, 'content_path')
    fields.push(readTextIfExists(resolved))
  } catch {
    // path safety issues belong to schema validation; checker keeps running.
  }
  return fields.join('\n')
}

function assetType(asset: ProjectAsset): string {
  return String(asset.type || '').toLowerCase()
}

function isType(asset: ProjectAsset, allowed: Set<string>, fallbackDir?: string): boolean {
  const type = assetType(asset)
  if (allowed.has(type)) return true
  if (fallbackDir && typeof asset.path === 'string') return asset.path.includes(`/assets/${fallbackDir}/`) || asset.path.startsWith(`assets/${fallbackDir}/`)
  return false
}

function resolveRefs(texts: string[], assets: ReturnType<typeof loadProjectAssets>) {
  const referencedAssets: ProjectAsset[] = []
  const unresolvedRefs: Array<{ syntax: string; kind: string; value: string }> = []
  const seen = new Set<string>()

  for (const text of texts) {
    for (const ref of extractAssetRefs(text)) {
      const asset = ref.kind === 'id' ? assets.byId.get(ref.value) : assets.byName.get(ref.value)
      if (!asset) {
        unresolvedRefs.push(ref)
        continue
      }
      if (!seen.has(asset.id)) {
        seen.add(asset.id)
        referencedAssets.push(asset)
      }
    }
  }

  return { referencedAssets, unresolvedRefs }
}

function inferTimeOfDay(text: string): string | undefined {
  for (const [label, pattern] of TIME_PATTERNS) {
    if (pattern.test(text)) return label
  }
  return undefined
}

function inferPropStates(prop: ProjectAsset, text: string): string[] {
  const nameTokens = [prop.name, prop.id].filter(Boolean).map((item) => String(item).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const mentionsProp = nameTokens.some((token) => new RegExp(token, 'i').test(text))
  if (!mentionsProp) return []
  return PROP_STATE_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([state]) => state)
}

function sharesAnyToken(a: string, b: string): boolean {
  const normalize = (value: string) => value
    .toLowerCase()
    .replace(/[\p{P}\p{S}\s]+/gu, ' ')
    .split(' ')
    .filter((token) => token.length >= 2)
  const aTokens = new Set(normalize(a))
  for (const token of normalize(b)) {
    if (aTokens.has(token)) return true
  }
  return false
}

function hasNarrativeAnchor(shot: ContinuityShot, chapterGoal: string): boolean {
  if (!chapterGoal.trim()) return true
  const assetAnchored = shot.referencedAssets.some((asset) => chapterGoal.includes(asset.name) || chapterGoal.includes(asset.id))
  if (assetAnchored) return true
  const text = shot.texts.join('\n')
  return sharesAnyToken(text, chapterGoal)
}

function uniqueIssues(issues: ContinuityIssue[]): ContinuityIssue[] {
  return issues.filter((issue, index, all) => {
    const key = `${issue.level}:${issue.code}:${issue.chapterId || ''}:${issue.shotIndex ?? ''}:${issue.path || ''}:${issue.message}`
    return all.findIndex((candidate) => `${candidate.level}:${candidate.code}:${candidate.chapterId || ''}:${candidate.shotIndex ?? ''}:${candidate.path || ''}:${candidate.message}` === key) === index
  })
}

function collectShot(projectRoot: string, chapterId: string, chapterTitle: string, item: JsonObject, index: number, assets: ReturnType<typeof loadProjectAssets>): { shot: ContinuityShot; issues: ContinuityIssue[] } {
  const issues: ContinuityIssue[] = []
  const promptPath = asString(item.prompt_path) || asString(item.promptPath)
  let promptResolvedPath: string | undefined
  let shotJson: JsonObject = {}

  if (!promptPath) {
    issues.push({
      level: 'error',
      code: 'missing_prompt_path',
      message: '生成型镜头缺少 prompt_path，无法进行结构化连续性校验',
      chapterId,
      shotIndex: index,
      suggestion: '为生成型 timeline item 添加 prompt_path 并指向 scenes/<chapter>/shot_*.json。',
    })
  } else {
    try {
      promptResolvedPath = resolveInsideProject(projectRoot, promptPath, 'prompt_path')
      const read = readJsonIfExists(promptResolvedPath)
      if (!read) {
        issues.push({ level: 'error', code: 'missing_prompt_file', message: `prompt 文件不存在: ${promptPath}`, chapterId, shotIndex: index, path: promptPath })
      } else {
        shotJson = read
      }
    } catch (error) {
      issues.push({ level: 'error', code: 'path_outside_project', message: error instanceof Error ? error.message : String(error), chapterId, shotIndex: index, path: promptPath })
    }
  }

  const texts = [
    asString(item.description),
    asString(shotJson.image_prompt),
    asString(shotJson.video_prompt),
    asString(shotJson.prompt),
    asString(shotJson.subject_action),
    asString(shotJson.scene_action),
    asString(shotJson.mood),
    ...asStringArray(shotJson.continuity_notes),
  ].filter(Boolean) as string[]
  const resolved = resolveRefs(texts, assets)
  const characters = resolved.referencedAssets.filter((asset) => isType(asset, CHARACTER_TYPES, 'characters'))
  const locations = resolved.referencedAssets.filter((asset) => isType(asset, LOCATION_TYPES, 'locations'))
  const props = resolved.referencedAssets.filter((asset) => isType(asset, PROP_TYPES, 'props'))
  const allText = texts.join('\n')
  const propStates: Record<string, string> = {}
  for (const prop of props) {
    const states = inferPropStates(prop, allText)
    const continuityStates = inferPropStates(prop, asStringArray(shotJson.continuity_notes).join('\n'))
    if (states.length > 0) propStates[prop.id] = states[states.length - 1]
    if (continuityStates.length > 0) propStates[prop.id] = continuityStates[continuityStates.length - 1]
  }

  const shot: ContinuityShot = {
    id: asString(item.id) || `${chapterId}-${String(index + 1).padStart(3, '0')}`,
    chapterId,
    chapterTitle,
    index,
    timelineItem: item,
    promptPath,
    promptResolvedPath,
    filePath: asString(item.file_path) || asString(item.filePath),
    description: asString(item.description) || '',
    shot: shotJson,
    texts,
    referencedAssets: resolved.referencedAssets,
    referencedAssetIds: resolved.referencedAssets.map((asset) => asset.id),
    unresolvedRefs: resolved.unresolvedRefs,
    characters,
    locations,
    props,
    continuityNotes: asStringArray(shotJson.continuity_notes),
    subjectAction: asString(shotJson.subject_action),
    sceneAction: asString(shotJson.scene_action),
    mood: asString(shotJson.mood),
    timeOfDay: inferTimeOfDay(allText),
    propStates,
  }

  for (const ref of shot.unresolvedRefs) {
    issues.push({ level: 'error', code: 'unresolved_asset_ref', message: `资产引用不存在: ${ref.syntax}`, chapterId, shotId: shot.id, shotIndex: index, path: promptPath })
  }

  return { shot, issues }
}

function addShotCompletenessIssues(shot: ContinuityShot, issues: ContinuityIssue[], chapterGoal: string): void {
  const pathForIssue = shot.promptPath
  if (shot.referencedAssets.length === 0) {
    issues.push({
      level: 'warning',
      code: 'no_asset_refs',
      message: '镜头没有引用任何角色、地点或道具资产，可能降低一致性',
      chapterId: shot.chapterId,
      shotId: shot.id,
      shotIndex: shot.index,
      path: pathForIssue,
      suggestion: '在 image_prompt / video_prompt 中使用 [资产名] 或 [asset:id]。',
    })
  }
  if (shot.characters.length === 0 && /人|角色|主角|他|她|they|person|character/i.test(shot.texts.join('\n'))) {
    issues.push({ level: 'warning', code: 'missing_character_asset', message: '镜头描述出现人物但未引用角色资产', chapterId: shot.chapterId, shotId: shot.id, shotIndex: shot.index, path: pathForIssue })
  }
  if (shot.locations.length === 0) {
    issues.push({ level: 'warning', code: 'missing_location_asset', message: '镜头未引用地点资产，难以校验空间和昼夜连续性', chapterId: shot.chapterId, shotId: shot.id, shotIndex: shot.index, path: pathForIssue })
  }
  if (shot.continuityNotes.length === 0) {
    issues.push({ level: 'warning', code: 'missing_continuity_notes', message: '镜头缺少 continuity_notes，无法明确承接服装、道具、位置或动作', chapterId: shot.chapterId, shotId: shot.id, shotIndex: shot.index, path: pathForIssue })
  }
  if (!shot.subjectAction) {
    issues.push({ level: 'warning', code: 'missing_subject_action', message: '镜头缺少 subject_action，动作衔接校验依据不足', chapterId: shot.chapterId, shotId: shot.id, shotIndex: shot.index, path: pathForIssue })
  }
  if (!hasNarrativeAnchor(shot, chapterGoal)) {
    issues.push({
      level: 'warning',
      code: 'weak_story_goal_anchor',
      message: '镜头文本与章节摘要/正文缺少明显共享角色、地点、道具或关键词，可能脱离剧情目标',
      chapterId: shot.chapterId,
      shotId: shot.id,
      shotIndex: shot.index,
      path: pathForIssue,
    })
  }
}

function addAdjacentIssues(prev: ContinuityShot, current: ContinuityShot, issues: ContinuityIssue[]): void {
  const sharedCharacters = current.characters.filter((asset) => prev.characters.some((candidate) => candidate.id === asset.id))
  for (const character of sharedCharacters) {
    const continuityText = current.continuityNotes.join('\n')
    const assetDescription = [asString(character.description), asString(character.image_prompt), asString(character.imagePrompt)].filter(Boolean).join('\n')
    const clothingHints = assetDescription.match(/[^，。,.;；]*(服|衣|外套|宇航服|制服|coat|suit|jacket|dress)[^，。,.;；]*/ig) || []
    if (clothingHints.length > 0 && continuityText && !clothingHints.some((hint) => continuityText.includes(hint.trim()) || sharesAnyToken(continuityText, hint))) {
      issues.push({
        level: 'info',
        code: 'character_clothing_not_reaffirmed',
        message: `连续镜头中的角色「${character.name}」未在 continuity_notes 中明确延续服装`,
        chapterId: current.chapterId,
        shotId: current.id,
        shotIndex: current.index,
        path: current.promptPath,
        relatedPath: prev.promptPath,
        suggestion: `补充类似“延续上一镜头${character.name}的服装/外观”。`,
      })
    }
  }

  if (prev.timeOfDay && current.timeOfDay && OPPOSITES[prev.timeOfDay]?.includes(current.timeOfDay)) {
    const sharedLocation = current.locations.find((asset) => prev.locations.some((candidate) => candidate.id === asset.id))
    if (sharedLocation && current.continuityNotes.length === 0) {
      issues.push({
        level: 'warning',
        code: 'time_of_day_jump_without_note',
        message: `同一地点「${sharedLocation.name}」相邻镜头昼夜从 ${prev.timeOfDay} 跳到 ${current.timeOfDay}，但缺少连续性说明`,
        chapterId: current.chapterId,
        shotId: current.id,
        shotIndex: current.index,
        path: current.promptPath,
        relatedPath: prev.promptPath,
        suggestion: '如为省略时间，请在 continuity_notes 中说明时间跳切；否则统一昼夜描述。',
      })
    }
  }

  for (const [propId, state] of Object.entries(current.propStates)) {
    const prevState = prev.propStates[propId]
    if (prevState && OPPOSITES[prevState]?.includes(state)) {
      const prop = current.props.find((asset) => asset.id === propId) || prev.props.find((asset) => asset.id === propId)
      const transitionText = current.continuityNotes.concat(current.subjectAction || '', current.sceneAction || '').join('\n')
      if (!transitionText || !transitionText.includes(prop?.name || propId)) {
        issues.push({
          level: 'warning',
          code: 'prop_state_conflict',
          message: `道具「${prop?.name || propId}」状态从 ${prevState} 变为 ${state}，但缺少动作或连续性说明`,
          chapterId: current.chapterId,
          shotId: current.id,
          shotIndex: current.index,
          path: current.promptPath,
          relatedPath: prev.promptPath,
        })
      }
    }
  }

  if (prev.subjectAction && current.subjectAction) {
    const prevTail = prev.subjectAction.slice(-12)
    if (prevTail && !sharesAnyToken(prev.subjectAction, current.subjectAction) && current.continuityNotes.length === 0) {
      issues.push({
        level: 'info',
        code: 'action_continuity_unclear',
        message: '相邻镜头主体动作缺少明显承接关系',
        chapterId: current.chapterId,
        shotId: current.id,
        shotIndex: current.index,
        path: current.promptPath,
        relatedPath: prev.promptPath,
        suggestion: '在 continuity_notes 中说明上一镜头动作如何接到本镜头。',
        evidence: { previous_subject_action: prev.subjectAction, current_subject_action: current.subjectAction, previous_tail: prevTail },
      })
    }
  }
}

export function checkProjectContinuity(options: ContinuityCheckOptions): ContinuityCheckResult {
  if (!options?.projectPath) throw new Error('缺少 projectPath')
  const projectRoot = path.resolve(options.projectPath)
  if (!fs.existsSync(projectRoot) || !fs.statSync(projectRoot).isDirectory()) throw new Error(`项目目录不存在: ${options.projectPath}`)

  const assetIndex = loadProjectAssets(projectRoot)
  const issues: ContinuityIssue[] = []
  const chapters: ContinuityCheckResult['chapters'] = []

  for (const chapterPath of listChapterFiles(projectRoot)) {
    const chapter = readJsonIfExists(chapterPath) || {}
    const chapterId = asString(chapter.chapter_id) || path.basename(chapterPath, '.json')
    if (options.chapterId && chapterId !== options.chapterId) continue

    const title = asString(chapter.title) || chapterId
    const timeline = Array.isArray(chapter.timeline) ? chapter.timeline as JsonObject[] : []
    const goal = chapterGoalText(projectRoot, chapter, chapterId)
    const shots: ContinuityShot[] = []

    for (let index = 0; index < timeline.length; index += 1) {
      const item = timeline[index]
      if ((asString(item.type) || 'shot') !== 'shot') continue
      const collected = collectShot(projectRoot, chapterId, title, item, index, assetIndex)
      shots.push(collected.shot)
      issues.push(...collected.issues)
      addShotCompletenessIssues(collected.shot, issues, goal)
      const previous = shots[shots.length - 2]
      if (previous) addAdjacentIssues(previous, collected.shot, issues)
    }

    chapters.push({ chapterId, title, shots })
  }

  const deduped = uniqueIssues(issues)
  return {
    checkerVersion: CONTINUITY_CHECKER_VERSION,
    projectPath: projectRoot,
    checkedAt: new Date().toISOString(),
    issues: deduped,
    totals: {
      chapters: chapters.length,
      shots: chapters.reduce((sum, chapter) => sum + chapter.shots.length, 0),
      errors: deduped.filter((issue) => issue.level === 'error').length,
      warnings: deduped.filter((issue) => issue.level === 'warning').length,
      infos: deduped.filter((issue) => issue.level === 'info').length,
    },
    chapters,
  }
}

export { resolveInsideProject }
