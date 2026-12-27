const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { speechEnvironment, validWrapper, resolvePowerShellExecutable, edgeProgram } = require('./local-process');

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

test('Edge resolves the default program from an absolute PATH entry without executing it', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'reader-program-'));
  const file = path.join(dir, process.platform === 'win32' ? 'edge-tts.exe' : 'edge-tts');
  t.after(async () => { await fs.unlink(file); await fs.rmdir(dir); });
  await fs.writeFile(file, '');
  assert.equal(await edgeProgram('edge-tts', process.platform, ['.', dir].join(path.delimiter)), file);
});
