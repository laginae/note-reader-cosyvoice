const { buildSync } = require('esbuild');
const path = require('node:path');
const local = require('../package.json').dependencies['@laginae/note-reader-core'] === 'file:../note-reader-core';
if (local) {
  require(path.resolve(__dirname,'../../note-reader-core/scripts/check-local-core.cjs')).checkLocalCore(path.resolve(__dirname,'..'));
}
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const notice = fs.readFileSync(path.join(root, 'docs/licenses/readability.txt'), 'utf8').replace(/\r\n/g, '\n');
const optionalNotices = ['htmlparser2/LICENSE'].filter(file => fs.existsSync(path.join(root, 'node_modules', file)));
const pdfNotices = ['pdf-lib/LICENSE.md', '@pdf-lib/standard-fonts/LICENSE.md', '@pdf-lib/upng/LICENSE', 'pako/LICENSE', 'tslib/LICENSE.txt', 'ws/LICENSE', ...optionalNotices]
  .map(file => `${file}\n${fs.readFileSync(path.join(root, 'node_modules', file), 'utf8')}`).join('\n\n').replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '');
const guest = buildSync({
  absWorkingDir: root, entryPoints: ['src/web-document.js'], bundle: true,
  platform: 'browser', format: 'iife', globalName: 'NoteReaderWebDocument', charset: 'utf8',
  target: 'es2020', write: false, minify:true, legalComments: 'inline', logLevel: 'warning',
}).outputFiles[0].text;
const options = {
  absWorkingDir: root, entryPoints: ['src/main.js'], bundle: true,
  external: ['obsidian', '@codemirror/state', '@codemirror/view'], platform: 'node', format: 'cjs', target: 'es2020',
  outfile: 'main.js', logLevel: 'warning', charset: 'utf8',
  define: { __NOTE_READER_WEB_GUEST__: JSON.stringify(guest),
    'process.env.WS_NO_BUFFER_UTIL': 'true', 'process.env.WS_NO_UTF_8_VALIDATE': 'true' },
  footer: { js: `/*!\n${notice}\n${pdfNotices}\n*/` },
};
// A local patch build has no release assets of its own.
buildSync({ ...options, dropLabels: ['COZY_TEST'], define: {
  ...options.define, __COZY_OCR_TAG__: local ? JSON.stringify('3.3.2') : 'undefined',
} });
buildSync({ ...options, outfile: 'dist/test-entry.cjs' });
