# 视频导出

通过原生 File → 导出视频…（CmdOrCtrl+Shift+E）打开导出窗口，章节和资产工作区不显示导出图标，默认当前章节，可选整个项目和 720p/1080p；系统保存对话框选择 MP4 位置，默认建议项目 outputs。导出中显示阶段、百分比，可取消；完成后可在文件夹中显示，失败后可重试。切换章节、资产或文件监听刷新不重置导出任务。

导出由主进程读取当前项目快照，当前章节按 ID 选择；整个项目按 story.chapters 顺序，再追加未收录的实际章节，章节内按 timeline 顺序。空章节跳过，全空时报错。镜头 file_path/filePath/video_path 优先，其次 first_frame/firstFrame；显式声明但缺失的素材会阻止导出，不静默跳过。

数字 duration 为秒，数组 [start, end] 为源素材裁剪范围；未填默认 5 秒。图片按时长静置；视频超过时长截断，不足时长停留末帧、补静音；音频时间线项为黑屏加声音。章节 background_music 每条从章节起点循环至章节末尾，volume 默认 0.6，按原值与原声叠加，多条同时混合。保持原始画幅并加黑边到 settings.aspect_ratio 指定的成片画幅，未填为 16:9。输出为 30fps、H.264/yuv420p、AAC/48kHz 双声道 MP4，支持快速起播。

仅读取项目内普通本地媒体，真实路径校验阻止符号链接越界。使用打包的 ffmpeg-static，无系统 ffmpeg/ffprobe 前置依赖；安装包使用 app.asar.unpacked 中的可执行文件。先在目标目录下临时编码全部镜头、音乐和成片，成功后原子替换目标，失败/取消清理临时文件并保留原有目标。禁止覆盖正在导出的源素材。不改变项目 JSON 或源素材。

原生菜单通过 video:requestExport 事件通知当前窗口；preload 的 onVideoExportRequested 提供可清理的订阅，React 保留当前章节上下文并打开原有导出弹窗。无打开项目时菜单禁用。

IPC：video:export({ scope: 'chapter'|'project', chapterId?, resolution: '720p'|'1080p' }) 返回 {success, outputPath? , canceled?, message?}；video:exportProgress 为 {percent, label}；video:cancelExport 取消当前窗口的任务；video:revealExport 只定位当前窗口最近成功的导出文件。每窗口只允许一个任务，窗口销毁时取消任务。preload 只暴露上述明确接口，React 不读写文件或启动进程。

验收：真实 ffmpeg 生成混合图片/视频/音频与背景音乐成片，完整解码、检查时长和关键帧；覆盖章节顺序、裁剪、缺素材、非法时长、越界、失败、取消清理及防止覆盖源文件。真实生产 Electron 通过 File 菜单打开导出窗口、调用 preload 和主进程导出，验证成功、取消与失败反馈。

章节的叠加 `audio_tracks` 也参与混音，按 start 延迟、offset 读取源素材、duration 限定播放区间、volume 调整音量、loop 决定是否重复；不增加章节时长。预览和导出共用音轨时间投影，详见 [章节声音轨道](audio-tracks.md)。
