'use strict';

// The one BYOK type that may use plain HTTP, and only to this computer.
const LOCAL_SPEECH_PROVIDER = 'openai-local';
function isLoopbackAddress(address) {
  return address === '::1' || address === '127.0.0.1';
}

function isLoopbackHostname(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

// Check the original authority before URL can silently expand alternate numeric IP forms.
function localSpeechUrl(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048 || /[\s\x00-\x1f\x7f\\@?#]/.test(endpoint)) return null;
  const match = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::(\d{1,5}))?(?:\/|$)/i.exec(endpoint);
  if (!match || (match[2] && Number(match[2]) === 0)) return null;
  try {
    const url = new URL(endpoint);
    return url.protocol === 'http:' && isLoopbackHostname(url.hostname) && !url.username && !url.password ? url : null;
  } catch { return null; }
}

// Socket lookup that refuses any address outside loopback, whatever the hosts file says about localhost.
function loopbackLookup(hostname, options, callback, lookup = require('dns').lookup) {
  if (hostname !== 'localhost') return callback(new Error('Only localhost may be resolved.'));
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || !addresses.every(item => isLoopbackAddress(item.address))) {
      return callback(Object.assign(new Error('The local speech address does not resolve to this computer.'), { code: 'ENOTLOOPBACK' }));
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
}

function publicSpeechLookup(hostname, options, callback, lookup = require('dns').lookup) {
  const { isLocalAddress } = require('@laginae/note-reader-core/speech-safety');
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || addresses.some(item => isLocalAddress(item.address))) {
      return callback(new Error('A public speech endpoint resolved to a non-public address.'));
    }
    if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
}

module.exports = { LOCAL_SPEECH_PROVIDER, isLoopbackAddress, isLoopbackHostname, localSpeechUrl, loopbackLookup, publicSpeechLookup };
