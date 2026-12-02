# 原生工程窗口与菜单

## 用户目标

macOS 顶部与创作工作区连成一个面，不再展示单独灰色系统标题条，不显示软件名；打开工程后在右侧内容区顶部居中显示项目名。保留原生红黄绿、窗口拖动和系统标题栏双击行为，不恢复返回、退出、设置工具栏。应用名称、打包身份与无障碍窗口名继续保留。

菜单栏 File → 打开工程…（CmdOrCtrl+O）在首页与已打开工程中都可选择另一个既有本地工程文件夹。取消不变；无效目录或读取失败显示原生错误提示，继续保留当前有效工程。

## 窗口与布局

- 主进程仅在 macOS 使用 `hiddenInset`，保留原生窗口框架和红黄绿，位置 x=14、y=12；其它系统继续使用标准原生标题栏。
- 原生窗口背景与 HTML 默认工作区背景都为 `#1a1a1a`，避免加载和调整大小时出现浅色底。
- `DesktopTitleBar` 在入口包裹 `App`。仅 macOS Electron 生效，顶部 38px 为无边框、无阴影的拖拽区，居中项目标题独立于预览元素标题；左侧 320px 底色与章节/资产侧栏相连，页面填满剩余高度。所有路由都预留红黄绿空间，避免遮住章节、资产或首页控件。
- 拖动和双击由 Electron 原生 `-webkit-app-region: drag` 区域处理，遵循系统双击标题栏偏好（默认缩放；用户可在系统中改为最小化或无操作），不额外注册可能重复触发的 DOM 双击处理。
- 不新增渲染 IPC；React Context 同步项目名，预览元素名以小字号放在预览区左上角；软件身份与可见标题条是不同层次。

原生行为依据：[Electron 自定义窗口交互](https://www.electronjs.org/docs/latest/tutorial/custom-window-interactions)、[窗口标题栏选项](https://github.com/electron/electron/blob/main/docs/api/structures/base-window-options.md)。

## 打开与兼容

原生菜单由 `handlers/nativeProjectWindow.js` 注册，保留 macOS 应用菜单以及 Edit / View / Window 原生 roles。目录选择器只允许打开文件夹，不提供创建目录选项。无窗口时创建一个窗口；重复快捷键不会叠加选择器。

菜单复用 `project.openProject`，不直接创建工程。有效候选必须是文件夹，包含现有且可读取的 JSON 对象 `settings.json`，兼容既有未知字段，不新增配置或 schema。工程完整读取成功后才更新项目协作指南；不读写最近项目列表。读取失败恢复之前的项目路径和 watcher；普通目录和损坏项目不会被初始化。

成功后主进程使用开发环境 `loadURL(/project?projectPath=…)`，生产环境 `loadFile(dist/index.html, { query: { projectPath }, hash: '/project' })` 进入所选工程。路径通过 URLSearchParams / Electron query 编码，兼容中文、空格和特殊符号。沿用既有项目加载与刷新 IPC，不增加渲染通信契约，不修改项目数据结构。

## 验证

2026-11-15 定向执行 `jest --runInBand handlers/nativeProjectWindow.test.js handlers/window.test.js --silent`，2 suites / 13 tests 通过。菜单测试使用 mock dialog 与真实 project handler，只读写系统临时 fixture 与隔离应用数据目录，覆盖：

- 原生菜单 roles 与 CmdOrCtrl+O；取消不切换、不重载。
- 连续打开和切换两个有效工程，生产 file 路由及无历史存储。
- 普通目录、损坏配置、数组配置、损坏故事及章节 JSON：原生错误反馈、保留当前项目/watcher、不创建配置或指南、不新增历史存储。
- 开发 HTTP 和强制生产 file 路由，中文与特殊字符路径编码。
- 重复快捷键、目录选择器错误，以及错误后的再次打开。

最终 build、完整测试及真实 Electron 原生操作验收由协调对话统一完成：检查顶部项目名居中且无软件名、红黄绿可用、拖动和双击缩放、首页与工程均不遮挡、File 菜单从首页和现有工程切换成功、取消/错误仍保留旧工程。此次定向验证未启动或重启共享应用、未改动真实用户工程。

## 简化启动与目录入口

启动后直接进入工作区；无项目时只显示居中的“打开项目”按钮。取消选择保持空态，打开失败显示原生错误框；已打开项目时失败或取消继续保留当前工程。移除独立首页、Logo、新建弹窗、最近项目卡片和首页外观偏好入口。File → 打开工程…与 CmdOrCtrl+O 始终可用，空态按钮经 preload 的 `window:openProject` 复用同一主进程选择器和校验逻辑。

正式启动支持 `--project <目录>`，也兼容位置目录参数；macOS 示例：`open -na VideoIndustry --args --project "/项目绝对路径"`。单实例转发启动参数，应用运行中再次调用可切换工程，macOS open-file 事件也复用同一打开流程。相对目录按调用进程工作目录解析，建议 skill 使用绝对路径。项目文件继续由外部 Agent 创建和维护。

当前工程路径只保存在主进程内存；不新增、读取或更新 recent-projects.json，不自动恢复上次工程。已有历史文件不再使用，不执行用户磁盘清理。项目 settings.json、媒体路径和 schema 不变；本次移除最近项目 IPC，保留创建项目底层兼容接口。

本轮验证：生产构建通过，排除并行开发的 videoExport.test.js 后 16 suites / 83 tests 通过；真实 Electron 临时工程验证空态、取消、按钮打开、启动目录参数、真实第二进程切换、错误保留工程及不生成历史列表。截图见 test-output/project-entry-empty.png（不提交）。


## 全屏布局

普通 macOS 窗口保留 38px 原生按钮与拖拽区域。原生全屏时，标题栏改为不占布局高度的覆盖层，左侧“章节 / 资产”从工作区顶部开始；项目名仍相对右侧内容区顶部居中，中央预览列单独预留 38px，避免遮挡图片。退出全屏恢复普通窗口布局。DesktopTitleBar 在挂载、窗口 resize 防抖和 focus 时复用 getFullscreenStatus 查询真实原生全屏状态，并在可见窗口中以 750ms 间隔补查，覆盖最大化进入全屏时不触发 resize 的情况，不用窗口尺寸猜测，也不新增 IPC。
