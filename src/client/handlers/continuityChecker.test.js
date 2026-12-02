// @covers ../services/continuityChecker.ts

const fs = require('fs');
const os = require('os');
const path = require('path');

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function writeText(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf-8');
}

describe('continuity checker', () => {
  let projectPath;
  let checkProjectContinuity;
  let runProjectCli;

  beforeEach(() => {
    jest.resetModules();
    ({ checkProjectContinuity } = require('../dist-main/services/continuityChecker'));
    ({ runProjectCli } = require('../dist-main/project-cli'));
    projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'videoindustry-continuity-'));

    writeJson(path.join(projectPath, 'settings.json'), {
      style_prompt: '写实电影感，低饱和',
      era: '近未来',
      location: '海边观测站',
      aspect_ratio: '16:9',
    });
    writeText(path.join(projectPath, 'chapters/chapter_001.md'), '林岚在夜晚进入海边观测站，拿起发光的潮汐核心。');
    writeJson(path.join(projectPath, 'assets/characters/lin_lan.json'), {
      id: 'lin_lan',
      name: '林岚',
      type: 'character',
      description: '28岁女性工程师，短发，深蓝防水外套',
      image_prompt: '短发女性工程师，深蓝防水外套，冷静眼神',
    });
    writeJson(path.join(projectPath, 'assets/locations/observatory.json'), {
      id: 'observatory',
      name: '海边观测站',
      type: 'location',
      description: '海边混凝土观测站，玻璃窗外可见风暴云',
    });
    writeJson(path.join(projectPath, 'assets/props/tide_core.json'), {
      id: 'tide_core',
      name: '潮汐核心',
      type: 'prop',
      description: '掌心大小的蓝色发光核心',
    });
  });

  it('reports deterministic continuity issues across adjacent shots', () => {
    writeJson(path.join(projectPath, 'scenes/chapter_001/shot_001.json'), {
      image_prompt: '夜晚，[林岚]站在[海边观测站]控制台前，拿着[潮汐核心]，潮汐核心发光',
      video_prompt: '[林岚]握着[潮汐核心]转身看向窗外',
      subject_action: '林岚握着潮汐核心转身',
      scene_action: '窗外雨线增强',
      continuity_notes: '开场镜头，林岚穿深蓝防水外套，潮汐核心在她右手发光',
    });
    writeJson(path.join(projectPath, 'scenes/chapter_001/shot_002.json'), {
      image_prompt: '白天，[林岚]站在[海边观测站]控制台前，[潮汐核心]完整但不发光',
      video_prompt: '她突然跑向走廊',
      subject_action: '林岚突然跑向走廊',
      // 缺 continuity_notes，且同一地点从夜晚跳白天、道具发光变不发光。
    });
    writeJson(path.join(projectPath, 'chapters/chapter_001.json'), {
      chapter_id: 'chapter_001',
      title: '风暴夜',
      summary: '林岚在夜晚进入海边观测站，拿起发光的潮汐核心。',
      content_path: 'chapters/chapter_001.md',
      timeline: [
        { id: 'shot_001', type: 'shot', description: '生成视频，[林岚]进入[海边观测站]', prompt_path: 'scenes/chapter_001/shot_001.json' },
        { id: 'shot_002', type: 'shot', description: '生成视频，[林岚]继续行动', prompt_path: 'scenes/chapter_001/shot_002.json' },
        { id: 'shot_003', type: 'shot', description: '生成视频，没有 prompt_path' },
      ],
    });

    const result = checkProjectContinuity({ projectPath });
    expect(result.checkerVersion).toBe('continuity-checker/v1');
    expect(result.totals.shots).toBe(3);
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'missing_continuity_notes', shotId: 'shot_002' }),
      expect.objectContaining({ code: 'time_of_day_jump_without_note', shotId: 'shot_002' }),
      expect.objectContaining({ code: 'prop_state_conflict', shotId: 'shot_002' }),
      expect.objectContaining({ code: 'missing_prompt_path', shotIndex: 2 }),
    ]));
  });

  it('flags unresolved references and shots weakly anchored to chapter goal', () => {
    writeJson(path.join(projectPath, 'scenes/chapter_001/shot_001.json'), {
      image_prompt: '赛博都市霓虹招牌特写，[不存在角色]在背景中一闪而过',
      video_prompt: '漂亮的广告牌动画',
      subject_action: '广告牌闪烁',
      continuity_notes: '无',
    });
    writeJson(path.join(projectPath, 'chapters/chapter_001.json'), {
      chapter_id: 'chapter_001',
      title: '风暴夜',
      summary: '林岚在夜晚进入海边观测站，拿起发光的潮汐核心。',
      timeline: [{ id: 'shot_001', type: 'shot', prompt_path: 'scenes/chapter_001/shot_001.json' }],
    });

    const result = checkProjectContinuity({ projectPath });
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'unresolved_asset_ref', message: expect.stringContaining('[不存在角色]') }),
      expect.objectContaining({ code: 'missing_location_asset' }),
      expect.objectContaining({ code: 'weak_story_goal_anchor' }),
    ]));
  });

  it('exposes check-continuity through local project cli helper', async () => {
    writeJson(path.join(projectPath, 'scenes/chapter_001/shot_001.json'), {
      image_prompt: '[林岚]在[海边观测站]内观察[潮汐核心]',
      video_prompt: '镜头缓慢推进',
      subject_action: '林岚观察潮汐核心',
      continuity_notes: '延续深蓝防水外套和夜晚时间',
    });
    writeJson(path.join(projectPath, 'chapters/chapter_001.json'), {
      chapter_id: 'chapter_001',
      timeline: [{ id: 'shot_001', type: 'shot', prompt_path: 'scenes/chapter_001/shot_001.json' }],
    });

    const result = await runProjectCli(['check-continuity', '--project', projectPath, '--chapter', 'chapter_001']);
    expect(result.success).toBe(true);
    expect(result.data).toEqual(expect.objectContaining({ checkerVersion: 'continuity-checker/v1' }));
    expect(result.data.totals.shots).toBe(1);
  });
});
