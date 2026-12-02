/**
 * Window 模块
 * 提供窗口相关的操作功能
 */

const { app, BrowserWindow } = require('electron');

/**
 * 切换全屏状态
 * @returns {Object} 当前全屏状态
 */
function toggleFullscreen() {
  const mainWindow = BrowserWindow.getFocusedWindow();
  if (mainWindow) {
    mainWindow.setFullScreen(!mainWindow.isFullScreen());
    return { isFullScreen: mainWindow.isFullScreen() };
  }
  return { isFullScreen: false };
}

/**
 * 获取当前全屏状态
 * @returns {Object} 当前全屏状态
 */
function quitApp() {
  app.quit();
  return { success: true };
}

function getFullscreenStatus() {
  const mainWindow = BrowserWindow.getFocusedWindow();
  if (mainWindow) {
    return { isFullScreen: mainWindow.isFullScreen() };
  }
  return { isFullScreen: false };
}

// 路由配置
const routes = {
  'toggle-fullscreen': toggleFullscreen,
  'get-fullscreen-status': getFullscreenStatus,
  'window:quitApp': quitApp,
};

module.exports = {
  toggleFullscreen,
  getFullscreenStatus,
  quitApp,
  routes,
};

