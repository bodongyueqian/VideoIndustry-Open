# 项目文件契约

目录结构及主要字段：

- videoindustry.json: schema_version="1.0.0", project_name, created_with, updated_at。
- settings.json: project_name, style_prompt, era, location, aspect_ratio, language。创作配置唯一入口，不存密钥或 Provider 配置。
- story.md 保存完整故事；story.json 为 {title, summary, chapters:[{chapter_id,title,summary}]}，数组决定章节顺序。
- chapters/chapter_001.md 保存章节剧本，按场景描述时间、地点、出场角色和行动；同名 JSON 为 {chapter_id,title,content_path,timeline:[],background_music:[]}。
- timeline 镜头为 {id,type:"shot",title,description,prompt_path,duration}，生成真实媒体后再添加 file_path。duration 数字表示秒，数组 [start,end] 表示裁剪范围。
- assets/characters、assets/locations、assets/props 下使用稳定 ID 命名 JSON；字段为 {id,name,type,description,image_prompt}，角色可加 profile_path 指向同名 Markdown。真实参考图落盘后加 reference_image。
- scenes/chapter_001/shot_001.json 保存 {image_prompt,video_prompt,shot_size,camera_angle,camera_motion,subject_action,scene_action,transition,mood,continuity_notes,duration,ratio,resolution}。使用 [资产名] 或 [asset:id] 引用全局资产。
- 已有参考图写入 reference_images 数组；合成首帧保存同名 .png，核验后写 first_frame；视频保存同名 .mp4，更新 timeline.file_path 和实际 duration。
- 场景是剧本中的叙事单元，可含多个镜头；当前软件按章节 timeline 播放，没有独立场景索引必填字段，不另造不被读取的主数据格式。
- 所有持久引用使用项目内相对路径。outputs/ 保存成片；.videoindustry/ 保存日志与进度。

JSON 不塞长篇故事。未知字段和旧数据保留。尚未生成的图像不填 reference_image；尚未生成的视频不登记为成功。可将首帧先登记为 timeline.file_path 用于图片预览，视频完成后替换为 mp4，并保留 first_frame。
