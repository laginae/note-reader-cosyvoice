'use strict';

const { maskMarkdownNonSpeech } = require('./markdown-syntax');

const MAX_CHAT_BYTES = 2 * 1024 * 1024;
const CHAT_SCOPES = ['latest', 'two', 'turn'];
const COPILOT_DEFAULTS = { copilotChatEnabled: true, copilotChatFolder: '', copilotChatScope: 'latest', copilotIncludeQuestions: false };

function normalizeChatFolder(value) {
  const original = String(value || '').trim().replace(/\\/g, '/');
  if (!original) return '';
  const folder = original.replace(/\/+$/, '');
  if (!folder) throw new Error('CHAT_FOLDER');
  if (folder.startsWith('/') || /[:\x00-\x1f]/.test(folder)
    || folder.split('/').some(part => !part || part === '.' || part === '..' || part.startsWith('.'))) throw new Error('CHAT_FOLDER');
  return folder;
}

function normalizeCopilotSettings(settings) {
  settings.copilotChatEnabled = settings.copilotChatEnabled !== false;
  settings.copilotChatScope = CHAT_SCOPES.includes(settings.copilotChatScope) ? settings.copilotChatScope : 'latest';
  settings.copilotIncludeQuestions = settings.copilotIncludeQuestions === true;
  // Keep invalid saved paths visible for correction; never broaden them to the default search.
  settings.copilotChatFolder = typeof settings.copilotChatFolder === 'string' ? settings.copilotChatFolder.trim() : '';
}

