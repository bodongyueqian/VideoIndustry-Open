# VideoIndustry 协作说明

先阅读 [README](README.md) 和 [本地架构](docs/product/open-source-architecture.md)。应用通过 Electron 主进程处理文件和媒体，React 通过受控 preload 接口调用；Agent 在应用外编辑项目文件，不在桌面端运行或管理会话。

- 变更工作流或项目格式时，同步对应产品文档、数据结构、实现及测试，优先兼容旧工程。
- 不提交用户工程、私密配置、凭据、私有素材、生成物或本地缓存。
- 改动后运行 `cd src/client && npm test -- --runInBand && npm run build`。端到端验收只使用临时测试工程。
