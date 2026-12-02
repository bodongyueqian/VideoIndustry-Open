/**
 * Project Handler - 项目管理模块
 * 提供项目创建、打开、数据加载和保存功能
 * 使用全局状态存储当前项目路径
 */

const fs = require('fs');
const { readSettings, saveSettings } = require('../services/settingsFile');
const { discoverMedia, importMedia } = require('../services/mediaAssets');
const path = require('path');
const { dialog, app } = require('electron');
const { projectWatcher } = require('../services/projectWatcher');
const { preflightGeneration } = require('../dist-main/services/generationPreflight');
const { checkProjectContinuity } = require('../dist-main/services/continuityChecker');
const { listGenerationLogs, readGenerationLog } = require('../services/generationLog');
const {
  structuredShotLanguageFields,
} = require('../dist-main/services/shotPromptSchema');

// 全局状态：当前打开的项目路径
let currentProjectPath = null;

/**
 * 设置当前项目路径
 * @param {string} projectPath - 项目路径
 */
function setCurrentProject(projectPath) {
  currentProjectPath = projectPath ? path.resolve(projectPath) : null;
  projectWatcher.start(currentProjectPath);
  console.log('Current project set to:', projectPath);
}

function ensureProjectAgentsGuide(projectPath) {
  const guidePath = path.join(projectPath, 'AGENTS.md');
  const projectName = path.basename(projectPath);
  const validatorPath = app?.isPackaged
    ? path.join(process.resourcesPath, 'project-tools', 'project-cli', 'index.js')
    : path.resolve(__dirname, '..', 'dist-main', 'project-cli', 'index.js');
  const startMarker = '<!-- videoindustry:external-resources:start -->';
  const endMarker = '<!-- videoindustry:external-resources:end -->';
  const section = `${startMarker}
## 外部资源生成与本地协作

本目录是 VideoIndustry 本地视频项目。应用只编辑、校验、预览和导出本地文件，不内置模型 Provider，也不保存生成服务密钥。

- Markdown 保存故事、章节、剧本、角色小传；JSON 保存设置、章节索引、资产、镜头和时间线。
- settings.json：唯一当前创作设置；videoindustry.json：兼容元信息；story.md / story.json：故事与章节索引。
- chapters/：章节 Markdown 和 JSON；assets/：角色、地点、道具；scenes/：镜头 prompt 与媒体；outputs/：成片。
- 围绕当前项目目录工作，使用相对项目根目录的路径，保持既有 JSON 字段兼容，不把密钥写入项目，不读取或创建 .env 文件。
- 使用外部原生 Codex、Claude 等 Agent 直接打开这个目录；应用不启动 Agent 或管理会话，只监听文件变化更新章节、全局资产和预览。

### 生成图片、视频和音频

图片、视频和语音统一由 Agent 调用本机百炼 CLI（bailian / bl）生成；除非用户明确更换，不自动改用其他生成渠道。工具安装、登录、模型和密钥均由 CLI 自身管理，不在 VideoIndustry 界面配置。先用工具的 --help 核对当前参数，不假定工具可用或已登录。

1. 先保存完整故事，再建立章节剧本，按场景拆分镜头。建立全局角色、地点背景板和道具，补齐镜头 image_prompt / video_prompt、参考资产和连续性说明。角色与空背景板分别生成，再通过 bl image edit 的多个 --image 将它们合成为镜头首帧，保持角色外观、光线与位置连续。
2. 运行下方本地校验命令，检查连续性、引用和路径并处理错误；然后先生成或导入首帧图，写入镜头 JSON 的 first_frame；用户确认首帧和描述后再生成视频。付费调用前确认任务范围和工具的成本，不把打开项目当成生成授权。
3. 让外部工具把图片、视频、音频下载到当前项目 assets/ 或 scenes/ 中。示例入口为 bl image generate --help、bl image edit --help、bl video generate --help、bl video ref --help、bl speech synthesize --help。
4. 文件成功落盘后，更新资产 JSON 的 reference_image、镜头 JSON 的 first_frame，以及章节 timeline 对应元素的 file_path 和实际 duration。不要只输出临时 URL，不把不存在的文件登记成成功。
5. 语音旁白和音乐同样保存为本地媒体，并在 timeline / background_music 中登记；不要改写不相关素材。
6. 图片/视频记录可保留在项目 .videoindustry/logs/generation/，保持已有记录字段兼容；不记录凭据或完整工具配置。

### 纯本地校验

以下命令只读项目并返回 JSON，不调用生成服务：

\`\`\`bash
node "${validatorPath}" check-continuity --project "${projectPath}"
node "${validatorPath}" check-generation --project "${projectPath}" --prompt-path "scenes/chapter_001/shot_001.json" --kind image
\`\`\`

应用不执行云生成任务；本地检查通过也不代表用户已经授权付费生成。成片由应用使用本地 ffmpeg 合成导出。
${endMarker}`;

  if (fs.existsSync(guidePath)) {
    const current = fs.readFileSync(guidePath, 'utf-8');
    // Only replace our bounded block, or the exact legacy template emitted by
    // this application. User-written instructions around it remain intact.
    const start = current.indexOf(startMarker);
    const end = current.indexOf(endMarker, start);
    let next;
    if (start >= 0 && end >= start) {
      next = current.slice(0, start) + section + current.slice(end + endMarker.length);
    } else {
      // Match only the legacy text emitted by this app, never a heading-to-EOF
      // range: users may have appended their own instructions after our guide.
      const legacyStart = '## 生成图片和视频\n\nProvider 是 VideoIndustry 应用的全局能力，不属于本项目文件。';
      const legacyEnd = '所有输入输出路径必须在当前项目目录内，并使用相对路径。生成成功后，把章节 timeline 的 `file_path` 指向生成出的图片或视频。';
      const legacyIndex = current.indexOf(legacyStart);
      const legacyEndIndex = current.indexOf(legacyEnd, legacyIndex);
      next = legacyIndex >= 0 && legacyEndIndex >= legacyIndex
        ? current.slice(0, legacyIndex) + section + current.slice(legacyEndIndex + legacyEnd.length)
        : current.trimEnd() + '\n\n' + section + '\n';
      next = next.replace('## 当前阶段约束\n\n- 图片生成走火山引擎 Seedream Provider。\n- 视频生成走火山引擎 Seedance Provider。\n- 音色、TTS、背景音乐暂时归档，不作为默认工作流。\n\n', '');
    }
    if (next === current) return false;
    fs.writeFileSync(guidePath, next, 'utf-8');
    return true;
  }
  fs.writeFileSync(guidePath, `# ${projectName} - VideoIndustry Project\n\n${section}\n`, 'utf-8');
  return true;
}

