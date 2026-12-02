#!/usr/bin/env node
// Initializes a new file-first project; never merges into an existing directory.
const fs = require('node:fs');
const path = require('node:path');
function init(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!['--project', '--title', '--validator'].includes(argv[i]) || !argv[i + 1]) throw Error('Usage: --project <new directory> --title <title> [--validator <cli>]');
    opts[argv[i].slice(2)] = argv[i + 1];
  }
  if (!opts.project || !opts.title?.trim()) throw Error('project and title are required');
  const root = path.resolve(opts.project);
  const refs = path.join(__dirname, '..', 'references');
  const template = fs.readFileSync(path.join(refs, 'project-agents.md'), 'utf8');
  const format = fs.readFileSync(path.join(refs, 'project-format.md'), 'utf8');
  if (opts.validator && !fs.statSync(path.resolve(opts.validator)).isFile()) throw Error('Validator is not a file');
  const validation = opts.validator
    ? '```bash\nnode ' + JSON.stringify(path.resolve(opts.validator)) + ' check-continuity --project ' + JSON.stringify(root) + '\n```\n生成前另运行 check-generation --project <项目绝对路径> --prompt-path <镜头相对路径> --kind image 或 video。'
    : '尚未指定本机校验 CLI。请定位 VideoIndustry 安装附带的校验工具，或源码 src/client/dist-main/project-cli/index.js；不要编造路径。';
  // Non-recursive mkdir is an exclusive creation guard (also rejects symlinks).
  fs.mkdirSync(path.dirname(root), { recursive: true });
  fs.mkdirSync(root);
  for (const dir of ['chapters', 'assets/characters', 'assets/locations', 'assets/props', 'scenes', 'outputs', '.videoindustry/logs']) fs.mkdirSync(path.join(root, dir), { recursive: true });
  const json = (file, data) => fs.writeFileSync(path.join(root, file), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  json('videoindustry.json', {schema_version:'1.0.0', project_name:opts.title, created_with:'VideoIndustry', updated_at:new Date().toISOString()});
  json('settings.json', {project_name:opts.title, style_prompt:'', era:'', location:'', aspect_ratio:'16:9', language:'zh-CN'});
  json('story.json', {title:opts.title, summary:'', chapters:[]});
  fs.writeFileSync(path.join(root, 'story.md'), '# ' + opts.title + '\n\n', {flag:'wx'});
  fs.writeFileSync(path.join(root, 'AGENTS.md'), template.replaceAll('{{TITLE}}', opts.title).replace('{{VALIDATION}}', validation), {flag:'wx'});
  fs.writeFileSync(path.join(root, 'PROJECT_FORMAT.md'), format, {flag:'wx'});
  fs.writeFileSync(path.join(root, 'PROGRESS.md'), '# 制作进度\n\n已初始化，尚未创作故事或生成媒体。\n', {flag:'wx'});
  console.log(JSON.stringify({success:true, project:root}));
}
try { init(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
