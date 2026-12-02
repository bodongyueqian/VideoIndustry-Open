# VideoIndustry

[简体中文](README.md) · English

VideoIndustry is a local-first Electron workspace for video creation. Projects live in Markdown, JSON, and local media files. Use the desktop app to preview chapters, manage assets, mix audio tracks, and export video. External agents such as Codex and Claude Code can work on the same project files; the app does not run agents or manage generation credentials.

## Architecture

![VideoIndustry architecture: the desktop app and an external agent share a local project folder, and only the agent invokes generation tools](docs/images/architecture.en.png)

The desktop app imports media, previews chapters, mixes audio, exports video, and watches project files for changes. The external agent reads and writes the same folder using the project format, saving media before updating file references. The current VideoIndustry skill uses the Bailian CLI. Alternatives such as ComfyUI or other generation APIs require changes on the agent side; there is no in-app provider switch.

## Local development

Install Node.js and npm. Media metadata tests also require `ffprobe` on your system PATH.

```bash
cd src/client
npm ci
npm start
```

```bash
npm test -- --runInBand
npm run build
```

The app does not require a backend, database, or sign-in service. External generation tools handle their own setup, authentication, and billing. Use the [VideoIndustry creation skill](skills/videoindustry/SKILL.md) to initialize a local project.

## Documentation

- [Open-source architecture](docs/product/open-source-architecture.md) (Chinese)
- [Project file format](docs/product/数据结构设计.md) (Chinese)
- [Desktop client architecture](docs/src/client/架构设计.md) (Chinese)
- [Electron end-to-end checks](src/client/e2e/README.md) (Chinese)

## License

Project source code is licensed under the [MIT License](LICENSE). Third-party dependencies and binaries are subject to their own licenses. This repository does not publish installers.
