// @arch docs/src/client/架构设计.md
// @doc docs/product/features/video-export.md
const path = require('node:path');
const { makeExportPlan, renderExport } = require('../services/videoExport');

function registerVideoExportIpc({ ipcMain, dialog, BrowserWindow, shell, project }) {
  const jobs = new Map();
  const results = new Map();
  ipcMain.handle('video:export', async (event, options = {}) => {
    const sender = event.sender;
    if (jobs.has(sender.id)) return { success: false, message: '已有视频正在导出' };
    const controller = new AbortController();
    jobs.set(sender.id, controller);
    const stop = () => controller.abort();
    sender.once('destroyed', stop);
    try {
      const root = project.getCurrentProject();
      if (!root) throw new Error('请先打开项目');
      const data = await project.loadProjectData();
      const plan = makeExportPlan(data, root, options);
      const title = options.scope === 'project' ? (data.settings?.project_name || data.story?.title || '项目') : plan.chapters[0].title;
      const selected = await dialog.showSaveDialog(BrowserWindow.fromWebContents(sender), {
        title: '导出视频', buttonLabel: '导出',
        defaultPath: path.join(root, 'outputs', `${String(title).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')}.mp4`),
        filters: [{ name: 'MP4 视频', extensions: ['mp4'] }],
      });
      if (selected.canceled || !selected.filePath || controller.signal.aborted) return { success: false, canceled: true };
      const outputPath = /\.mp4$/i.test(selected.filePath) ? selected.filePath : `${selected.filePath}.mp4`;
      // Save dialog normally creates the chosen parent; the suggested outputs directory may be new.
      require('node:fs').mkdirSync(path.dirname(outputPath), { recursive: true });
      const result = await renderExport(plan, outputPath, {
        signal: controller.signal,
        onProgress: (progress) => { if (!sender.isDestroyed()) sender.send('video:exportProgress', progress); },
      });
      results.set(sender.id, outputPath);
      return result;
    } catch (error) {
      return { success: false, canceled: controller.signal.aborted, message: error.message };
    } finally {
      jobs.delete(sender.id);
      sender.removeListener('destroyed', stop);
    }
  });
  ipcMain.handle('video:cancelExport', (event) => {
    jobs.get(event.sender.id)?.abort();
    return { success: true };
  });
  ipcMain.handle('video:revealExport', (event) => {
    const file = results.get(event.sender.id);
    if (file) shell.showItemInFolder(file);
    return { success: Boolean(file) };
  });
}
module.exports = { registerVideoExportIpc };
