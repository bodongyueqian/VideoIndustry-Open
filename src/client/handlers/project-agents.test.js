jest.mock('electron', () => ({ dialog: {} }));
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ensureProjectAgentsGuide, setCurrentProject, collectShotConstraints, loadProjectData } = require('./project');

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

describe('project AGENTS guide', () => {
  it('creates external tool instructions and local validation commands', () => {
    const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'videoindustry-project-'));
    const changed = ensureProjectAgentsGuide(projectPath);
    const content = fs.readFileSync(path.join(projectPath, 'AGENTS.md'), 'utf-8');

    expect(changed).toBe(true);
    expect(content).toContain('统一由 Agent 调用本机百炼 CLI');
    expect(content).toContain('bl image edit 的多个 --image');
    expect(content).toContain('check-generation');
    expect(content).toContain('check-continuity');
    expect(content).toContain('用户确认');
    expect(content).not.toContain('provider-cli');
    expect(ensureProjectAgentsGuide(projectPath)).toBe(false);
  });

  it('appends managed instructions without changing custom content', () => {
    const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'videoindustry-project-'));
    const guidePath = path.join(projectPath, 'AGENTS.md');
    fs.writeFileSync(guidePath, '# Existing Guide\n', 'utf-8');

    const changed = ensureProjectAgentsGuide(projectPath);
    const content = fs.readFileSync(guidePath, 'utf-8');

    expect(changed).toBe(true);
    expect(content).toContain('# Existing Guide');
    expect(content).toContain('node "');
    expect(content).toContain('check-generation');
  });
  it('upgrades legacy generated content and preserves custom instructions on both sides', () => {
    const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'videoindustry-guide-'));
    const guidePath = path.join(projectPath, 'AGENTS.md');
    fs.writeFileSync(guidePath, '# 我的说明\n\n## 生成图片和视频\n\nProvider 是 VideoIndustry 应用的全局能力，不属于本项目文件。\n旧 provider-cli 命令\n所有输入输出路径必须在当前项目目录内，并使用相对路径。生成成功后，把章节 timeline 的 `file_path` 指向生成出的图片或视频。\n\n## 用户约定\n保持角色名字。\n');
    expect(ensureProjectAgentsGuide(projectPath)).toBe(true);
    const content = fs.readFileSync(guidePath, 'utf8');
    expect(content).toContain('# 我的说明');
    expect(content).toContain('## 用户约定\n保持角色名字。');
    expect(content).not.toContain('旧 provider-cli 命令');
    expect(ensureProjectAgentsGuide(projectPath)).toBe(false);
  });

  it('updates only the managed block on subsequent opens', () => {
    const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'videoindustry-guide-'));
    const guidePath = path.join(projectPath, 'AGENTS.md');
    ensureProjectAgentsGuide(projectPath);
    const generated = fs.readFileSync(guidePath, 'utf8');
    fs.writeFileSync(guidePath, '前置用户说明\n' + generated.replace('## 外部资源生成与本地协作', '## 旧标题') + '\n后置用户说明');
    expect(ensureProjectAgentsGuide(projectPath)).toBe(true);
    const content = fs.readFileSync(guidePath, 'utf8');
    expect(content).toContain('前置用户说明');
    expect(content).toContain('后置用户说明');
    expect(content.match(/videoindustry:external-resources:start/g)).toHaveLength(1);
  });

});

