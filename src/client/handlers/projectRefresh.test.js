// @covers src/utils/projectRefresh.js, src/utils/mediaUrl.js
const fs = require('fs');
const path = require('path');
const { transformSync } = require('esbuild');
function loadUtility(name) {
  const source = fs.readFileSync(path.join(__dirname, '../src/utils', name), 'utf8');
  const module = { exports: {} };
  new Function('module', 'exports', transformSync(source, { format: 'cjs' }).code)(module, module.exports);
  return module.exports;
}
const { createProjectRefresh } = loadUtility('projectRefresh.js');
const { toMediaUrl } = loadUtility('mediaUrl.js');
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const snapshot = (data) => ({ project: { success: true, data }, constraints: { success: true, data: {} } });

describe('project refresh snapshot lifecycle', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  test('retains the previous snapshot while partially written JSON recovers with bounded retries', async () => {
    const apply = jest.fn();
    const onError = jest.fn();
    const load = jest.fn()
      .mockResolvedValueOnce(snapshot({ title: 'old' }))
      .mockResolvedValueOnce({ project: { success: false, error: 'Unexpected end of JSON' } })
      .mockResolvedValueOnce(snapshot({ chapters: [{ shot_prompt: { __read_error: 'partial shot JSON' } }] }))
      .mockResolvedValueOnce(snapshot({ title: 'new' }));
    const refresh = createProjectRefresh({ load, apply, onError, retryDelays: [10, 20] });
    refresh.request(); await flush();
    refresh.request(); await flush();
    expect(apply).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(10);
    expect(apply).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(20);
    expect(apply).toHaveBeenLastCalledWith(snapshot({ title: 'new' }));
    expect(onError).not.toHaveBeenCalled();
    refresh.dispose();
  });
  test('limits failed retries and recovers on a later change', async () => {
    const load = jest.fn().mockResolvedValue({ project: { success: false } });
    const apply = jest.fn(); const onError = jest.fn();
    const refresh = createProjectRefresh({ load, apply, onError, retryDelays: [10] });
    refresh.request(); await flush(); await jest.advanceTimersByTimeAsync(100);
    expect(load).toHaveBeenCalledTimes(2);
    expect(apply).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(1);
    load.mockResolvedValue(snapshot({ title: 'recovered' }));
    refresh.request(); await flush();
    expect(apply).toHaveBeenCalledTimes(1);
    refresh.dispose();
  });
  test('discards stale in-flight requests and cancels updates/retries on unmount', async () => {
    let finishOld;
    const load = jest.fn().mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve; }))
      .mockResolvedValue(snapshot({ title: 'latest' }));
    const apply = jest.fn();
    const refresh = createProjectRefresh({ load, apply });
    refresh.request(); refresh.request(); await flush();
    finishOld(snapshot({ title: 'stale' })); await flush();
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenLastCalledWith(snapshot({ title: 'latest' }));
    refresh.dispose(); refresh.request(); await jest.runAllTimersAsync();
    expect(load).toHaveBeenCalledTimes(2);
    const retryLoad = jest.fn().mockResolvedValue({ project: { success: false } });
    const retry = createProjectRefresh({ load: retryLoad, apply });
    retry.request(); await flush(); retry.dispose(); await jest.runAllTimersAsync();
    expect(retryLoad).toHaveBeenCalledTimes(1);
  });
});

test('local media URL changes revision, preserves encoded filenames, and leaves remote/data URLs alone', () => {
  const first = toMediaUrl('scenes/镜头 #1?.png', '/tmp/project', 1);
  const next = toMediaUrl('scenes/镜头 #1?.png', '/tmp/project', 2);
  expect(next).not.toBe(first);
  const parsed = new URL(next);
  expect(decodeURIComponent(parsed.pathname)).toBe('/tmp/project/scenes/镜头 #1?.png');
  expect(parsed.searchParams.get('revision')).toBe('2');
  expect(toMediaUrl('https://example.test/a.png', '', 2)).toBe('https://example.test/a.png');
  expect(toMediaUrl('data:image/png;base64,abcd', '', 2)).toBe('data:image/png;base64,abcd');
});
