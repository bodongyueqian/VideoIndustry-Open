/**
 * Handlers 模块统一导出
 * 集中管理所有 IPC 处理器
 */

const windowHandlers = require('./window');
const videoHandlers = require('./video');
const codeHandlers = require('./code');
const projectHandlers = require('./project');
const configHandlers = require('./config');

// 合并所有路由配置
const allRoutes = {
  ...windowHandlers.routes,
  ...videoHandlers.routes,
  ...codeHandlers.routes,
  ...projectHandlers.routes,
  ...configHandlers.routes,
};

module.exports = {
  // 导出所有函数（用于直接调用）
  ...windowHandlers,
  ...videoHandlers,
  ...codeHandlers,
  project: projectHandlers,
  config: configHandlers,
  
  // 导出路由配置（用于自动注册）
  routes: allRoutes,
};
