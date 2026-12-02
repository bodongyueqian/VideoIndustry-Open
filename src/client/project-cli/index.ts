// @arch docs/src/client/架构设计.md
// @doc docs/product/features/external-resource-generation.md
// @test handlers/project-cli.test.js
import fs from 'node:fs'
import path from 'node:path'
import { checkProjectContinuity } from '../services/continuityChecker'
import { preflightGeneration, resolveInsideProject } from '../services/generationPreflight'

export { resolveInsideProject }

/** Local validation only. This CLI never loads model credentials or calls a generation service. */
export async function runProjectCli(argv: string[]) {
  try {
    const [command = 'help', ...args] = argv
    const options: Record<string, string> = {}
    for (let i = 0; i < args.length; i += 2) {
      if (!args[i].startsWith('--') || !args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`参数缺少值: ${args[i]}`)
      options[args[i].slice(2)] = args[i + 1]
    }
    if (command === 'help' || command === '--help') return { success: true, data: {
      commands: [
        'check-continuity --project <directory> [--chapter <id>]',
        'check-generation --project <directory> --prompt-path <relative.json> --kind <image|video> [--output <relative path>]',
      ],
      message: '仅校验本地项目；图片、视频、音频由外部 Agent 调用百炼 CLI 等工具生成。',
    } }
    const allowed = command === 'check-continuity' ? ['project', 'chapter'] : ['project', 'prompt-path', 'kind', 'output']
    for (const key of Object.keys(options)) if (!allowed.includes(key)) throw new Error(`不支持的参数: --${key}`)
    if (!options.project) throw new Error('缺少 --project')
    const projectPath = path.resolve(options.project)
    if (!fs.existsSync(projectPath) || !fs.statSync(projectPath).isDirectory()) throw new Error('项目目录不存在')
    if (command === 'check-continuity') return { success: true, data: checkProjectContinuity({ projectPath, chapterId: options.chapter }) }
    if (command === 'check-generation') {
      if (!options['prompt-path']) throw new Error('缺少 --prompt-path')
      if (options.kind !== 'image' && options.kind !== 'video') throw new Error('--kind 必须是 image 或 video')
      if (options.output) {
        if (/^(https?:|data:|asset:)/i.test(options.output) || path.isAbsolute(options.output)) throw new Error('--output 必须是项目内相对路径')
        resolveInsideProject(projectPath, options.output, 'output')
      }
      const data = preflightGeneration({
        projectPath,
        promptPath: options['prompt-path'],
        timelineItem: { prompt_path: options['prompt-path'] },
        kind: options.kind,
        outputPath: options.output,
      })
      return { success: !data.issues.some(issue => issue.level === 'error'), data }
    }
    throw new Error(`不支持的命令: ${command}`)
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) }
  }
}

if (require.main === module) {
  runProjectCli(process.argv.slice(2)).then(result => {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    process.exitCode = result.success ? 0 : 1
  })
}
