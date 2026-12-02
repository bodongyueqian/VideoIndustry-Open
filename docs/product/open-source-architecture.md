# 开源版架构（当前）

VideoIndustry 是本地优先的 Electron 桌面章节预览与资产工具。当前信息架构及验收以 [章节工作区](features/chapter-workspace.md) 为准。

React -> preload IPC -> Electron 主进程 -> 项目文件、媒体、只读校验、ffmpeg。原生 Codex / Claude 等 Agent 在外部编辑同一项目目录，文件监听驱动界面更新。桌面端不启动 Agent、不内嵌对话、不管理会话，无 ACP 或旧 CLI 回退，无生成 Provider、厂商表单或凭据管理。

settings.json 是唯一当前创作配置；videoindustry.json 保留兼容元信息。故事与章节 Markdown 保留给外部 Agent；脚本卡片来自当前章节 timeline shot。全局资产汇集所有章节引用、资产 JSON 和 assets 裸媒体。项目格式及路径规则见 [数据结构](数据结构设计.md)。

本地项目可复制、归档与版本管理。旧项目中的历史生成记录及 Provider 元数据不恢复旧运行链路。外部工具自行管理安装、认证、密钥与费用。

验收包括 npm test、npm run build 和临时两章节项目的真实 Electron file:// 检查：章节隔离、全局资产、拖放导入、文件监听、媒体覆写、播放和深色标题栏。应用启动无需后端或生成工具。

创作设置由外部编辑器或 Agent 维护；应用只监听并加载文件变化。详见 [配置文件边界](features/file-first-settings.md)。