/**
 * 获取当前项目路径
 * @returns {string|null} 当前项目路径
 */
function getCurrentProject() {
  return currentProjectPath;
}

/**
 * 选择目录
 * @returns {Promise<string|null>} 选择的目录路径，取消返回 null
 */
async function selectDirectory() {
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory', 'createDirectory'],
    title: '选择项目目录'
  });

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  return result.filePaths[0];
}

/**
 * 验证项目目录是否有效
 * @param {string} projectPath - 项目路径
 * @returns {boolean} 是否有效
 */
function validateProject(projectPath) {
  try {
    if (typeof projectPath !== 'string' || !projectPath || !fs.statSync(projectPath).isDirectory()) return false;
    const settingsPath = path.join(projectPath, 'settings.json');
    if (!fs.statSync(settingsPath).isFile()) return false;
    const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
    return settings !== null && typeof settings === 'object' && !Array.isArray(settings);
  } catch {
    return false;
  }
}

/**
 * 打开项目
 * @param {string} projectPath - 项目路径
 * @returns {Promise<Object>} 项目数据
 */
async function openProject(projectPath) {
  const previousProjectPath = currentProjectPath;
  try {
    // 验证项目
    if (!validateProject(projectPath)) {
      throw new Error('无效的项目目录：请选择包含有效 settings.json（JSON 对象）的现有工程文件夹');
    }

    // 设置为当前项目
    setCurrentProject(projectPath);
    // 加载项目数据
    const projectData = await loadProjectData();
    ensureProjectAgentsGuide(projectPath);

    return {
      success: true,
      data: projectData,
      message: '项目打开成功'
    };
  } catch (error) {
    // A broken candidate must not replace a working project or its watcher.
    if (currentProjectPath !== previousProjectPath) setCurrentProject(previousProjectPath);
    console.error('打开项目失败:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * 创建新项目
 * @param {string} parentPath - 父目录路径
 * @param {string} projectName - 项目名称
 * @param {Object} settings - 项目设置
 * @returns {Promise<Object>} 创建结果
 */
async function createProject(parentPath, projectName, settings = {}) {
  try {
    // 创建项目目录
    const projectPath = path.join(parentPath, projectName);
    
    if (fs.existsSync(projectPath)) {
      throw new Error('项目目录已存在');
    }

    fs.mkdirSync(projectPath, { recursive: true });

    // 创建子目录
    fs.mkdirSync(path.join(projectPath, 'chapters'), { recursive: true });
    fs.mkdirSync(path.join(projectPath, 'assets'), { recursive: true });
    fs.mkdirSync(path.join(projectPath, 'scenes'), { recursive: true });

    // 创建 settings.json
    const defaultSettings = {
      version: '1.0.0',
      project_name: projectName,
      style_prompt: '',
      era: '',
      location: '',
      aspect_ratio: '',
      ...settings,
    };
    fs.writeFileSync(
      path.join(projectPath, 'settings.json'),
      JSON.stringify(defaultSettings, null, 2),
      'utf-8'
    );

    // 创建 story.json
    const defaultStory = {
      chapters: []
    };
    fs.writeFileSync(
      path.join(projectPath, 'story.json'),
      JSON.stringify(defaultStory, null, 2),
      'utf-8'
    );

    // 创建空的 story.md
    fs.writeFileSync(path.join(projectPath, 'story.md'), '', 'utf-8');
    ensureProjectAgentsGuide(projectPath);

    // 设置为当前项目
    setCurrentProject(projectPath);


    return {
      success: true,
      path: projectPath,
      message: '项目创建成功'
    };
  } catch (error) {
    console.error('创建项目失败:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * 加载项目数据
 * @returns {Promise<Object>} 项目数据
 */
async function loadProjectData() {
  try {
    if (!currentProjectPath) {
      throw new Error('未打开任何项目');
    }

    const data = {};

    // 读取 settings.json
    const settingsPath = path.join(currentProjectPath, 'settings.json');
    if (fs.existsSync(settingsPath)) {
      data.settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
    }

    // 读取 story.json
    const storyPath = path.join(currentProjectPath, 'story.json');
    if (fs.existsSync(storyPath)) {
      data.story = JSON.parse(fs.readFileSync(storyPath, 'utf-8'));
    }

    // 读取故事原文，兼容历史拼写
    const storyTextFiles = ['story.md', 'original_story.md', 'originl_story.md'];
    const storyTextFile = storyTextFiles.find(file => fs.existsSync(path.join(currentProjectPath, file)));
    if (storyTextFile) {
      data.storyText = fs.readFileSync(path.join(currentProjectPath, storyTextFile), 'utf-8');
      data.storyTextPath = storyTextFile;
    }

    // 读取章节列表
    const chaptersDir = path.join(currentProjectPath, 'chapters');
    if (fs.existsSync(chaptersDir)) {
      const chapterFiles = fs.readdirSync(chaptersDir).filter(f => f.endsWith('.json'));
      data.chapters = chapterFiles.map(file => {
        const chapterPath = path.join(chaptersDir, file);
        const chapterId = file.replace('.json', '');
        const chapterData = JSON.parse(fs.readFileSync(chapterPath, 'utf-8'));
        const contentPath = chapterData.content_path
          ? path.join(currentProjectPath, chapterData.content_path)
          : chapterData.markdown_path
            ? path.join(currentProjectPath, chapterData.markdown_path)
          : path.join(chaptersDir, `${chapterId}.md`);
        const content = fs.existsSync(contentPath) ? fs.readFileSync(contentPath, 'utf-8') : '';
        const timeline = Array.isArray(chapterData.timeline)
          ? chapterData.timeline.map((item) => normalizeTimelineItem(currentProjectPath, item))
          : chapterData.timeline;
        return {
          id: chapterId,
          ...chapterData,
          timeline,
          content,
          contentPath: path.relative(currentProjectPath, contentPath),
        };
      });
    } else {
      data.chapters = [];
    }

    // 读取资产列表，兼容 assets/*.json 和 assets/<type>/*.json
    const assetsDir = path.join(currentProjectPath, 'assets');
    if (fs.existsSync(assetsDir)) {
      const assetJsonPaths = [];
      const collect = (dir) => {
        fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) collect(fullPath);
          if (entry.isFile() && entry.name.endsWith('.json')) assetJsonPaths.push(fullPath);
        });
      };
      collect(assetsDir);
      data.assets = assetJsonPaths.map(assetPath => {
        const assetName = path.basename(assetPath, '.json');
        const assetData = JSON.parse(fs.readFileSync(assetPath, 'utf-8'));
        const relDir = path.relative(assetsDir, path.dirname(assetPath));
        
        // 检查是否有对应的图片文件
        const reference = assetData.reference_image || assetData.file_path || `${path.join(relDir, assetName)}.png`;
        const imagePath = path.isAbsolute(reference)
          ? reference
          : path.join(currentProjectPath, reference.startsWith('assets') ? reference : path.join('assets', reference));
        const hasImage = fs.existsSync(imagePath);
        
        return {
          id: assetData.id || assetName,
          name: assetData.name || assetName,
          title: assetData.name || assetName,
          path: path.relative(currentProjectPath, assetPath),
          reference_image: assetData.reference_image || assetData.referenceImage || '',
          previewPath: hasImage ? imagePath : null,
          hasImage,
          ...assetData
        };
      });
    } else {
      data.assets = [];
    }

    data.assets = [
      ...(data.assets || []),
      ...collectTimelineAssets(currentProjectPath, data.chapters || []),
    ];

    const referenced = new Set(data.assets.flatMap((asset) => [asset.file_path, asset.reference_image, asset.previewPath, asset.path].filter(Boolean).map((value) => path.resolve(currentProjectPath, value))));
    data.assets.push(...discoverMedia(currentProjectPath).filter((asset) => !referenced.has(path.resolve(currentProjectPath, asset.file_path))));
    return data;
  } catch (error) {
    console.error('加载项目数据失败:', error);
    throw error;
  }
}

/**
 * 保存项目数据
 * @param {string} type - 数据类型 (settings, story, storyText, chapter, asset, scene)
 * @param {Object} data - 数据内容
 * @returns {Promise<Object>} 保存结果
 */
async function saveProjectData(type, data) {
  try {
    if (!currentProjectPath) {
      throw new Error('未打开任何项目');
    }

    switch (type) {
      case 'settings':
        fs.writeFileSync(
          path.join(currentProjectPath, 'settings.json'),
          JSON.stringify(data, null, 2),
          'utf-8'
        );
        break;

      case 'story':
        fs.writeFileSync(
          path.join(currentProjectPath, 'story.json'),
          JSON.stringify(data, null, 2),
          'utf-8'
        );
        break;

      case 'storyText':
        fs.writeFileSync(
          path.join(currentProjectPath, data?.path || 'story.md'),
          typeof data === 'string' ? data : data?.content || '',
          'utf-8'
        );
        break;

      case 'chapter':
        if (!data.id) {
          throw new Error('章节数据缺少 id 字段');
        }
        const chapterPath = path.join(currentProjectPath, 'chapters', `${data.id}.json`);
        const { id, ...chapterData } = data;
        fs.writeFileSync(chapterPath, JSON.stringify(chapterData, null, 2), 'utf-8');
        break;

      case 'asset':
        if (!data.name) {
          throw new Error('资产数据缺少 name 字段');
        }
        const assetPath = path.join(currentProjectPath, 'assets', `${data.name}.json`);
        const { name, hasImage, ...assetData } = data;
        fs.writeFileSync(assetPath, JSON.stringify(assetData, null, 2), 'utf-8');
        break;

      case 'scene':
        if (!data.chapterId || !data.shotId) {
          throw new Error('场景数据缺少 chapterId 或 shotId 字段');
        }
        const sceneDir = path.join(currentProjectPath, 'scenes', data.chapterId);
        if (!fs.existsSync(sceneDir)) {
          fs.mkdirSync(sceneDir, { recursive: true });
        }
        const scenePath = path.join(sceneDir, `${data.shotId}.json`);
        const { chapterId, shotId, ...sceneData } = data;
        fs.writeFileSync(scenePath, JSON.stringify(sceneData, null, 2), 'utf-8');
        break;

      default:
        throw new Error(`未知的数据类型: ${type}`);
    }

    return {
      success: true,
      message: '保存成功'
    };
  } catch (error) {
    console.error('保存项目数据失败:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * 删除项目数据
 * @param {string} type - 数据类型
 * @param {Object} params - 参数
 * @returns {Promise<Object>} 删除结果
 */
async function deleteProjectData(type, params) {
  try {
    if (!currentProjectPath) {
      throw new Error('未打开任何项目');
    }

    switch (type) {
      case 'chapter':
        if (!params.id) {
          throw new Error('缺少章节 id');
        }
        const chapterPath = path.join(currentProjectPath, 'chapters', `${params.id}.json`);
        if (fs.existsSync(chapterPath)) {
          fs.unlinkSync(chapterPath);
        }
        // 删除对应的场景目录
        const sceneDir = path.join(currentProjectPath, 'scenes', params.id);
        if (fs.existsSync(sceneDir)) {
          fs.rmSync(sceneDir, { recursive: true, force: true });
        }
        break;

      case 'asset':
        if (!params.name) {
          throw new Error('缺少资产名称');
        }
        const assetJsonPath = path.join(currentProjectPath, 'assets', `${params.name}.json`);
        const assetPngPath = path.join(currentProjectPath, 'assets', `${params.name}.png`);
        if (fs.existsSync(assetJsonPath)) {
          fs.unlinkSync(assetJsonPath);
        }
        if (fs.existsSync(assetPngPath)) {
          fs.unlinkSync(assetPngPath);
        }
        break;

      case 'scene':
        if (!params.chapterId || !params.shotId) {
          throw new Error('缺少 chapterId 或 shotId');
        }
        const sceneJsonPath = path.join(currentProjectPath, 'scenes', params.chapterId, `${params.shotId}.json`);
        const scenePngPath = path.join(currentProjectPath, 'scenes', params.chapterId, `${params.shotId}.png`);
        const sceneMp4Path = path.join(currentProjectPath, 'scenes', params.chapterId, `${params.shotId}.mp4`);
        [sceneJsonPath, scenePngPath, sceneMp4Path].forEach(p => {
          if (fs.existsSync(p)) {
            fs.unlinkSync(p);
          }
        });
        break;

      default:
        throw new Error(`未知的数据类型: ${type}`);
    }

    return {
      success: true,
      message: '删除成功'
    };
  } catch (error) {
    console.error('删除项目数据失败:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * 获取项目封面
 * @returns {string|null} Base64 编码的封面图片，不存在返回 null
 */
function getProjectCover() {
  try {
    if (!currentProjectPath) {
      return null;
    }

    const coverPath = path.join(currentProjectPath, 'cover.png');
    
    if (!fs.existsSync(coverPath)) {
      return null;
    }

    const imageBuffer = fs.readFileSync(coverPath);
    return `data:image/png;base64,${imageBuffer.toString('base64')}`;
  } catch (error) {
    console.error('读取项目封面失败:', error);
    return null;
  }
}

function getChapterId(chapter, fallbackId) {
  return chapter?.chapter_id || chapter?.id || fallbackId;
}

function readJsonSafe(filePath, fallback = {}) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (error) {
    return {
      ...fallback,
      __read_error: error.message,
    };
  }
}

function toProjectRelative(projectRoot, value) {
  if (!asString(value)) return '';
  const normalized = value.trim();
  return path.isAbsolute(normalized) ? path.relative(projectRoot, normalized) : normalized;
}

function resolveProjectPath(projectRoot, relativeOrAbsolute) {
  if (!asString(relativeOrAbsolute)) return '';
  return path.isAbsolute(relativeOrAbsolute)
    ? relativeOrAbsolute
    : path.join(projectRoot, relativeOrAbsolute);
}

function getMediaType(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  if (['.mp4', '.mov', '.webm', '.m4v'].includes(ext)) return 'video';
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) return 'image';
  if (['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg', '.opus'].includes(ext)) return 'audio';
  return 'asset';
}

function normalizeTimelineItem(projectRoot, item) {
  if (!item || typeof item !== 'object') return item;
  const promptPath = item.prompt_path || item.promptPath || '';
  const shot = promptPath ? readJsonSafe(resolveProjectPath(projectRoot, promptPath), {}) : {};
  const filePath = item.file_path || item.filePath || '';
  const firstFrame = item.first_frame || item.firstFrame || item.thumbnail || shot.first_frame || shot.firstFrame || '';
  const absoluteFilePath = filePath ? resolveProjectPath(projectRoot, filePath) : '';
  const absoluteFirstFramePath = firstFrame ? resolveProjectPath(projectRoot, firstFrame) : '';

  return {
    ...shot,
    ...item,
    prompt_path: promptPath,
    file_path: filePath,
    first_frame: firstFrame,
    absolute_file_path: absoluteFilePath && fs.existsSync(absoluteFilePath) ? absoluteFilePath : '',
    absolute_first_frame_path: absoluteFirstFramePath && fs.existsSync(absoluteFirstFramePath) ? absoluteFirstFramePath : '',
    media_exists: Boolean(absoluteFilePath && fs.existsSync(absoluteFilePath)),
    first_frame_exists: Boolean(absoluteFirstFramePath && fs.existsSync(absoluteFirstFramePath)),
    shot_prompt: shot,
  };
}

function collectTimelineAssets(projectRoot, chapters) {
  const assets = [];
  const seen = new Set();
  chapters.forEach((chapter) => {
    const chapterId = chapter?.chapter_id || chapter?.id || '';
    const timeline = [...(Array.isArray(chapter?.timeline) ? chapter.timeline : []), ...(chapter.audio_tracks || []), ...(chapter.background_music || [])];
    timeline.forEach((item, index) => {
      const normalizedItem = normalizeTimelineItem(projectRoot, item);
      const filePath = toProjectRelative(projectRoot, normalizedItem?.file_path || normalizedItem?.filePath);
      if (!filePath) return;
      const absolutePath = resolveProjectPath(projectRoot, filePath);
      if (!fs.existsSync(absolutePath)) return;
      const key = `timeline:${filePath}`;
      if (seen.has(key)) return;
      seen.add(key);
      const mediaType = getMediaType(filePath);
      const promptPath = normalizedItem?.prompt_path || '';
      const firstFrame = toProjectRelative(projectRoot, normalizedItem?.first_frame || '');
      const firstFramePath = normalizedItem?.absolute_first_frame_path || (firstFrame ? resolveProjectPath(projectRoot, firstFrame) : '');
      const hasFirstFrame = firstFramePath && fs.existsSync(firstFramePath);
      assets.push({
        id: normalizedItem?.id || `${chapterId || 'chapter'}_timeline_${index + 1}`,
        name: normalizedItem?.title || normalizedItem?.description || path.basename(filePath),
        title: normalizedItem?.title || normalizedItem?.description || path.basename(filePath),
        type: mediaType,
        assetSource: 'timeline',
        path: filePath,
        file_path: filePath,
        previewPath: mediaType === 'image' || mediaType === 'video' ? absolutePath : null,
        thumb: mediaType === 'video' && hasFirstFrame ? firstFramePath : '',
        first_frame: firstFrame,
        firstFramePath: hasFirstFrame ? firstFramePath : '',
        chapterId,
        prompt_path: promptPath,
        duration: normalizedItem?.duration,
        status: normalizedItem?.status || (mediaType === 'video' && !hasFirstFrame ? 'missing_first_frame' : 'ready'),
        description: normalizedItem?.description || '',
        hasImage: mediaType === 'image' || Boolean(hasFirstFrame),
      });
    });
  });
  return assets;
}

function asString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function summarizeStructuredShotLanguage(shot) {
  return structuredShotLanguageFields.reduce((acc, field) => {
    const value = shot?.[field];
    if (typeof value === 'string' && value.trim()) acc[field] = value.trim();
    if (Array.isArray(value)) {
      const values = value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim());
      if (values.length) acc[field] = values;
    }
    return acc;
  }, {});
}

function collectShotConstraints() {
  if (!currentProjectPath) {
    throw new Error('未打开任何项目');
  }

  const projectRoot = path.resolve(currentProjectPath);
  const chaptersDir = path.join(projectRoot, 'chapters');
  const constraints = [];
  const totals = { shots: 0, errors: 0, warnings: 0, missingPromptPath: 0, missingStructuredFields: 0 };

  if (!fs.existsSync(chaptersDir)) {
    return { constraints, totals };
  }

  const chapterFiles = fs.readdirSync(chaptersDir)
    .filter((file) => file.endsWith('.json'))
    .sort();

  chapterFiles.forEach((file) => {
    const chapterPath = path.join(chaptersDir, file);
    const chapter = readJsonSafe(chapterPath, {});
    const chapterId = getChapterId(chapter, path.basename(file, '.json'));
    const chapterTitle = chapter?.title || chapter?.name || chapterId;
    const timeline = Array.isArray(chapter?.timeline) ? chapter.timeline : [];

    timeline.forEach((item, index) => {
      const itemType = item?.type || 'shot';
      if (itemType !== 'shot') return;

      const promptPath = asString(item?.prompt_path) || asString(item?.promptPath);
      const result = {
        id: item?.id || `${chapterId}-${index + 1}`,
        chapterId,
        chapterTitle,
        index,
        title: item?.title || item?.name || item?.description || `镜头 ${String(index + 1).padStart(2, '0')}`,
        description: item?.description || '',
        prompt_path: promptPath,
        file_path: item?.file_path || '',
        structured: {},
        promptPreview: '',
        image_prompt: '',
        video_prompt: '',
        reference_images: [],
        first_frame: '',
        duration: item?.duration,
        ratio: '',
        resolution: '',
        issues: [],
        missingStructuredFields: [...structuredShotLanguageFields],
      };

      if (!promptPath) {
        result.issues.push({
          level: 'error',
          code: 'missing_prompt_path',
          message: '生成型镜头缺少 prompt_path',
        });
      } else {
        const imagePreflight = preflightGeneration({
          projectPath: projectRoot,
          timelineItem: item,
          kind: 'image',
          allowGenerateFirstFrame: true,
        });
        const videoPreflight = preflightGeneration({
          projectPath: projectRoot,
          timelineItem: item,
          kind: 'video',
          allowGenerateFirstFrame: true,
        });
        const shot = imagePreflight.shot || {};
        result.structured = summarizeStructuredShotLanguage(shot);
        result.missingStructuredFields = structuredShotLanguageFields.filter((field) => result.structured[field] === undefined);
        result.promptPreview = imagePreflight.prompt || videoPreflight.prompt || '';
        result.image_prompt = shot.image_prompt || shot.prompt || '';
        result.video_prompt = shot.video_prompt || '';
        result.reference_images = imagePreflight.referenceImages || [];
        result.first_frame = videoPreflight.firstFrame || shot.first_frame || shot.firstFrame || '';
        result.duration = imagePreflight.duration || videoPreflight.duration || result.duration;
        result.ratio = imagePreflight.ratio || videoPreflight.ratio || '';
        result.resolution = imagePreflight.resolution || videoPreflight.resolution || '';
        result.issues = [...imagePreflight.issues, ...videoPreflight.issues].filter((issue, issueIndex, all) => {
          const key = `${issue.level}:${issue.code}:${issue.message}:${issue.path || ''}`;
          return all.findIndex((candidate) => `${candidate.level}:${candidate.code}:${candidate.message}:${candidate.path || ''}` === key) === issueIndex;
        });
      }

      if (result.missingStructuredFields.length > 0) {
        result.issues.push({
          level: 'warning',
          code: 'missing_structured_shot_language',
          message: `缺少结构化镜头语言字段: ${result.missingStructuredFields.join(', ')}`,
          path: promptPath || undefined,
        });
      }

      totals.shots += 1;
      totals.errors += result.issues.filter((issue) => issue.level === 'error').length;
      totals.warnings += result.issues.filter((issue) => issue.level === 'warning').length;
      if (!promptPath) totals.missingPromptPath += 1;
      if (result.missingStructuredFields.length > 0) totals.missingStructuredFields += 1;
      constraints.push(result);
    });
  });

  return { constraints, totals };
}

// IPC 路由配置
const routes = {
  'project:readSettingsFile': async () => {
    try { return { success: true, data: readSettings(currentProjectPath) }; }
    catch (error) { return { success: false, error: error.message }; }
  },
  'project:saveSettingsFile': async (text, expected) => {
    try { return saveSettings(currentProjectPath, text, expected); }
    catch (error) { return { success: false, error: error.message }; }
  },
  'project:mutateAudio': async (chapterId, request) => {
    try {
      const root = currentProjectPath;
      if (!root) throw new Error('请先打开项目');
      let source;
      if (request?.action === 'add') {
        const result = await dialog.showOpenDialog({ title: '添加音频', properties: ['openFile'], filters: [{ name: '音频', extensions: ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'opus'] }] });
        if (result.canceled) return { success: false, canceled: true };
        source = result.filePaths[0];
      }
      if (root !== currentProjectPath) throw new Error('项目已切换，请重新添加音频');
      return { success: true, data: require('../services/audioTracks').mutateAudio(root, chapterId, request, source) };
    } catch (error) { return { success: false, error: error.message }; }
  },

  'project:importMedia': async (sources) => {
    try { return { success: true, data: importMedia(currentProjectPath, sources) }; }
    catch (error) { return { success: false, error: error.message }; }
  },
  'project:selectDirectory': async () => {
    try {
      const result = await selectDirectory();
      return { success: true, data: result };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },

  'project:openProject': async (projectPath) => {
    return await openProject(projectPath);
  },

  'project:createProject': async (parentPath, projectName, settings) => {
    return await createProject(parentPath, projectName, settings);
  },

  'project:getCurrentProject': async () => {
    try {
      const path = getCurrentProject();
      return { success: true, data: path };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },

  'project:loadProjectData': async () => {
    try {
      const data = await loadProjectData();
      return { success: true, data };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },

  'project:saveProjectData': async (type, data) => {
    return await saveProjectData(type, data);
  },

  'project:deleteProjectData': async (type, params) => {
    return await deleteProjectData(type, params);
  },

  'project:getProjectCover': async () => {
    try {
      const cover = getProjectCover();
      return { success: true, data: cover };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },

  'project:getShotConstraints': async () => {
    try {
      return { success: true, data: collectShotConstraints() };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },

  'project:checkContinuity': async (options = {}) => {
    try {
      if (!currentProjectPath) throw new Error('未打开任何项目');
      return {
        success: true,
        data: checkProjectContinuity({
          projectPath: currentProjectPath,
          chapterId: options && options.chapterId,
        }),
      };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },

  'project:listGenerationLogs': async (options) => {
    try {
      return { success: true, data: listGenerationLogs(currentProjectPath, options) };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },

  'project:getGenerationLog': async (logPath) => {
    try {
      return { success: true, data: readGenerationLog(currentProjectPath, logPath) };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },
};

module.exports = {
  setCurrentProject,
  getCurrentProject,
  selectDirectory,
  openProject,
  createProject,
  ensureProjectAgentsGuide,
  loadProjectData,
  saveProjectData,
  deleteProjectData,
  getProjectCover,
  collectShotConstraints,
  checkProjectContinuity,
  listGenerationLogs,
  readGenerationLog,
  routes,
};
