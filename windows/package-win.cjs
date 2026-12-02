const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const { version } = require('./package.json');
const payload = path.resolve(__dirname, 'dist/win-unpacked');
const output = path.resolve(__dirname, 'dist', 'LifeSHOW-Setup-' + version + '-x64.exe');
const removeFile = path.resolve(__dirname, 'dist', 'uninstall-files.nsh');

function commands(directory, prefix = '') {
  const result = [];
  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    const relative = prefix + '\\' + item.name;
    if (item.isDirectory()) {
      result.push(...commands(path.join(directory, item.name), relative), 'RMDir "$INSTDIR' + relative + '"');
    } else {
      result.push('Delete "$INSTDIR' + relative + '"');
    }
  }
  return result;
}
fs.writeFileSync(removeFile, commands(payload).join('\n') + '\n');
const define = process.platform === 'win32' ? '/D' : '-D';
const result = spawnSync(process.env.MAKENSIS || 'makensis', [
  define + 'APP_DIR=' + payload, define + 'OUTPUT_FILE=' + output,
  define + 'REMOVE_FILE=' + removeFile, define + 'APP_VERSION=' + version,
  path.join(__dirname, 'installer.nsi')
], { cwd: __dirname, stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
