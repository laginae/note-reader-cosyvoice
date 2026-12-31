'use strict';

const { getByokProfile, assertByokAuthorized, isLocalByokProfile } = require('./byok-tts');

// The same capability table drives admission, the queue and the final dispatch.
// Stored consent is never sufficient on its own: check the live preference too.
const providers = Object.freeze({
  'system-tts': { transport: 'device', extension: 'wav', method: 'runSystemTts' },
  'local-cosyvoice': { transport: 'process', extension: 'wav', method: 'runCosyVoice' },
  'edge-tts': { transport: 'online-process', consent: 'edgeTtsConsent', extension: 'mp3', method: 'runEdgeTts' },
  'azure-speech': { transport: 'https', consent: 'azureSpeechConsent', extension: 'mp3', method: 'runAzureSpeech' },
  'openrouter-tts': { transport: 'https', consent: 'openRouterConsent', extension: 'mp3', method: 'runOpenRouterTts' },
  'mimo-tts': { transport: 'https', consent: 'mimoConsent', extension: 'wav', method: 'runMimoTts' },
  'byok-tts': { transport: 'https', extension: 'mp3', method: 'runByokTts' },
});

function speechProvider(engine, settings = {}) {
  const base = Object.hasOwn(providers, engine) ? providers[engine] : null;
  if (!base) return { transport: 'none', online: false, concurrency: 1 };
  let { transport, extension } = base;
  if (engine === 'byok-tts') {
    const profile = settings.byokProfile || getByokProfile(settings);
    if (isLocalByokProfile(profile)) transport = 'loopback';
    if (profile?.provider === 'openai-realtime') { transport = 'realtime'; extension = 'wav'; }
  }
  const online = transport === 'online-process' || transport === 'https' || transport === 'realtime';
  return { ...base, transport, extension, online, memory: ['https','loopback','realtime'].includes(transport),
    concurrency: online && transport !== 'online-process' ? 2 : 1 };
}

function assertSpeechPermission(session, live, engine = session?.speechEngine) {
  if (!engine) return;
  const snapshot = session.synthesisSettings || live;
  if (engine === 'byok-tts') return assertByokAuthorized(getByokProfile(snapshot), live);
  const key = speechProvider(engine, snapshot).consent;
  if (!key) return;
  if (session.accessRevoked || snapshot?.[key] !== true || live?.[key] !== true
    || (engine === 'openrouter-tts' && live.strictSpeechRoutes === true && snapshot.strictSpeechRoutes !== true)) {
    throw new Error('Online speech permission changed or revoked. / 在线朗读授权已更改或撤销。');
  }
}

function dispatchSpeech(plugin, engine, input, output, session, context, key, settings) {
  const { method } = speechProvider(engine, settings);
  if (!method) throw new Error('Select a speech engine before reading.');
  assertSpeechPermission(session, plugin.settings, engine);
  const args = [input, output, session];
  if (engine === 'openrouter-tts') args.push(context);
  if (['azure-speech','openrouter-tts','mimo-tts'].includes(engine)) args.push(key);
  if (engine !== 'system-tts') args.push(settings);
  return plugin[method](...args);
}

module.exports = { providers, speechProvider, assertSpeechPermission, dispatchSpeech };
