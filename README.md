# VideoIndustry

一个本地优先的 Electron 视频创作工作台。以 Markdown、JSON 和本地媒体保存视频工程，用桌面端预览章节、管理素材、播放和混合音轨、导出视频。Codex、Claude 等 Agent 可在应用外协作编辑项目文件；桌面端不运行 Agent，也不管理生成服务凭据。

## 本地开发

安装 Node.js 和 npm。媒体信息测试还需要系统 PATH 上有 ffprobe。

```bash
cd src/client
npm ci
npm start
```

```bash
npm test -- --runInBand
npm run build
```

无需启动后端、数据库或登录服务。外部生成工具的安装、认证与费用由各自的工具链管理。通过 [VideoIndustry 创作 Skill](skills/videoindustry/SKILL.md) 可以初始化本地工程。

## 文档

- [开源版架构](docs/product/open-source-architecture.md)
- [项目文件格式](docs/product/数据结构设计.md)
- [客户端架构](docs/src/client/架构设计.md)
- [Electron 验收](src/client/e2e/README.md)

## 许可

项目源码采用 [MIT License](LICENSE)。第三方依赖及其二进制文件适用各自的许可。此仓库不发布安装包。
