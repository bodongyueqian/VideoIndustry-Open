---
name: videoindustry
description: 初始化和制作 VideoIndustry 本地故事视频项目，生成项目 AGENTS.md、目录和配置，按故事、章节、场景、资产、首帧、视频流程调用百炼 CLI 并写回可预览项目。
---

# VideoIndustry

用于创作项目，不用于修改 VideoIndustry 软件源码。桌面端是本地文件查看与预览工具，外部 Agent 负责创作及百炼 CLI 调用。

## 初始化与启动

用 `node scripts/init-project.cjs --project <新目录> --title <标题> [--validator <project-cli/index.js>]` 初始化。只创建新目录，已存在则拒绝覆盖。初始化后首先读取项目 AGENTS.md；制作规范以该文件为入口，格式细节见 [项目格式](references/project-format.md)。

macOS 用 `open -na VideoIndustry --args --project "/项目绝对路径"`（或用户指定的 .app 路径）启动并直接打开项目。应用已运行时同一命令会切换工程；也可用 File → 打开工程。软件不启动 Agent，不维护最近项目列表。不要依赖开发服务器。

## 制作

按项目 AGENTS.md 执行。用户要求试跑时，先用一章节、少量场景和镜头贯通；单镜头视频验证成功再扩大。保留故事原文、剧本、资产定义和生成提示词。实际图片、视频、语音统一使用百炼 CLI（bl / bailian），不要自动改用 API 脚本、其他生成工具或软件内 Provider。

每次更新先落盘媒体、核对实际文件，再更新关联 JSON。记录进度、任务 ID、失败和待办；没有真实媒体时明确标记未生成。付费调用范围沿用用户本次明确授权，打开或初始化目录本身不代表授权生成。若项目已有首帧确认规则，先遵守该规则；已有明确批准则继续，不重复确认。
