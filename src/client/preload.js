const { contextBridge, ipcRenderer } = require('electron');

/**
 * API 路由定义
 * 将主进程的功能安全地暴露给渲染进程
 */
const apiRoutes = {
  // Hello 模块
  hello: () => ipcRenderer.invoke('hello'),
  
  // 窗口管理模块
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  getFullscreenStatus: () => ipcRenderer.invoke('get-fullscreen-status'),
  quitApp: () => ipcRenderer.invoke('window:quitApp'),
  
  // 全局配置模块
  getGlobalSettings: () => ipcRenderer.invoke('config:getGlobalSettings'),
  saveGlobalSettings: (settings) => ipcRenderer.invoke('config:saveGlobalSettings', settings),
  
  // 项目管理模块
  openProjectDialog: () => ipcRenderer.invoke('window:openProject'),
  selectDirectory: () => ipcRenderer.invoke('project:selectDirectory'),
  openProject: (projectPath) => ipcRenderer.invoke('project:openProject', projectPath),
  createProject: (parentPath, projectName, settings) => ipcRenderer.invoke('project:createProject', parentPath, projectName, settings),
  getCurrentProject: () => ipcRenderer.invoke('project:getCurrentProject'),
  onProjectChanged: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('project:changed', handler);
    return () => ipcRenderer.removeListener('project:changed', handler);
  },
  readSettingsFile: () => ipcRenderer.invoke('project:readSettingsFile'),
  saveSettingsFile: (text, expected) => ipcRenderer.invoke('project:saveSettingsFile', text, expected),
  mutateAudio: (chapterId, request) => ipcRenderer.invoke('project:mutateAudio', chapterId, request),
  importMedia: (paths) => ipcRenderer.invoke('project:importMedia', paths),
  loadProjectData: () => ipcRenderer.invoke('project:loadProjectData'),
  getShotConstraints: () => ipcRenderer.invoke('project:getShotConstraints'),
  checkContinuity: (options) => ipcRenderer.invoke('project:checkContinuity', options),
  listGenerationLogs: (options) => ipcRenderer.invoke('project:listGenerationLogs', options),
  getGenerationLog: (logPath) => ipcRenderer.invoke('project:getGenerationLog', logPath),
  saveProjectData: (type, data) => ipcRenderer.invoke('project:saveProjectData', type, data),
  deleteProjectData: (type, params) => ipcRenderer.invoke('project:deleteProjectData', type, params),
  getProjectCover: () => ipcRenderer.invoke('project:getProjectCover'),
  mergeVideos: (videoPaths, outputPath, options) => ipcRenderer.invoke('video:merge', videoPaths, outputPath, options),
  exportVideo: (options) => ipcRenderer.invoke('video:export', options),
  cancelVideoExport: () => ipcRenderer.invoke('video:cancelExport'),
  revealVideoExport: () => ipcRenderer.invoke('video:revealExport'),
  onVideoExportProgress: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('video:exportProgress', handler);
    return () => ipcRenderer.removeListener('video:exportProgress', handler);
  },
  onVideoExportRequested: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('video:requestExport', handler);
    return () => ipcRenderer.removeListener('video:requestExport', handler);
  },
  getVideoInfo: (videoPath) => ipcRenderer.invoke('video:info', videoPath),
  


};

// 将 API 暴露到渲染进程
contextBridge.exposeInMainWorld('electronAPI', apiRoutes);
