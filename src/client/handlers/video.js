/**
 * Video 视频处理模块
 * 提供视频拼接、合并等功能
 */

const path = require('path');
const fs = require('fs');
const ffmpeg = require('fluent-ffmpeg');
const ffmpegPath = require('ffmpeg-static');

// 设置 ffmpeg 路径
ffmpeg.setFfmpegPath(ffmpegPath);

/**
 * 合并多个视频文件
 * @param {Array<string>} videoPaths - 视频文件路径数组
 * @param {string} outputPath - 输出文件路径
 * @param {Object} options - 可选参数
 * @returns {Promise<{success: boolean, outputPath: string, message: string}>}
 */
function mergeVideos(videoPaths, outputPath, options = {}) {
  return new Promise((resolve, reject) => {
    // 参数验证
    if (!Array.isArray(videoPaths) || videoPaths.length === 0) {
      return reject(new Error('视频路径数组不能为空'));
    }

    // 检查所有视频文件是否存在
    for (const videoPath of videoPaths) {
      if (!fs.existsSync(videoPath)) {
        return reject(new Error(`视频文件不存在: ${videoPath}`));
      }
    }

    // 确保输出目录存在
    const outputDir = path.dirname(outputPath);
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    // 创建临时文件列表（ffmpeg concat 需要）
    const listFilePath = path.join(outputDir, `concat_list_${Date.now()}.txt`);
    const listContent = videoPaths
      .map(p => `file '${path.resolve(p)}'`)
      .join('\n');
    
    fs.writeFileSync(listFilePath, listContent, 'utf-8');

    // 使用 ffmpeg concat 协议合并视频
    const command = ffmpeg()
      .input(listFilePath)
      .inputOptions(['-f', 'concat', '-safe', '0'])
      .outputOptions(['-c', 'copy']) // 直接复制编码，速度快且无损
      .output(outputPath);

    // 添加进度回调
    command.on('start', (commandLine) => {
      console.log('FFmpeg 命令:', commandLine);
    });

    command.on('progress', (progress) => {
      if (progress.percent) {
        console.log(`处理进度: ${progress.percent.toFixed(2)}%`);
      }
    });

    command.on('end', () => {
      // 清理临时文件
      try {
        fs.unlinkSync(listFilePath);
      } catch (err) {
        console.warn('清理临时文件失败:', err);
      }

      resolve({
        success: true,
        outputPath: outputPath,
        message: '视频合并成功',
      });
    });

    command.on('error', (err) => {
      // 清理临时文件
      try {
        fs.unlinkSync(listFilePath);
      } catch (cleanupErr) {
        console.warn('清理临时文件失败:', cleanupErr);
      }

      reject(new Error(`视频合并失败: ${err.message}`));
    });

    // 执行命令
    command.run();
  });
}

/**
 * 获取视频信息
 * @param {string} videoPath - 视频文件路径
 * @returns {Promise<Object>}
 */
function getVideoInfo(videoPath) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(videoPath)) {
      return reject(new Error(`视频文件不存在: ${videoPath}`));
    }

    ffmpeg.ffprobe(videoPath, (err, metadata) => {
      if (err) {
        return reject(new Error(`获取视频信息失败: ${err.message}`));
      }

      const videoStream = metadata.streams.find(s => s.codec_type === 'video');
      const audioStream = metadata.streams.find(s => s.codec_type === 'audio');

      resolve({
        success: true,
        duration: metadata.format.duration,
        size: metadata.format.size,
        bitRate: metadata.format.bit_rate,
        video: videoStream ? {
          codec: videoStream.codec_name,
          width: videoStream.width,
          height: videoStream.height,
          fps: eval(videoStream.r_frame_rate),
        } : null,
        audio: audioStream ? {
          codec: audioStream.codec_name,
          sampleRate: audioStream.sample_rate,
          channels: audioStream.channels,
        } : null,
      });
    });
  });
}

// IPC 路由配置
const routes = {
  'video:merge': async (videoPaths, outputPath, options) => {
    try {
      return await mergeVideos(videoPaths, outputPath, options);
    } catch (err) {
      return { success: false, message: err.message };
    }
  },
  'video:info': async (videoPath) => {
    try {
      return await getVideoInfo(videoPath);
    } catch (err) {
      return { success: false, message: err.message };
    }
  },
};

module.exports = {
  mergeVideos,
  getVideoInfo,
  routes,
};

