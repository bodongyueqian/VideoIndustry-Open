// @covers ../project-cli/index.ts
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runProjectCli } = require('../dist-main/project-cli');

describe('local project CLI', () => {
  let projectPath;
  const write = (relative, value) => {
    const target = path.join(projectPath, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, typeof value === 'string' ? value : JSON.stringify(value));
  };
  beforeEach(() => {
    projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'vi-local-check-'));
    write('settings.json', { aspect_ratio: '16:9' });
    write('scenes/shot.json', { image_prompt: '海边的灯塔', video_prompt: '镜头缓慢推进', duration: 5 });
  });
  afterEach(() => fs.rmSync(projectPath, { recursive: true, force: true }));

  it('checks prompts and first frames without writing media or project data', async () => {
    const original = fs.readFileSync(path.join(projectPath, 'scenes/shot.json'), 'utf8');
    const args = ['check-generation', '--project', projectPath, '--prompt-path', 'scenes/shot.json'];
    expect(await runProjectCli([...args, '--kind', 'image'])).toMatchObject({ success: true, data: { prompt: expect.stringContaining('海边的灯塔') } });
    const video = await runProjectCli([...args, '--kind', 'video']);
    expect(video.success).toBe(false);
    expect(video.data.issues).toContainEqual(expect.objectContaining({ code: 'missing_first_frame' }));
    write('scenes/first.png', 'local-media-fixture');
    write('scenes/shot.json', { ...JSON.parse(original), first_frame: 'scenes/first.png' });
    const before = fs.readFileSync(path.join(projectPath, 'scenes/shot.json'), 'utf8');
    expect(await runProjectCli([...args, '--kind', 'video'])).toMatchObject({ success: true });
    expect(fs.readFileSync(path.join(projectPath, 'scenes/shot.json'), 'utf8')).toBe(before);
    expect(fs.readdirSync(path.join(projectPath, 'scenes')).sort()).toEqual(['first.png', 'shot.json']);
  });

  it('rejects traversal, malformed arguments and removed generation commands', async () => {
    expect(await runProjectCli(['check-generation', '--project', projectPath, '--prompt-path', '../outside.json', '--kind', 'image'])).toMatchObject({ success: false });
    expect(await runProjectCli(['check-generation', '--project'])).toMatchObject({ success: false });
    expect(await runProjectCli(['check-generation', '--project', projectPath, '--prompt-path', 'scenes/shot.json', '--kind', 'image', '--output', '../outside.png'])).toMatchObject({ success: false });
    expect(await runProjectCli(['check-generation', '--project', projectPath, '--prompt-path', 'scenes/shot.json', '--kind', 'image', '--confirm', 'true'])).toMatchObject({ success: false });
    expect(await runProjectCli(['generate-image', '--project', projectPath])).toMatchObject({ success: false, error: expect.stringContaining('不支持') });
    expect(await runProjectCli(['check-generation', '--project', projectPath, '--prompt-path', 'scenes/shot.json', '--kind', 'audio'])).toMatchObject({ success: false });
  });
});
