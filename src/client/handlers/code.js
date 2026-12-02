/**
 * Code 执行模块
 * 提供安全的代码执行沙盒功能，限制文件操作范围
 */

const vm = require('vm');
const fs = require('fs');
const path = require('path');

/**
 * 验证路径是否在根目录内
 * @param {string} rootDir - 根目录绝对路径
 * @param {string} targetPath - 目标路径
 * @returns {string} 安全的绝对路径
 * @throws {Error} 如果路径在根目录外
 */
function validatePath(rootDir, targetPath) {
  // 将根目录转换为绝对路径
  const absoluteRootDir = path.resolve(rootDir);
  
  // 将目标路径转换为绝对路径
  const absoluteTargetPath = path.resolve(absoluteRootDir, targetPath);
  
  // 检查目标路径是否在根目录内
  if (!absoluteTargetPath.startsWith(absoluteRootDir + path.sep) && 
      absoluteTargetPath !== absoluteRootDir) {
    throw new Error(`Access denied: Path "${targetPath}" is outside the root directory`);
  }
  
  return absoluteTargetPath;
}

/**
 * 创建沙盒文件系统 API
 * @param {string} rootDir - 根目录
 * @returns {Object} 沙盒化的文件系统 API
 */
function createSandboxFS(rootDir) {
  return {
    /**
     * 读取 JSON 文件
     * @param {string} filePath - 相对于根目录的文件路径
     * @returns {Object} 解析后的 JSON 对象
     */
    readJSON(filePath) {
      const absolutePath = validatePath(rootDir, filePath);
      const content = fs.readFileSync(absolutePath, 'utf-8');
      return JSON.parse(content);
    },
    
    /**
     * 写入 JSON 文件
     * @param {string} filePath - 相对于根目录的文件路径
     * @param {Object} data - 要写入的 JSON 对象
     */
    writeJSON(filePath, data) {
      const absolutePath = validatePath(rootDir, filePath);
      // 确保目录存在
      const dir = path.dirname(absolutePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(absolutePath, JSON.stringify(data, null, 2), 'utf-8');
    },
    
    /**
     * 读取文件
     * @param {string} filePath - 相对于根目录的文件路径
     * @returns {string} 文件内容
     */
    readFile(filePath) {
      const absolutePath = validatePath(rootDir, filePath);
      return fs.readFileSync(absolutePath, 'utf-8');
    },
    
    /**
     * 写入文件
     * @param {string} filePath - 相对于根目录的文件路径
     * @param {string} content - 文件内容
     */
    writeFile(filePath, content) {
      const absolutePath = validatePath(rootDir, filePath);
      // 确保目录存在
      const dir = path.dirname(absolutePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(absolutePath, content, 'utf-8');
    },
    
    /**
     * 删除文件
     * @param {string} filePath - 相对于根目录的文件路径
     */
    deleteFile(filePath) {
      const absolutePath = validatePath(rootDir, filePath);
      if (fs.existsSync(absolutePath)) {
        fs.unlinkSync(absolutePath);
      }
    },
    
    /**
     * 删除目录
     * @param {string} dirPath - 相对于根目录的目录路径
     * @param {boolean} recursive - 是否递归删除
     */
    deleteDir(dirPath, recursive = false) {
      const absolutePath = validatePath(rootDir, dirPath);
      if (fs.existsSync(absolutePath)) {
        fs.rmSync(absolutePath, { recursive, force: true });
      }
    },
    
    /**
     * 创建目录
     * @param {string} dirPath - 相对于根目录的目录路径
     */
    createDir(dirPath) {
      const absolutePath = validatePath(rootDir, dirPath);
      if (!fs.existsSync(absolutePath)) {
        fs.mkdirSync(absolutePath, { recursive: true });
      }
    },
    
    /**
     * 检查文件或目录是否存在
     * @param {string} targetPath - 相对于根目录的路径
     * @returns {boolean} 是否存在
     */
    exists(targetPath) {
      try {
        const absolutePath = validatePath(rootDir, targetPath);
        return fs.existsSync(absolutePath);
      } catch (error) {
        return false;
      }
    },
  };
}

/**
 * 在沙盒环境中执行代码
 * @param {string} rootDir - 根目录，限制文件操作范围
 * @param {string} code - 要执行的 JavaScript 代码
 * @returns {Object} 执行结果 { success: boolean, result?: any, error?: string }
 */
function executeCode(rootDir, code) {
  try {
    // 验证根目录
    if (!rootDir || typeof rootDir !== 'string') {
      throw new Error('Invalid root directory');
    }
    
    if (!code || typeof code !== 'string') {
      throw new Error('Invalid code');
    }
    
    // 创建沙盒文件系统 API
    const sandboxFS = createSandboxFS(rootDir);
    
    // 创建沙盒上下文
    const sandbox = {
      fs: sandboxFS,
      console: console, // 允许使用 console
      JSON: JSON,       // 允许使用 JSON
      Math: Math,       // 允许使用 Math
      Date: Date,       // 允许使用 Date
      Array: Array,
      Object: Object,
      String: String,
      Number: Number,
      Boolean: Boolean,
      Error: Error,
      // 不提供 require、process 等危险 API
    };
    
    // 创建 VM 上下文
    const context = vm.createContext(sandbox);
    
    // 执行代码
    const result = vm.runInContext(code, context, {
      timeout: 5000, // 5秒超时
      displayErrors: true,
    });
    
    return {
      success: true,
      result: result,
    };
  } catch (error) {
    return {
      success: false,
      error: error.message,
    };
  }
}

// 路由配置
const routes = {
  'executeCode': executeCode,
};

module.exports = {
  executeCode,
  routes,
};