describe('project shot constraints', () => {
  it('summarizes prompt_path, structured shot language and preflight issues for UI', () => {
    const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'videoindustry-constraints-'));
    writeJson(path.join(projectPath, 'settings.json'), { aspect_ratio: '16:9' });
    writeJson(path.join(projectPath, 'chapters/chapter_001.json'), {
      chapter_id: 'chapter_001',
      title: '第一章',
      timeline: [
        {
          id: 'shot-1',
          type: 'shot',
          description: '李雷出场',
          prompt_path: 'scenes/chapter_001/shot_001.json',
          duration: 5,
        },
        {
          id: 'shot-2',
          type: 'shot',
          description: '缺少 prompt path 的生成镜头',
        },
      ],
    });
    writeJson(path.join(projectPath, 'scenes/chapter_001/shot_001.json'), {
      image_prompt: '[asset:missing]站在基地外',
      video_prompt: '镜头推进',
      shot_size: 'medium',
      camera_angle: 'eye_level',
      camera_motion: 'push_in',
      mood: '紧张',
      ratio: '9:16',
    });

    setCurrentProject(projectPath);
    const result = collectShotConstraints();

    expect(result.totals.shots).toBe(2);
    expect(result.totals.missingPromptPath).toBe(1);
    expect(result.constraints[0]).toMatchObject({
      chapterId: 'chapter_001',
      prompt_path: 'scenes/chapter_001/shot_001.json',
      structured: {
        shot_size: 'medium',
        camera_angle: 'eye_level',
        camera_motion: 'push_in',
        mood: '紧张',
      },
    });
    expect(result.constraints[0].issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'missing_asset' }),
      expect.objectContaining({ code: 'ratio_conflict' }),
      expect.objectContaining({ code: 'missing_structured_shot_language' }),
    ]));
    expect(result.constraints[1].issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'missing_prompt_path' }),
    ]));
  });
});

describe('project data loading', () => {
  it('exposes timeline media as visible assets', async () => {
    const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'videoindustry-project-data-'));
    writeJson(path.join(projectPath, 'settings.json'), { project_name: '媒体可见性', aspect_ratio: '16:9' });
    writeJson(path.join(projectPath, 'story.json'), {
      title: '媒体可见性',
      chapters: [{ id: 'chapter_001', title: '第一章' }],
    });
    writeJson(path.join(projectPath, 'chapters/chapter_001.json'), {
      id: 'chapter_001',
      title: '第一章',
      markdown_path: 'chapters/chapter_001.md',
      audio_tracks: [{ id: 'voice', type: 'narration', file_path: 'scenes/chapter_001/voice.wav', duration: 2 }],
      background_music: [{ file_path: 'scenes/chapter_001/bgm.ogg' }],
      timeline: [{
        id: 'shot_001',
        type: 'shot',
        description: '第一个镜头',
        prompt_path: 'scenes/chapter_001/shot_001.json',
        file_path: 'scenes/chapter_001/shot_001.mp4',
        duration: 5,
      }],
    });
    fs.mkdirSync(path.join(projectPath, 'chapters'), { recursive: true });
    fs.writeFileSync(path.join(projectPath, 'chapters/chapter_001.md'), '# 第一章', 'utf-8');
    writeJson(path.join(projectPath, 'scenes/chapter_001/shot_001.json'), {
      first_frame: 'scenes/chapter_001/shot_001.png',
    });
    fs.writeFileSync(path.join(projectPath, 'scenes/chapter_001/shot_001.png'), Buffer.from('png'));
    fs.writeFileSync(path.join(projectPath, 'scenes/chapter_001/shot_001.mp4'), Buffer.from('mp4'));
    fs.writeFileSync(path.join(projectPath, 'scenes/chapter_001/voice.wav'), Buffer.from('wav'));
    fs.writeFileSync(path.join(projectPath, 'scenes/chapter_001/bgm.ogg'), Buffer.from('ogg'));

    setCurrentProject(projectPath);
    const data = await loadProjectData();

    expect(data.chapters[0].content).toContain('第一章');
    expect(data.assets).toEqual(expect.arrayContaining([
      expect.objectContaining({ file_path: 'scenes/chapter_001/voice.wav', type: 'audio' }),
      expect.objectContaining({ file_path: 'scenes/chapter_001/bgm.ogg', type: 'audio' }),
    ]));
    expect(data.assets).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'shot_001',
        type: 'video',
        file_path: 'scenes/chapter_001/shot_001.mp4',
        prompt_path: 'scenes/chapter_001/shot_001.json',
        thumb: path.join(projectPath, 'scenes/chapter_001/shot_001.png'),
      }),
    ]));
  });
});
