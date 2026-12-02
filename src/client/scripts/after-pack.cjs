// Keep the validator available to external Node without excluding runtime modules from asar.
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
module.exports = async context => {
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  const resources = context.electronPlatformName === 'darwin'
    ? path.join(app, 'Contents', 'Resources') : path.join(context.appOutDir, 'resources');
  fs.cpSync(path.join(context.packager.projectDir, 'dist-main'), path.join(resources, 'project-tools'), {recursive:true});
  if (context.electronPlatformName !== 'darwin') return;
  execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', app], {stdio:'inherit'});
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app], {stdio:'inherit'});
};
