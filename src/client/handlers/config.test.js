// @covers ./config.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { getGlobalSettingsFilePath, readGlobalSettings, saveGlobalSettings } = require('./config');

describe('local presentation preferences', () => {
  let configPath;
  let previousHome;
  beforeEach(() => {
    previousHome = process.env.VIDEOINDUSTRY_CONFIG_HOME;
    configPath = fs.mkdtempSync(path.join(os.tmpdir(), 'vi-settings-'));
    process.env.VIDEOINDUSTRY_CONFIG_HOME = configPath;
  });
  afterEach(() => {
    if (previousHome === undefined) delete process.env.VIDEOINDUSTRY_CONFIG_HOME;
    else process.env.VIDEOINDUSTRY_CONFIG_HOME = previousHome;
    fs.rmSync(configPath, { recursive: true, force: true });
  });
  it('preserves theme/language while discarding legacy model settings and secrets', () => {
    fs.writeFileSync(getGlobalSettingsFilePath(), JSON.stringify({ language: 'en-US', theme: 'light', provider: { apiKey: 'obsolete-test-secret', videoModel: 'old-model' } }));
    expect(readGlobalSettings()).toEqual({ version: '1.0.0', language: 'en-US', theme: 'light' });
    const saved = saveGlobalSettings({ theme: 'dark', provider: { apiKey: 'ignored-secret' } });
    expect(saved).toMatchObject({ theme: 'dark', language: 'en-US' });
    expect(fs.readFileSync(getGlobalSettingsFilePath(), 'utf8')).not.toMatch(/provider|secret|old-model/);
  });
  it('falls back for malformed settings and unsupported preferences', () => {
    fs.writeFileSync(getGlobalSettingsFilePath(), '{broken');
    expect(readGlobalSettings()).toMatchObject({ theme: 'system', language: 'zh-CN' });
    expect(saveGlobalSettings({ theme: 'unknown', language: 'unknown' })).toMatchObject({ theme: 'system', language: 'zh-CN' });
  });
});
