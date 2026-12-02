# {{TITLE}} · VideoIndustry 创作项目

本目录就是项目本体；软件只读写、预览和导出本地文件，Agent 在外部创作。

## 项目文件

story.md 保存完整故事，story.json 保存章节索引。chapters/ 存同名 Markdown 剧本与 JSON 时间线；assets/characters、locations、props 存全局资产；scenes/<chapter_id>/ 存镜头提示词与媒体；outputs/ 存成片。settings.json 是创作设置唯一入口。格式细节见 PROJECT_FORMAT.md。

所有媒体引用用项目内相对路径。不要读取或创建 .env，不写入密钥，不改变无关项目，不把长故事塞入 JSON。更新既有文件保留未知字段；JSON 使用临时文件加原子替换，先完成媒体再更新引用。

## 制作顺序

1. 先创作并保存 story.md，建立 story.json。用户给定原文则保留原文，改编另存章节剧本。
2. 编写章节 Markdown，将章节拆成叙事场景，再拆成镜头；建立章节 JSON 时间线和每镜头 prompt JSON。场景可含多个镜头。
3. 固定 settings.json 的风格、画幅、年代与地域。建立角色外观、配色、服饰、比例、性格和地点空间布局；角色与空背景板分别生成，地点图不混入角色。
4. 图片、视频及语音统一使用本机百炼 CLI（bl / bailian）。先核对 `bl image generate --help`、`bl image edit --help`、`bl video generate --help`，不要猜测参数或改用其他生成渠道。CLI 自行管理认证；不要输出凭据、完整配置或开启 verbose。
5. 先生成少量角色与背景板并检查一致性，再用 `bl image edit` 的多个 `--image` 将角色参考图与地点背景合成为镜头首帧。保持角色外观、相对大小、左右位置、光线和行动方向；不要每镜头重新随机设计角色。
6. 首帧真实落盘后写 reference_image、reference_images、first_frame；核对描述、画面及连续性。用户确认首帧和镜头描述后再生成视频；若用户已经明确批准具体首帧则沿用，不重复确认。
7. 使用 `bl video generate --image <首帧> ...` 生成镜头视频；先贯通一个短镜头再扩展。异步任务保存 task ID，续查原任务，不因超时盲目重复付费提交。
8. 媒体下载到 assets/ 或 scenes/，检查能打开、尺寸和实际时长，再登记 timeline.file_path 和 duration。图片预览可以先指向真实首帧，视频完成后换成 mp4。不存在的文件不填为成功，静帧拼接不能称为 AI 生成视频。
9. 运行本地校验并处理错误。在软件打开本目录，检查章节、资产、首帧、视频播放和文件监听。生成记录写 .videoindustry/logs/，阶段进度与待办写 PROGRESS.md，失败时保留已有媒体。

## 百炼 CLI 调用方式

以当前 --help 为准；本机已核对的参数入口为：

- `bl image generate --prompt <描述> --size 16:9 --out-dir <目录> --out-prefix <稳定ID>`
- `bl image edit --image <背景图> --image <角色图> --prompt <镜头合成指令> --size 16:9 --out-dir <目录> --out-prefix <镜头ID>`，多角色继续重复 --image。
- `bl video generate --image <首帧> --prompt <运动描述> --duration 5 --resolution 720P --download <本地mp4>`

CLI 实际输出名可能带序号；核对下载结果后再使用最终相对路径。付费生成范围依据当前用户授权，不把初始化或打开目录当成生成授权；记录所选模型和任务 ID，不记录密钥。若未认证则说明具体阻塞，不遍历其他账户凭据。

## 本地只读校验

{{VALIDATION}}

本地校验不调用生成服务；存在尚未生成的媒体时如实列为待办。
