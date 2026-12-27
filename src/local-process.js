'use strict';

const path = require('path');
const fs = require('fs');
const os = require('os');
const { env: systemEnvironment } = require('process');

// Pass OS/runtime locations, not the parent application's full environment.
function speechEnvironment(wrapper = false, source = systemEnvironment) {
  const env = {};
  for (const [key, value] of Object.entries(source)) {
    if (/^(SystemRoot|WINDIR|PATH|PATHEXT|ProgramFiles(?:\(x86\))?|ProgramData|CommonProgramFiles|APPDATA|LOCALAPPDATA|HOME|USERPROFILE|TEMP|TMP|TMPDIR|LANG|LC_ALL|LC_CTYPE|SSL_CERT_FILE|SSL_CERT_DIR)$/i.test(key)
      || (wrapper && key === 'COSYVOICE_TTS_URL')) env[key] = value;
  }
  return env;
}

function localPath(file, platform = os.platform()) {
  if (typeof file !== 'string' || /[\0\r\n]/.test(file) || /^[/\\]{2}/.test(file)) return false;
  return platform === 'win32' ? /^[A-Za-z]:[\\/][^:]*$/.test(file) : path.posix.isAbsolute(file);
}

function resolvePowerShellExecutable(root = systemEnvironment.SystemRoot) {
  return path.win32.join(localPath(root, 'win32') ? root : 'C:\\Windows',
    'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}

function validWrapper(file, platform = os.platform()) {
  return localPath(file, platform) && /\.ps1$/i.test(file);
}

async function edgeProgram(file, platform = os.platform(), searchPath = systemEnvironment.PATH) {
  const windows = platform === 'win32';
  const paths = windows ? path.win32 : path.posix;
  const name = windows ? 'edge-tts.exe' : 'edge-tts';
  if (file !== 'edge-tts' && file !== name) {
    return localPath(file, platform) && (windows ? paths.basename(file).toLowerCase() : paths.basename(file)) === name
      ? file : null;
  }
  // Avoid the implicit Windows current-directory search and relative PATH entries.
  for (const entry of (searchPath || '').split(paths.delimiter)) {
    const dir = entry.replace(/^"(.*)"$/, '$1');
    if (!localPath(dir, platform)) continue;
    const candidate = paths.join(dir, name);
    try {
      if ((await fs.promises.stat(candidate)).isFile()) return candidate;
    } catch { /* An inaccessible PATH entry is not a candidate. */ }
  }
  return null;
}

module.exports = { speechEnvironment, localPath, resolvePowerShellExecutable, validWrapper, edgeProgram };
