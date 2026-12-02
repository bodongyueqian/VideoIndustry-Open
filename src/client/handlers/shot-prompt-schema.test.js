// @covers ../dist-main/services/shotPromptSchema.js

const { buildStructuredShotLanguagePrompt, validateShotPromptSchema } = require('../dist-main/services/shotPromptSchema');

describe('shot prompt schema', () => {
  it('accepts legacy image/video prompt files without structured shot language', () => {
    const issues = validateShotPromptSchema({
      image_prompt: '中景镜头，[李雷]站在[火星基地]外',
      video_prompt: '镜头缓慢推进，尘土飘扬',
      duration: 5,
      ratio: '16:9',
    });

    expect(issues).toEqual([]);
  });

  it('accepts structured shot language as a prompt-compatible constraint layer', () => {
    const prompt = {
      shot_size: 'medium',
      camera_angle: 'eye_level',
      camera_motion: ['push_in', 'slight_handheld'],
      subject_action: '李雷站立不动，望向远方',
      scene_action: '清晨尘土缓慢飘过',
      transition: 'cut',
      mood: '克制、孤独但有希望',
      continuity_notes: ['延续上一镜头的银色宇航服', '保持清晨时间'],
    };

    expect(validateShotPromptSchema(prompt)).toEqual([]);
    expect(buildStructuredShotLanguagePrompt(prompt)).toContain('景别：medium');
    expect(buildStructuredShotLanguagePrompt(prompt)).toContain('镜头运动：push_in；slight_handheld');
    expect(buildStructuredShotLanguagePrompt(prompt)).toContain('连续性：延续上一镜头的银色宇航服；保持清晨时间');
  });

  it('reports invalid structured field types and empty unconstrained prompts', () => {
    expect(validateShotPromptSchema({ camera_motion: 123 })).toEqual(expect.arrayContaining([
      { path: 'camera_motion', message: 'camera_motion 必须是字符串或字符串数组' },
      { path: '$', message: 'shot prompt 至少需要 image_prompt、video_prompt、prompt 或一个结构化镜头语言字段' },
    ]));
  });
});
