/**
 * Video 模块测试
 */

const path = require('path');
const fs = require('fs');
const os = require('os');
const { mergeVideos, getVideoInfo } = require('./video');

describe('Video Handler', () => {
  const testDataDir = path.join(__dirname, '../test_data');
  const video1Path = path.join(testDataDir, '1.mp4');
  const video2Path = path.join(testDataDir, '2.mp4');
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'videoindustry-merge-'));
  const outputPath = path.join(outputDir, 'merged_output.mp4');
  afterAll(() => fs.rmSync(outputDir, { recursive: true, force: true }));

  // 测试前检查测试视频是否存在
  beforeAll(() => {
    if (!fs.existsSync(video1Path)) {
      throw new Error(`测试视频文件不存在: ${video1Path}`);
    }
    if (!fs.existsSync(video2Path)) {
      throw new Error(`测试视频文件不存在: ${video2Path}`);
    }
  });

  test('should merge two videos successfully', async () => {
    // 测试前清理可能存在的输出文件
    if (fs.existsSync(outputPath)) {
      console.log('清理已存在的输出文件:', outputPath);
      fs.unlinkSync(outputPath);
    }
    
    // 确保输出文件在测试前不存在
    expect(fs.existsSync(outputPath)).toBe(false);
    
    const result = await mergeVideos([video1Path, video2Path], outputPath);

    // 验证返回结果
    expect(result.success).toBe(true);
    expect(result.outputPath).toBe(outputPath);
    
    // 关键验证：文件必须真实存在
    const fileExists = fs.existsSync(outputPath);
    console.log('合并后文件是否存在:', fileExists);
    expect(fileExists).toBe(true);
    
    // 检查输出文件大小是否合理（应该大于0）
    if (fileExists) {
      const stats = fs.statSync(outputPath);
      console.log('输出文件大小:', stats.size, 'bytes');
      expect(stats.size).toBeGreaterThan(0);
      
      // 获取原视频信息
      const video1Stats = fs.statSync(video1Path);
      const video2Stats = fs.statSync(video2Path);
      console.log('输入视频1大小:', video1Stats.size, 'bytes');
      console.log('输入视频2大小:', video2Stats.size, 'bytes');
      console.log('理论最小值:', video1Stats.size + video2Stats.size - 1000000); // 减去1MB容差
      
      // 测试输出仅写入临时目录
      console.log('');
      console.log('视频合并成功，测试结束后清理临时输出:');
      console.log('   路径:', outputPath);
      console.log('   大小:', (stats.size / 1024 / 1024).toFixed(2), 'MB');
    }
  }, 30000); // 增加超时时间到30秒

  test('should get video info successfully', async () => {
    const result = await getVideoInfo(video1Path);

    expect(result.success).toBe(true);
    expect(result.duration).toBeDefined();
    expect(result.video).toBeDefined();
    expect(result.video.width).toBeGreaterThan(0);
    expect(result.video.height).toBeGreaterThan(0);
  }, 10000);

  test('should throw error when video path does not exist', async () => {
    const nonExistentPath = path.join(testDataDir, 'nonexistent.mp4');
    
    await expect(mergeVideos([nonExistentPath], outputPath))
      .rejects
      .toThrow('视频文件不存在');
  });

  test('should throw error when video paths array is empty', async () => {
    await expect(mergeVideos([], outputPath))
      .rejects
      .toThrow('视频路径数组不能为空');
  });
});

