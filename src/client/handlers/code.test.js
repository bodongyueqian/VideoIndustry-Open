/**
 * Code 执行模块测试
 */

const { executeCode } = require('./code');
const fs = require('fs');
const path = require('path');
const os = require('os');

describe('Code 执行模块', () => {
  let testRootDir;
  
  beforeEach(() => {
    // 为每个测试创建临时目录
    testRootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'code-test-'));
  });
  
  afterEach(() => {
    // 清理测试目录
    if (fs.existsSync(testRootDir)) {
      fs.rmSync(testRootDir, { recursive: true, force: true });
    }
  });
  
  test('测试1: 创建、读取、修改、再读取 JSON 文件', () => {
    const code = `
      // 1. 创建并写入 JSON 文件
      const data = {
        name: '测试用户',
        age: 25,
        hobbies: ['编程', '阅读']
      };
      fs.writeJSON('test.json', data);
      
      // 2. 读取 JSON 文件并验证
      const readData = fs.readJSON('test.json');
      if (readData.name !== '测试用户') {
        throw new Error('读取的数据不正确');
      }
      if (readData.age !== 25) {
        throw new Error('年龄不正确');
      }
      
      // 3. 修改数据
      readData.age = 26;
      readData.hobbies.push('旅行');
      readData.city = '北京';
      
      // 4. 再次写入
      fs.writeJSON('test.json', readData);
      
      // 5. 再次读取并验证
      const finalData = fs.readJSON('test.json');
      if (finalData.age !== 26) {
        throw new Error('修改后的年龄不正确');
      }
      if (finalData.hobbies.length !== 3) {
        throw new Error('爱好数量不正确');
      }
      if (finalData.city !== '北京') {
        throw new Error('城市信息不正确');
      }
      
      // 返回最终数据以供验证
      finalData;
    `;
    
    const result = executeCode(testRootDir, code);
    
    expect(result.success).toBe(true);
    expect(result.result).toBeDefined();
    expect(result.result.name).toBe('测试用户');
    expect(result.result.age).toBe(26);
    expect(result.result.hobbies).toEqual(['编程', '阅读', '旅行']);
    expect(result.result.city).toBe('北京');
    
    // 验证文件确实被创建
    const filePath = path.join(testRootDir, 'test.json');
    expect(fs.existsSync(filePath)).toBe(true);
    
    // 验证文件内容
    const fileContent = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    expect(fileContent.name).toBe('测试用户');
    expect(fileContent.age).toBe(26);
  });
  
  test('测试2: 删除文件', () => {
    // 先创建一个文件
    const testFile = path.join(testRootDir, 'to-delete.json');
    fs.writeFileSync(testFile, JSON.stringify({ test: 'data' }), 'utf-8');
    expect(fs.existsSync(testFile)).toBe(true);
    
    const code = `
      // 验证文件存在
      if (!fs.exists('to-delete.json')) {
        throw new Error('文件不存在');
      }
      
      // 删除文件
      fs.deleteFile('to-delete.json');
      
      // 验证文件已被删除
      if (fs.exists('to-delete.json')) {
        throw new Error('文件删除失败');
      }
      
      'success';
    `;
    
    const result = executeCode(testRootDir, code);
    
    expect(result.success).toBe(true);
    expect(result.result).toBe('success');
    
    // 验证文件确实被删除
    expect(fs.existsSync(testFile)).toBe(false);
  });
  
  test('测试3: 删除根目录外的文件失败', () => {
    // 在根目录外创建一个文件
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'outside-'));
    const outsideFile = path.join(outsideDir, 'secret.json');
    fs.writeFileSync(outsideFile, JSON.stringify({ secret: 'data' }), 'utf-8');
    
    try {
      const code = `
        // 尝试删除根目录外的文件
        fs.deleteFile('../outside-${path.basename(outsideDir)}/secret.json');
        'should not reach here';
      `;
      
      const result = executeCode(testRootDir, code);
      
      // 应该执行失败
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Access denied|outside the root directory/i);
      
      // 验证文件仍然存在
      expect(fs.existsSync(outsideFile)).toBe(true);
    } finally {
      // 清理外部目录
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }
  });
  
  test('测试4: 使用绝对路径尝试访问根目录外的文件失败', () => {
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'outside-'));
    const outsideFile = path.join(outsideDir, 'secret.json');
    fs.writeFileSync(outsideFile, JSON.stringify({ secret: 'data' }), 'utf-8');
    
    try {
      const code = `
        // 尝试使用绝对路径访问根目录外的文件
        fs.readJSON('${outsideFile.replace(/\\/g, '\\\\')}');
        'should not reach here';
      `;
      
      const result = executeCode(testRootDir, code);
      
      // 应该执行失败
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Access denied|outside the root directory/i);
      
      // 验证文件仍然存在
      expect(fs.existsSync(outsideFile)).toBe(true);
    } finally {
      // 清理外部目录
      fs.rmSync(outsideDir, { recursive: true, force: true });
    }
  });
  
  test('测试5: 在子目录中创建和操作文件', () => {
    const code = `
      // 创建子目录
      fs.createDir('subdir/nested');
      
      // 在子目录中写入文件
      const data = { level: 'nested', value: 123 };
      fs.writeJSON('subdir/nested/data.json', data);
      
      // 读取验证
      const readData = fs.readJSON('subdir/nested/data.json');
      if (readData.level !== 'nested' || readData.value !== 123) {
        throw new Error('数据不匹配');
      }
      
      readData;
    `;
    
    const result = executeCode(testRootDir, code);
    
    expect(result.success).toBe(true);
    expect(result.result.level).toBe('nested');
    expect(result.result.value).toBe(123);
    
    // 验证目录和文件确实被创建
    const filePath = path.join(testRootDir, 'subdir', 'nested', 'data.json');
    expect(fs.existsSync(filePath)).toBe(true);
  });
  
  test('测试6: 代码执行超时保护', () => {
    const code = `
      // 无限循环
      while(true) {
        // 永远不会结束
      }
    `;
    
    const result = executeCode(testRootDir, code);
    
    // 应该因超时而失败
    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
  });
  
  test('测试7: 删除目录', () => {
    const code = `
      // 创建目录结构
      fs.createDir('dir1/dir2');
      fs.writeJSON('dir1/file1.json', { a: 1 });
      fs.writeJSON('dir1/dir2/file2.json', { b: 2 });
      
      // 验证存在
      if (!fs.exists('dir1/file1.json')) throw new Error('文件不存在');
      if (!fs.exists('dir1/dir2/file2.json')) throw new Error('文件不存在');
      
      // 递归删除目录
      fs.deleteDir('dir1', true);
      
      // 验证已删除
      if (fs.exists('dir1')) throw new Error('目录删除失败');
      
      'success';
    `;
    
    const result = executeCode(testRootDir, code);
    
    expect(result.success).toBe(true);
    expect(result.result).toBe('success');
    
    // 验证目录确实被删除
    const dirPath = path.join(testRootDir, 'dir1');
    expect(fs.existsSync(dirPath)).toBe(false);
  });
});