function listChatFiles(vault, configuredFolder = '') {
  const folder = normalizeChatFolder(configuredFolder);
  return vault.getMarkdownFiles().filter(file => {
    const path = file.path;
    return typeof path === 'string' && !path.split('/').some(part => part.startsWith('.'))
      && (folder ? path.startsWith(`${folder}/`) : /(?:^|\/)copilot-conversations\//i.test(path));
  }).sort((a, b) => (b.stat?.mtime || 0) - (a.stat?.mtime || 0) || a.path.localeCompare(b.path));
}

function maskChatText(text) {
  // Mask the complete snapshot before any role, timestamp or fence can split a private block.
  const blank = block => block.replace(/[^\n]+/g, run => ' '.repeat(run.length));
  const masked = maskMarkdownNonSpeech(text, { preserveCode: true })
    .replace(/<!--[\s\S]*?(?:-->|$)/g, blank);
  // A closing tag can only end the innermost matching envelope.
  const tags = /<(\/?)(think|thinking|analysis|tool_call|tool_calls|tool_result|tool_results|system)\b((?:[^<>"']|"[^"]*"|'[^']*')*)>/gi;
  const stack = [], parts = [];
  let start = 0, cursor = 0;
  for (const match of masked.matchAll(tags)) {
    const name = match[2].toLowerCase();
    if (!match[1]) {
      if (!stack.length) start = match.index;
      stack.push(name);
    } else if (!match[3].trim() && stack.at(-1) === name) {
      stack.pop();
      if (stack.length) continue;
      const end = match.index + match[0].length;
      parts.push(masked.slice(cursor, start), blank(masked.slice(start, end)));
      cursor = end;
    }
  }
  if (stack.length) return parts.join('') + masked.slice(cursor, start) + blank(masked.slice(start));
  return parts.length ? parts.join('') + masked.slice(cursor) : masked;
}

function parseChatTranscript(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_CHAT_BYTES) throw new Error('CHAT_SIZE');
  const source = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (source.startsWith('---\n') && source.indexOf('\n---', 4) < 0) throw new Error('CHAT_FORMAT');
  const body = maskChatText(source);
  const timestamp = /^\[Timestamp: ([^\n\]]+)\]$/;
  const messages = [];
  let current = null, fence = null, offset = 0;
  const finish = () => {
    if (!current) return;
    const { lines, footer } = current;
    if (footer) lines.length = footer.index;
    while (lines.length && (!lines.at(-1).trim() || /^\[Context: .*\]$/.test(lines.at(-1)))) lines.pop();
    const text = lines.join('\n').trim();
    if (current.hidden && !text) return;
    messages.push({ role: current.role, text, saved: Boolean(footer), timestamp: footer?.value || '' });
  };
  for (const line of body.split('\n')) {
    // A comment can cover the next role. Use only structural boundaries from
    // the aligned source; never copy a payload or timestamp value from it.
    const original = source.slice(offset, offset + line.length);
    offset += line.length + 1;
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker) {
      if (!fence) fence = { char: marker[1][0], length: marker[1].length };
      else if (marker[1][0] === fence.char && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      if (current) { current.footer = null; current.lines.push(line); }
      continue;
    }
    const header = !fence && /^\*\*(user|ai|assistant|system|tool)\*\*: ?/.exec(current?.footer?.hidden ? original : line);
    if (header && (!current || current.footer)) {
      finish();
      current = { role: header[1] === 'assistant' ? 'ai' : header[1], hidden: !line.startsWith('**'),
        lines: [line.slice(header[0].length)], footer: null };
    } else if (current) {
      const footer = !fence && timestamp.exec(line);
      // A fully hidden later reply must not overwrite an already visible footer.
      if (footer || (!current.footer && !fence && !line.trim() && timestamp.test(original))) {
        current.footer = { index: current.lines.length, value: footer?.[1] || '', hidden: !footer };
      } else if (line.trim() || (current.footer?.hidden && original.trim())) current.footer = null;
      current.lines.push(line);
    }
  }
  finish();
  if (!messages.length) throw new Error('CHAT_FORMAT');
  return { messages, awaitingReply: messages.at(-1).role === 'user' || !messages.at(-1).saved };
}

function selectChatText(transcript, scope = 'latest', includeQuestions = false, chinese = false) {
  if (!CHAT_SCOPES.includes(scope)) throw new Error('CHAT_SCOPE');
  const messages = transcript.messages;
  const answers = messages.map((message, index) => ({ message, index }))
    .filter(({ message }) => message.role === 'ai' && message.saved && message.text);
  const chosen = answers.slice(scope === 'two' ? -2 : -1);
  if (!chosen.length) throw new Error('CHAT_NO_REPLY');
  const selected = new Set();
  for (const { index } of chosen) {
    if (includeQuestions || scope === 'turn') {
      for (let i = index - 1; i >= 0; i--) {
        if (messages[i].role === 'ai') break;
        if (messages[i].role === 'user') {
          if (messages[i].saved && messages[i].text) selected.add(i);
          break;
        }
      }
    }
    selected.add(index);
  }
  const withRoles = scope === 'turn' || includeQuestions;
  const text = [...selected].sort((a, b) => a - b).map(index => {
    const message = messages[index];
    const label = message.role === 'user' ? (chinese ? '提问：' : 'Question: ') : (chinese ? '回答：' : 'Answer: ');
    return `${withRoles ? label : ''}${message.text}`;
  }).join('\n\n');
  return { text, replyCount: chosen.length, awaitingReply: transcript.awaitingReply };
}

async function loadChatSnapshot(vault, file) {
  const path = file.path, mtime = file.stat?.mtime, size = file.stat?.size;
  if (!(size >= 0) || size > MAX_CHAT_BYTES) throw new Error('CHAT_SIZE');
  if (vault.getAbstractFileByPath(path) !== file) throw new Error('CHAT_CHANGED');
  const raw = await vault.read(file);
  if (file.path !== path || file.stat?.mtime !== mtime || file.stat?.size !== size || vault.getAbstractFileByPath(path) !== file) throw new Error('CHAT_CHANGED');
  return { file, path, mtime, size, raw, transcript: parseChatTranscript(raw) };
}

async function verifyChatSnapshot(vault, snapshot) {
  const { file, path, mtime, size, raw } = snapshot;
  if (vault.getAbstractFileByPath(path) !== file || file.path !== path || file.stat?.mtime !== mtime || file.stat?.size !== size) throw new Error('CHAT_CHANGED');
  if (await vault.read(file) !== raw || file.path !== path || file.stat?.mtime !== mtime || file.stat?.size !== size
    || vault.getAbstractFileByPath(path) !== file) throw new Error('CHAT_CHANGED');
}

module.exports = { MAX_CHAT_BYTES, COPILOT_DEFAULTS, CHAT_SCOPES, normalizeChatFolder, normalizeCopilotSettings,
  listChatFiles, parseChatTranscript, selectChatText, loadChatSnapshot, verifyChatSnapshot };
