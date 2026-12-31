const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { speechEnvironment, validWrapper, resolvePowerShellExecutable, edgeProgram, localPath,
  isInsideDirectory, externalProgram } = require('./local-process');

test('speech helpers inherit runtime settings but not unrelated credentials', () => {
  const source = { PATH: 'bin', HOME: 'home', COSYVOICE_TTS_URL: 'http://localhost:8765/tts',
    EXAMPLE_KEY: 'not-for-tools', NODE_OPTIONS: 'not-for-tools' };
  assert.deepEqual(speechEnvironment(false, source), { PATH: 'bin', HOME: 'home' });
  assert.deepEqual(speechEnvironment(true, source), { PATH: 'bin', HOME: 'home', COSYVOICE_TTS_URL: source.COSYVOICE_TTS_URL });
});

test('local speech program selection accepts trusted path shapes only', async () => {
  assert.equal(resolvePowerShellExecutable('relative'), 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.ok(validWrapper('D:\\Program Files\\Voice\\speak.ps1', 'win32'));
  for (const file of ['relative.ps1', 'C:relative.ps1', '//host/wrapper.ps1', 'D:\\tools\\file.cmd', 'D:\\file\n.ps1']) {
    assert.equal(validWrapper(file, 'win32'), false);
  }
  for (const file of ['edge-tts --version', './edge-tts.exe', 'D:\\tools\\reader.exe', '//host/edge-tts.exe']) {
    assert.equal(await edgeProgram(file, 'win32'), null);
  }
  assert.equal(await edgeProgram('/local/tools/edge-tts', 'darwin'), '/local/tools/edge-tts');
  assert.equal(await edgeProgram('edge-tts', 'win32', ';.;relative'), null);
});

test('Windows directory checks compare device aliases without accepting devices as local programs', async () => {
  const inside = (file, dir) => isInsideDirectory(file, dir, path.win32);
  for (const prefix of ['\\\\.\\', '\\\\?\\', '//./', '//?/']) {
    assert.equal(inside(prefix + 'c:/TEST/dir/../voice.ps1', 'C:\\Test'), true);
    assert.equal(inside('C:\\Test', prefix + 'C:\\test'), true);
    assert.equal(inside(prefix + 'C:\\Test2\\x', 'C:\\Test'), false);
    assert.equal(inside(prefix + 'C:\\Test\\..\\x', 'C:\\Test'), false);
    assert.equal(inside(prefix + 'unc/host/share/Test/x', '\\\\host\\share\\Test'), true);
    assert.equal(inside('\\\\host\\share\\Test\\x', prefix + 'UNC\\HOST\\share\\test'), true);
    assert.equal(inside(prefix + 'UNC\\host\\other\\Test\\x', '\\\\host\\share\\Test'), false);
    assert.equal(inside(prefix + 'pipe\\Test', prefix + 'pipe\\Test'), false);
    assert.equal(inside(prefix + 'C:Test', 'C:\\Test'), false);
    assert.equal(localPath(prefix + 'C:\\Test\\a.txt', 'win32'), false);
    assert.equal(validWrapper(prefix + 'C:\\Test\\a.ps1', 'win32'), false);
    assert.equal(await edgeProgram(prefix + 'C:\\Test\\edge-tts.exe', 'win32'), null);
    if (process.platform === 'win32') assert.equal(await externalProgram(prefix + 'pipe\\sample'), null);
  }
  assert.equal(inside('C:\\Test\\file\0name', 'C:\\Test'), false);
  assert.equal(isInsideDirectory('/Test/a', '/Test', path.posix), true);
  assert.equal(isInsideDirectory('/test/a', '/Test', path.posix), false);
});

test('Edge resolves the default program from an absolute PATH entry without executing it', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'reader-program-'));
  const file = path.join(dir, process.platform === 'win32' ? 'edge-tts.exe' : 'edge-tts');
  t.after(async () => { await fs.unlink(file); await fs.rmdir(dir); });
  await fs.writeFile(file, '');
  assert.equal(await edgeProgram('edge-tts', process.platform, ['.', dir].join(path.delimiter)), file);
});
