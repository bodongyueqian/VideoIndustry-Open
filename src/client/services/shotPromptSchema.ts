// @arch docs/src/client/架构设计.md
// @doc docs/product/数据结构设计.md
// @test handlers/shot-prompt-schema.test.js

export type StructuredShotPrompt = {
  image_prompt?: string
  video_prompt?: string
  prompt?: string
  reference_images?: string[]
  referenceImages?: string[]
  first_frame?: string
  firstFrame?: string
  duration?: number | string
  ratio?: string
  aspect_ratio?: string
  aspectRatio?: string
  resolution?: string
  size?: string
  model?: string
  generate_audio?: boolean
  shot_size?: string
  camera_angle?: string
  camera_motion?: string | string[]
  subject_action?: string
  scene_action?: string
  transition?: string
  mood?: string
  continuity_notes?: string | string[]
}

export const structuredShotLanguageFields = [
  'shot_size',
  'camera_angle',
  'camera_motion',
  'subject_action',
  'scene_action',
  'transition',
  'mood',
  'continuity_notes',
] as const

export type StructuredShotLanguageField = typeof structuredShotLanguageFields[number]

export type ShotPromptValidationIssue = {
  path: string
  message: string
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function validateOptionalString(data: Record<string, unknown>, key: string, issues: ShotPromptValidationIssue[]): void {
  if (data[key] !== undefined && typeof data[key] !== 'string') {
    issues.push({ path: key, message: `${key} 必须是字符串` })
  }
}

function validateOptionalStringOrStringArray(data: Record<string, unknown>, key: string, issues: ShotPromptValidationIssue[]): void {
  if (data[key] === undefined) return
  if (typeof data[key] === 'string') return
  if (isStringArray(data[key])) return
  issues.push({ path: key, message: `${key} 必须是字符串或字符串数组` })
}

function validateOptionalStringArray(data: Record<string, unknown>, key: string, issues: ShotPromptValidationIssue[]): void {
  if (data[key] !== undefined && !isStringArray(data[key])) {
    issues.push({ path: key, message: `${key} 必须是字符串数组` })
  }
}

function validateOptionalNumberLike(data: Record<string, unknown>, key: string, issues: ShotPromptValidationIssue[]): void {
  const value = data[key]
  if (value === undefined) return
  if (typeof value === 'number' && Number.isFinite(value)) return
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return
  issues.push({ path: key, message: `${key} 必须是数字或数字字符串` })
}

export function validateShotPromptSchema(value: unknown): ShotPromptValidationIssue[] {
  const issues: ShotPromptValidationIssue[] = []
  if (!isPlainObject(value)) return [{ path: '$', message: 'shot prompt 必须是 JSON 对象' }]

  for (const key of [
    'image_prompt',
    'video_prompt',
    'prompt',
    'first_frame',
    'firstFrame',
    'ratio',
    'aspect_ratio',
    'aspectRatio',
    'resolution',
    'size',
    'model',
    'shot_size',
    'camera_angle',
    'subject_action',
    'scene_action',
    'transition',
    'mood',
  ]) {
    validateOptionalString(value, key, issues)
  }

  validateOptionalStringOrStringArray(value, 'camera_motion', issues)
  validateOptionalStringOrStringArray(value, 'continuity_notes', issues)
  validateOptionalStringArray(value, 'reference_images', issues)
  validateOptionalStringArray(value, 'referenceImages', issues)
  validateOptionalNumberLike(value, 'duration', issues)

  if (value.generate_audio !== undefined && typeof value.generate_audio !== 'boolean') {
    issues.push({ path: 'generate_audio', message: 'generate_audio 必须是布尔值' })
  }

  const hasPrompt = ['image_prompt', 'video_prompt', 'prompt'].some((key) => isNonEmptyString(value[key]))
  const hasStructuredLanguage = structuredShotLanguageFields.some((key) => {
    const fieldValue = value[key]
    return isNonEmptyString(fieldValue) || (isStringArray(fieldValue) && fieldValue.some(isNonEmptyString))
  })

  if (!hasPrompt && !hasStructuredLanguage) {
    issues.push({ path: '$', message: 'shot prompt 至少需要 image_prompt、video_prompt、prompt 或一个结构化镜头语言字段' })
  }

  return issues
}

export function buildStructuredShotLanguagePrompt(prompt: Record<string, unknown>): string {
  const lines: string[] = []
  const labels: Record<StructuredShotLanguageField, string> = {
    shot_size: '景别',
    camera_angle: '机位',
    camera_motion: '镜头运动',
    subject_action: '主体动作',
    scene_action: '环境动作',
    transition: '转场',
    mood: '情绪',
    continuity_notes: '连续性',
  }

  for (const key of structuredShotLanguageFields) {
    const value = prompt[key]
    if (typeof value === 'string' && value.trim()) lines.push(`${labels[key]}：${value.trim()}`)
    if (Array.isArray(value)) {
      const joined = value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).join('；')
      if (joined) lines.push(`${labels[key]}：${joined}`)
    }
  }

  return lines.join('\n')
}
