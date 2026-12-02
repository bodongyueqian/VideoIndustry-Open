/**
 * 配置模块
 * 提供全局配置和跨平台路径管理
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const DEFAULT_GLOBAL_SETTINGS = {
  version: '1.0.0',
  language: 'zh-CN',
  theme: 'system',
};

/**
 * 获取跨平台的应用数据目录路径
 * @returns {string} 应用数据目录路径
 */
function getAppDataDir() {
  if (process.env.VIDEOINDUSTRY_CONFIG_HOME) {
    if (!fs.existsSync(process.env.VIDEOINDUSTRY_CONFIG_HOME)) {
      fs.mkdirSync(process.env.VIDEOINDUSTRY_CONFIG_HOME, { recursive: true });
    }
    return process.env.VIDEOINDUSTRY_CONFIG_HOME;
  }
  const platform = os.platform();
  let baseDir;

  if (platform === 'win32') {
    baseDir = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  } else if (platform === 'darwin') {
    baseDir = path.join(os.homedir(), 'Library', 'Application Support');
  } else {
    baseDir = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
  }

  const appDataDir = path.join(baseDir, 'VideoIndustry');
  if (!fs.existsSync(appDataDir)) {
    fs.mkdirSync(appDataDir, { recursive: true });
  }
  return appDataDir;
}

/**
 * 获取跨平台的缓存目录路径
 * @returns {string} 缓存目录路径
 */
function getCacheDir() {
  const cacheDir = path.join(getAppDataDir(), '.cache');
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  return cacheDir;
}

/**
 * 获取 timbres.json 文件的本地缓存路径
 * @returns {string} 文件路径
 */
function getTimbresFilePath() {
  return path.join(getCacheDir(), 'timbres.json');
}

function getGlobalSettingsFilePath() {
  return path.join(getAppDataDir(), 'global-settings.json');
}

function normalizeTheme(theme) {
  return ['light', 'dark', 'system'].includes(theme) ? theme : DEFAULT_GLOBAL_SETTINGS.theme;
}

function normalizeLanguage(language) {
  return ['zh-CN', 'en-US'].includes(language) ? language : DEFAULT_GLOBAL_SETTINGS.language;
}

function normalizeGlobalSettings(input = {}) {
  // Only presentation preferences belong to the app. Model credentials remain
  // in the external tools' own configuration and never cross renderer IPC.
  return {
    version: DEFAULT_GLOBAL_SETTINGS.version,
    language: normalizeLanguage(input.language),
    theme: normalizeTheme(input.theme),
    ...(typeof input.updatedAt === 'string' ? { updatedAt: input.updatedAt } : {}),
  };
}

function readGlobalSettings() {
  const filePath = getGlobalSettingsFilePath();
  if (!fs.existsSync(filePath)) return normalizeGlobalSettings({});
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return normalizeGlobalSettings(parsed);
  } catch (error) {
    return normalizeGlobalSettings({});
  }
}

function saveGlobalSettings(input = {}) {
  const filePath = getGlobalSettingsFilePath();
  const current = readGlobalSettings();
  const next = normalizeGlobalSettings({
    ...current,
    ...input,
    updatedAt: new Date().toISOString(),
  });
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2), 'utf-8');
  return normalizeGlobalSettings(next);
}

const routes = {
  'config:getGlobalSettings': async () => {
    try {
      return { success: true, data: readGlobalSettings() };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },
  'config:saveGlobalSettings': async (settings) => {
    try {
      return { success: true, data: saveGlobalSettings(settings) };
    } catch (err) {
      return { success: false, error: err.message };
    }
  },
};

module.exports = {
  DEFAULT_GLOBAL_SETTINGS,
  getAppDataDir,
  getCacheDir,
  getTimbresFilePath,
  getGlobalSettingsFilePath,
  readGlobalSettings,
  saveGlobalSettings,
  normalizeGlobalSettings,
  routes,
};
