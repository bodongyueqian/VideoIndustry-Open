// Local media revisions bypass Chromium's cache when an external tool overwrites a file.
export function toMediaUrl(filePath, projectPath = '', revision = 0) {
  if (!filePath || typeof filePath !== 'string') return '';
  const value = filePath.trim();
  if (!value) return '';
  if (/^(https?:|data:|blob:)/.test(value)) return value;
  let url = value;
  if (!/^(file:|videoindustry-media:)/.test(value)) {
    const absolute = value.startsWith('/') || !projectPath
      ? value : `${projectPath.replace(/\/$/, '')}/${value.replace(/^\.\//, '')}`;
    url = `videoindustry-media://local/${absolute.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')}`;
  }
  const parsed = new URL(url);
  parsed.searchParams.set('revision', String(revision));
  return parsed.href;
}
