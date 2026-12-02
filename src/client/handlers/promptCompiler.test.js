// @covers ../services/promptCompiler.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  compileImageInput,
  compileVideoInput,
  extractAssetRefs,
} = require('../services/promptCompiler');
const { saveGenerationLog } = require('../services/generationLog');

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

describe('prompt compiler', () => {
  let projectPath;

  beforeEach(() => {
    projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'videoindustry-prompt-'));
    writeJson(path.join(projectPath, 'settings.json'), {
      style_prompt: '真人写实，冷色调',
      era: '现代',
      location: '中国北方乡村',
      aspect_ratio: '16:9',
      language: 'zh-CN',
    });
    writeJson(path.join(projectPath, 'assets/characters/li_lei.json'), {
      id: 'li_lei',
      name: '李雷',
      type: 'character',
      description: '30岁男性，沉着坚定',
      image_prompt: '短发男性，银色夹克，坚定眼神',
      reference_image: 'assets/characters/li_lei.png',
    });
    writeJson(path.join(projectPath, 'assets/locations/mars_base.json'), {
      id: 'mars_base',
      name: '火星基地',
      type: 'location',
      description: '银白色圆顶建筑群',
      image_prompt: '红色沙地上的未来基地',
      reference_image: 'assets/locations/mars_base.png',
    });
    writeJson(path.join(projectPath, 'scenes/chapter_001/shot_001.json'), {
      image_prompt: '中景，[李雷]站在[asset:mars_base]门口，清晨光线',
      video_prompt: '镜头缓慢推进，[李雷]轻微呼吸，尘土飘扬',
      reference_images: ['scenes/chapter_001/manual_ref.png'],
      first_frame: 'scenes/chapter_001/shot_001.png',
      duration: 5,
      ratio: '9:16',
      resolution: '1080p',
      shot_size: '中景',
      camera_motion: '缓慢推进',
      mood: '克制、坚定',
    });
  });

  it('extracts asset references by display name and stable id', () => {
    expect(extractAssetRefs('清晨，[李雷]在[asset:mars_base]外')).toEqual([
      { syntax: '[李雷]', kind: 'name', value: '李雷' },
      { syntax: '[asset:mars_base]', kind: 'id', value: 'mars_base' },
    ]);
  });

  it('compiles image input from settings, timeline item, shot prompt and referenced assets', () => {
    const compiled = compileImageInput({
      projectPath,
      timelineItem: {
        type: 'shot',
        description: '5秒 | 生成图片 | [李雷]来到[火星基地]',
        prompt_path: 'scenes/chapter_001/shot_001.json',
      },
    });

    expect(compiled.compilerVersion).toBe('prompt-compiler/v1');
    expect(compiled.timelineItem.description).toContain('生成图片');
    expect(compiled.input.aspectRatio).toBe('9:16');
    expect(compiled.input.prompt).toContain('全局风格：真人写实，冷色调');
    expect(compiled.input.prompt).toContain('资产「李雷」(character:li_lei)');
    expect(compiled.input.prompt).toContain('资产「火星基地」(location:mars_base)');
    expect(compiled.input.prompt).toContain('镜头运动：缓慢推进');
    expect(compiled.input.referenceImages).toEqual([
      'scenes/chapter_001/manual_ref.png',
      'assets/characters/li_lei.png',
      'assets/locations/mars_base.png',
    ]);
    expect(compiled.referencedAssets.map((asset) => asset.id)).toEqual(['li_lei', 'mars_base']);
  });

  it('saves reproducible generation log with compiled prompt context', () => {
    const compiled = compileVideoInput({
      projectPath,
      timelineItem: {
        type: 'shot',
        description: '5秒 | 生成视频 | [李雷]站立',
        prompt_path: 'scenes/chapter_001/shot_001.json',
      },
    });
    const providerInput = {
      ...compiled.input,
      outputPath: path.join(projectPath, 'scenes/chapter_001/shot_001.mp4'),
    };

    const record = saveGenerationLog(projectPath, {
      compiled,
      providerInput,
      providerOutput: { provider: 'test-video', taskId: 'task_001', videoUrl: 'https://example.invalid/video.mp4' },
      outputPath: providerInput.outputPath,
      generatedAt: '2026-05-27T00:00:00.000Z',
      source: 'test',
    });

    expect(record.log_path).toMatch(new RegExp('^\\.videoindustry/logs/generation/.+\\.json$'));
    const saved = JSON.parse(fs.readFileSync(path.join(projectPath, record.log_path), 'utf-8'));
    expect(saved).toMatchObject({
      schema_version: 'generation-log/v1',
      generated_at: '2026-05-27T00:00:00.000Z',
      compiler_version: 'prompt-compiler/v1',
      prompt_path: 'scenes/chapter_001/shot_001.json',
      output_path: 'scenes/chapter_001/shot_001.mp4',
      provider_prompt: expect.stringContaining('视频提示词：镜头缓慢推进'),
      ratio: '9:16',
      resolution: '1080p',
      duration: 5,
      provider: 'test-video',
      provider_task_id: 'task_001',
    });
    expect(saved.settings.style_prompt).toBe('真人写实，冷色调');
    expect(saved.referenced_assets.map((asset) => asset.id)).toEqual(['li_lei', 'mars_base']);
    expect(saved.referenceImages).toEqual([
      'scenes/chapter_001/manual_ref.png',
      'assets/characters/li_lei.png',
      'assets/locations/mars_base.png',
    ]);
  });

  it('compiles video input with first frame, duration and resolution', () => {
    const compiled = compileVideoInput({
      projectPath,
      timelineItem: {
        type: 'shot',
        description: '5秒 | 生成视频 | [李雷]站立',
        prompt_path: 'scenes/chapter_001/shot_001.json',
      },
    });

    expect(compiled.input.prompt).toContain('视频提示词：镜头缓慢推进');
    expect(compiled.input.firstFrame).toBe('scenes/chapter_001/shot_001.png');
    expect(compiled.input.duration).toBe(5);
    expect(compiled.input.ratio).toBe('9:16');
    expect(compiled.input.resolution).toBe('1080p');
  });

  it('rejects unresolved asset references before provider invocation', () => {
    writeJson(path.join(projectPath, 'scenes/chapter_001/shot_002.json'), {
      image_prompt: '[不存在角色]在房间里',
    });

    expect(() => compileImageInput({
      projectPath,
      timelineItem: { prompt_path: 'scenes/chapter_001/shot_002.json' },
    })).toThrow('存在未解析的资产引用: [不存在角色]');
  });

  it('requires prompt_path for generated shots', () => {
    expect(() => compileImageInput({ projectPath, timelineItem: { description: '生成图片' } })).toThrow('生成型镜头缺少 prompt_path');
  });
});
