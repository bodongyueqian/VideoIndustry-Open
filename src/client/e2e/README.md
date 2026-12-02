# 本地 Electron 验收

先运行 npm run build，然后准备至少两章、第一章两个视频镜头、第二章一个镜头和 assets/global.png 的临时 fixture。另需 assets/portrait.png（竖图）、assets/preview-video.mp4 与 assets/preview-audio.wav，根目录放 dropped.png 供真实拖放入口复制检查。不要使用用户项目。

```bash
VIDEOINDUSTRY_UI_FIXTURE_ROOT=/absolute/temporary/root npm run test:e2e:ui -- --production --project /absolute/temporary/root/preview-project
```

capture-ui.js 使用真实主入口、preload、IPC、媒体协议和文件监听，从生产 file:// 加载；检查章节隔离、全局裸媒体、DOM drop 事件到真实主进程复制/重名保护、配置入口移除、资产图片/视频/音频中央预览、无标题文字的融合标题栏、File 打开工程入口、章节动态更新、播放按钮居中和时间轴几何。报告及截图输出到 test-output/chapter-workspace-*。不启动服务端、不连接 Agent、不调用付费生成。原 ACP 生成验收脚本已移除。

## 章节播放结束回归

构建后运行 `npx electron e2e/chapter-playback.js`。脚本自行生成临时两章项目和短视频，使用真实生产 Electron 验证镜头连续播放、章节结束停止且最后镜头不循环、进度更新与 ended 重复通知不会恢复播放、末尾再次点击播放从章首重播、章节切换暂停和单镜头章节结束。用户项目不参与验证。
