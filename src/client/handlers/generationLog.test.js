// @covers ../services/generationLog.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  saveGenerationLog,
  listGenerationLogs,
  readGenerationLog,
} = require('../services/generationLog');

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

describe('generation log reader', () => {
  let projectPath;
  let compiled;

  beforeEach(() => {
    projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'videoindustry-generation-log-'));
    compiled = {
      projectPath,
      kind: 'video',
      compilerVersion: 'prompt-compiler/v1',
      promptPath: 'scenes/chapter_001/shot_001.json',
      input: {
        prompt: '最终视频 prompt',
        referenceImages: ['assets/characters/li_lei.png'],
        ratio: '16:9',
        resolution: '1080p',
        duration: 5,
        firstFrame: 'scenes/chapter_001/shot_001.png',
      },
      settings: { style_prompt: '写实' },
      referencedAssets: [
        { id: 'li_lei', name: '李雷', type: 'character', reference_image: 'assets/characters/li_lei.png' },
      ],
      shot: { video_prompt: '镜头推进' },
      timelineItem: { id: 'shot_001' },
    };
  });

  it('lists summaries and reads a sanitized compiled prompt context', () => {
    const record = saveGenerationLog(projectPath, {
      compiled,
      providerOutput: { provider: 'test-video', taskId: 'task_001' },
      outputPath: path.join(projectPath, 'scenes/chapter_001/shot_001.mp4'),
      generatedAt: '2026-05-27T01:00:00.000Z',
      source: 'test',
    });

    const list = listGenerationLogs(projectPath);
    expect(list.total).toBe(1);
    expect(list.logs[0]).toMatchObject({
      log_path: record.log_path,
      status: 'success',
      kind: 'video',
      prompt_path: 'scenes/chapter_001/shot_001.json',
      output_path: 'scenes/chapter_001/shot_001.mp4',
      provider: 'test-video',
    });
    expect(list.logs[0].provider_prompt).toBeUndefined();

    const detail = readGenerationLog(projectPath, record.log_path);
    expect(detail).toMatchObject({
      log_path: record.log_path,
      provider_prompt: '最终视频 prompt',
      referenceImages: ['assets/characters/li_lei.png'],
      referenced_assets: [{ id: 'li_lei', name: '李雷', type: 'character' }],
      provider: 'test-video',
      provider_task_id: 'task_001',
    });
  });

  it('rejects paths outside generation log directory', () => {
    writeJson(path.join(projectPath, 'settings.json'), { project_name: 'demo' });
    expect(() => readGenerationLog(projectPath, 'settings.json')).toThrow(/generation log 路径必须位于/);
    expect(() => readGenerationLog(projectPath, '.videoindustry/logs/generation/../other.json')).toThrow(/generation log 路径必须位于/);
  });
});
