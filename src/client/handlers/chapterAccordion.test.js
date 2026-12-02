// @covers src/components/ScriptPanel.jsx
const path = require('path');
const { buildSync } = require('esbuild');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const bundle = buildSync({ entryPoints: [path.join(__dirname, '../src/components/ScriptPanel.jsx')], bundle: true, write: false, format: 'cjs', platform: 'node', loader: { '.css': 'empty' }, external: ['react', 'lucide-react'] });
const compiled = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, compiled, compiled.exports);
const ScriptPanel = compiled.exports.default;
const chapters = [
  { chapter_id: 'one', title: '第一章', scripts: [{ id: 'first-shot', title: '海边', content: '海边' }] },
  { chapter_id: 'two', title: '第二章', scripts: [{ id: 'second-shot', title: '灯塔', content: '灯塔' }] },
];

test.each([['one', 'first-shot', 'second-shot'], ['two', 'second-shot', 'first-shot']])('only the active chapter %s expands its own shots', (activeChapterId, visibleShot, hiddenShot) => {
  const html = renderToStaticMarkup(React.createElement(ScriptPanel, { activeTab: '章节', activeChapterId, chapters }));
  expect(html).toContain(`data-shot-id="${visibleShot}"`);
  expect(html).not.toContain(`data-shot-id="${hiddenShot}"`);
  expect(html.match(/aria-expanded="true"/g)).toHaveLength(1);
  expect(html.match(/aria-expanded="false"/g)).toHaveLength(1);
  expect(html).toContain('aria-controls="chapter-shots-one"');
  expect(html).toContain('id="chapter-shots-one"');
  expect(html).not.toContain('chapter-shot-heading');
});

test('an empty active chapter can still be expanded and clearly explains its empty state', () => {
  const html = renderToStaticMarkup(React.createElement(ScriptPanel, { activeTab: '章节', activeChapterId: 'empty', chapters: [{ chapter_id: 'empty', title: '空章节', scripts: [] }] }));
  expect(html).toContain('aria-expanded="true"');
  expect(html).toContain('当前章节暂无镜头');
});
