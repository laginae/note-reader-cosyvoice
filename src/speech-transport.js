'use strict';

const fs = require('fs');
const https = require('https');
const { localSpeechUrl, loopbackLookup, publicSpeechLookup } = require('./local-speech-server');
const { getByokProfile, isLocalByokProfile, assertByokAuthorized } = require('./byok-tts');
const { safeRemoteErrorDetail, MAX_ERROR_BYTES } = require('./remote-error-detail');
const { MANUAL_RETRY } = require('./reading-wait');
const { readerMessage: messageFromError } = require('./reader-message');

const REMOTE_TTS_MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const REMOTE_TTS_MAX_ATTEMPTS = 3;
const REMOTE_TTS_RETRY_DELAYS_MS = [750, 1500];
const REMOTE_TTS_RETRY_AFTER_MAX_MS = 10_000;
const REMOTE_TTS_RETRYABLE_STATUS_CODES = new Set([408, 425, 429, 500, 502, 503, 504, 524, 529]);
const REMOTE_TTS_RETRYABLE_ERROR_CODES = new Set([
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETDOWN',
  'ENETRESET',
  'ENETUNREACH',
  'EPIPE',
  'ETIMEDOUT',
]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(value, nowMs = Date.now()) {
  const rawValue = Array.isArray(value) ? value[0] : value;
  const normalized = String(rawValue || '').trim();
  if (!normalized) {
    return null;
  }

  if (/^\d+(?:\.\d+)?$/.test(normalized)) {
    return Math.min(REMOTE_TTS_RETRY_AFTER_MAX_MS, Math.max(0, Math.ceil(Number(normalized) * 1000)));
  }

  const retryAtMs = Date.parse(normalized);
  if (!Number.isFinite(retryAtMs)) {
    return null;
  }

  return Math.min(REMOTE_TTS_RETRY_AFTER_MAX_MS, Math.max(0, retryAtMs - nowMs));
}

function isRetryableRemoteError(error) {
  if (!error) {
    return false;
  }

  const statusCode = Number(error.statusCode) || 0;
  if (statusCode) {
    return REMOTE_TTS_RETRYABLE_STATUS_CODES.has(statusCode);
  }

  return REMOTE_TTS_RETRYABLE_ERROR_CODES.has(String(error.code || '').toUpperCase());
}

function getRemoteHttpErrorDetail(statusCode, failureHint) {
  const fallback = failureHint || 'Check the service configuration and account status.';
  if (statusCode === 400 || statusCode === 422) {
    return `The provider rejected the request. Check the selected model, voice, text length, and request format. ${fallback}`;
  }
  if (statusCode === 401) {
    return 'Authentication failed. The API key may be missing, invalid, expired, or associated with a different service account.';
  }
  if (statusCode === 402) {
    return 'Account credit, balance, or spending limit is exhausted. Add credit or raise the provider budget before retrying.';
  }
  if (statusCode === 403) {
    return `The request was forbidden. Check API-key permissions, model or provider access, and required privacy routing. ${fallback}`;
  }
  if (statusCode === 404) {
    return `The requested endpoint, model, voice, region, or resource was not found. ${fallback}`;
  }
  if (statusCode === 413) {
    return 'The text request is too large for the provider. Reduce the online chunk limits and try again.';
  }
  if (statusCode === 429) {
    return 'The service rate limit or request quota has been reached. Wait for the provider reset time, reduce request frequency, or review the account limits.';
  }
  if (statusCode === 408 || statusCode === 425 || statusCode >= 500) {
    return 'The upstream service is temporarily unavailable, busy, or timed out.';
  }
  return fallback;
}

function createRemoteHttpError(serviceLabel, statusCode, failureHint, retryAfterValue) {
  const retryAfterMs = parseRetryAfterMs(retryAfterValue);
  const retryAfterDetail = Number.isFinite(retryAfterMs) && retryAfterMs > 0
    ? ` A Retry-After delay of ${Math.ceil(retryAfterMs / 1000)} seconds will be observed before the next attempt.`
    : '';
  const error = new Error(
    `${serviceLabel} returned HTTP ${statusCode}. ${getRemoteHttpErrorDetail(statusCode, failureHint)}${retryAfterDetail}`
  );
  error.statusCode = statusCode;
  error.retryAfterMs = retryAfterMs;
  error.category = statusCode === 402
    ? 'quota'
    : statusCode === 429
      ? 'rate-limit'
      : statusCode === 401
        ? 'authentication'
        : statusCode === 403
          ? 'access'
          : REMOTE_TTS_RETRYABLE_STATUS_CODES.has(statusCode)
            ? 'temporary'
            : 'request';
  return error;
}

function createRemoteRetryExhaustedError(serviceLabel, error, attempts) {
  const statusCode = Number(error && error.statusCode) || 0;
  const failure = statusCode ? `HTTP ${statusCode}` : messageFromError(error);
  const detail = statusCode === 429
    ? 'The rate limit or request quota is still exceeded. Wait for the provider reset time or review the account limits.'
    : 'The upstream provider may be temporarily unavailable. Try again shortly or select another model.';
  const exhaustedError = new Error(
    `${serviceLabel} returned ${failure} after ${attempts} attempts. ` +
    detail
  );
  exhaustedError.statusCode = statusCode || undefined;
  exhaustedError.code = error && error.code;
  exhaustedError.category = error && error.category;
  exhaustedError.retryAfterMs = error && error.retryAfterMs;
  return exhaustedError;
}

async function waitForRemoteRetry(session, delayMs) {
  let remainingMs = Math.max(0, Number(delayMs) || 0);
  while (remainingMs > 0) {
    const intervalMs = Math.min(100, remainingMs);
    await sleep(intervalMs);
    if (!this.isActive(session)) {
      throw new Error('Reading stopped.');
    }
    remainingMs -= intervalMs;
  }
}

async function requestRemoteAudio(options) {
  if (!(this.currentRequests instanceof Set)) {
    this.currentRequests = new Set();
  }

  const { session, serviceLabel } = options;
  const maxAttempts = options.retryTemporaryFailures === true ? REMOTE_TTS_MAX_ATTEMPTS : 1;
  const wait = session.readingWait;
  let manualError = null, manualTarget;
  for (let attempt = 1; ; attempt += 1) {
    if (attempt > 1) {
      // Backoff can be extended by another request after this one began waiting.
      const stillRequested = () => !manualError
        || (wait.target === manualTarget && wait.currentKey(options.partKey));
      const pool = session.preparationPool;
      while (this.isActive(session) && stillRequested()) {
        const now = pool?.timings?.now() ?? wait?.now() ?? performance.now();
        const delay = (pool?.cooldownUntil || 0) - now;
        if (!this.pauseRequested && delay <= 0) break;
        if (wait) await wait.waitForChange(this.pauseRequested ? 0 : delay);
        else await sleep(this.pauseRequested ? 100 : Math.min(delay, 100));
      }
      if (!this.isActive(session)) throw manualError || new Error('Reading stopped.');
      if (!stillRequested()) throw manualError;
    }
    const trace = wait?.attempt(options.partKey,attempt,!!manualError);
    if (trace && attempt > 1 && !manualError) wait.timings.count('httpAutomaticRetry');
    try {
      options.verify?.();
      const request = trace ? {...options,waitAttempt:trace} : options;
      const result = options.azureWords ? await require('./azure-words').azureWords(this, request)
        : await this.requestRemoteAudioOnce(request);
      options.verify?.();
      return result;
    } catch (error) {
      if (!this.isActive(session)) {
        throw new Error('Reading stopped.');
      }
      if (trace && error[MANUAL_RETRY]) {
        manualError = error; manualTarget = trace.manualTarget;
        continue;
      }
      session.waitHintError = true;
      if (trace && error.code === 'ETIMEDOUT') wait.timings.count('httpTimeout');
      if (trace && error.code === 'ECONNRESET') wait.timings.count('httpConnectionReset');

      if (error.statusCode === 429) {
        session.preparationPool?.throttle(error.retryAfterMs);
        if (['queued', 'synthesizing'].includes(this.readerState?.phase)) this.setReaderState({ preparationStatus: 'rate-limited' });
      }

      if ((options.rejectedOnly && ![429, 503].includes(error.statusCode)) || !isRetryableRemoteError(error)) {
        throw error;
      }

      if (manualError || attempt >= maxAttempts) {
        throw maxAttempts > 1
          ? createRemoteRetryExhaustedError(serviceLabel, error, attempt)
          : error;
      }

      const fallbackDelayMs = REMOTE_TTS_RETRY_DELAYS_MS[attempt - 1] || REMOTE_TTS_RETRY_DELAYS_MS.at(-1);
      const retryAfterMs = Number(error.retryAfterMs);
      const delayMs = Number.isFinite(retryAfterMs)
        ? Math.max(fallbackDelayMs, retryAfterMs)
        : fallbackDelayMs;
      wait?.mark(trace,error.statusCode === 429 ? 'limited' : 'backoff');
      await this.waitForRemoteRetry(session, delayMs);
    } finally {
      wait?.forget(trace);
    }
  }
}

async function requestRemoteAudioOnce({ endpoint, headers, body, outputPath, session, serviceLabel, expectedContentType, failureHint, decodeAudio, waitAttempt, loopback, verify, publicHost, allowPlainMp3 }) {
  if (allowPlainMp3 && (expectedContentType!=='application/json' || outputPath)) throw Error('Invalid audio response settings.');
  verify?.();
  if (loopback) {
    const profile = getByokProfile(session.synthesisSettings || this.settings);
    const url = localSpeechUrl(endpoint);
    if (!url || !isLocalByokProfile(profile) || localSpeechUrl(profile.endpoint)?.href !== url.href) {
      throw new Error('Local speech destination does not match the selected profile.');
    }
    assertByokAuthorized(profile, this.settings);
    endpoint = url.href;
  }
  return new Promise((resolve, reject) => {
    const wait = session.readingWait;
    let settled = false, gotResponse = false, closed = false, manualError = null;
    const finish = (callback, value) => {
      if (settled || (manualError && !closed)) {
        return;
      }
      settled = true;
      if (waitAttempt) waitAttempt.cancel = null;
      this.currentRequests.delete(request);
      callback(value);
    };

    // Only a validated local BYOK profile sets `loopback`; every other request stays on HTTPS.
    const request = (loopback ? require('http') : https).request(endpoint, {
      method: 'POST',
      headers,
      // Dedicated socket: never use a proxy or pooled connection from the global agent.
      ...(loopback ? { agent: false, lookup: loopbackLookup } : publicHost
        ? { agent:false, lookup:publicSpeechLookup } : {}),
    }, (response) => {
      gotResponse = true;
      if (manualError || settled) { response.destroy(); return; }
      const statusCode = Number(response.statusCode) || 0;
      wait?.mark(waitAttempt,statusCode === 200 ? 'receiving' : 'finishing');
      if (statusCode !== 200) {
        const error = createRemoteHttpError(
          serviceLabel,
          statusCode,
          failureHint,
          response.headers && response.headers['retry-after']
        );
        const chunks = [];
        let size = 0;
        const rejectResponse = () => {
          if (settled) return;
          const detail = safeRemoteErrorDetail(Buffer.concat(chunks));
          if (detail) {
            error.message = `${serviceLabel} returned HTTP ${statusCode}. ${detail.message}`;
            error.providerReason = detail.reason;
            error.parameter = detail.parameter;
          }
          finish(reject, error);
        };
        response.on('data', chunk => {
          if (settled) return;
          size += Buffer.byteLength(chunk);
          if (size > MAX_ERROR_BYTES) {
            chunks.length = 0;
            finish(reject, error);
            response.destroy();
            return;
          }
          chunks.push(Buffer.from(chunk));
        });
        response.on('end', rejectResponse);
        response.on('aborted', () => finish(reject, error));
        response.on('error', () => finish(reject, error));
        response.on('close', () => { if (!response.complete) finish(reject, error); });
        return;
      }

      const responseHeaders = response.headers || {};
      const contentType = String(responseHeaders['content-type'] || '').split(';')[0].trim().toLowerCase();
      const audioOnly = allowPlainMp3 && contentType === 'audio/mpeg';
      if (expectedContentType && !audioOnly && contentType !== expectedContentType) {
        response.resume();
        finish(reject, new Error(`${serviceLabel} returned unexpected content type ${contentType || '(missing)'}.`));
        return;
      }

      const contentLength = Number(responseHeaders['content-length']) || 0;
      if (contentLength > REMOTE_TTS_MAX_AUDIO_BYTES) {
        response.resume();
        finish(reject, new Error(`${serviceLabel} response exceeded the 20 MB safety limit.`));
        request.destroy();
        return;
      }

      const chunks = [];
      let totalBytes = 0, bodyEnded = false;
      response.on('data', (chunk) => {
        if (settled || manualError || !chunk.length) {
          return;
        }
        if (waitAttempt) wait.noteData(waitAttempt, chunk.length);
        totalBytes += chunk.length;
        if (totalBytes > REMOTE_TTS_MAX_AUDIO_BYTES) {
          finish(reject, new Error(`${serviceLabel} response exceeded the 20 MB safety limit.`));
          response.destroy();
          request.destroy();
          return;
        }
        chunks.push(chunk);
      });
      response.on('aborted', () => {
        const error = new Error(`${serviceLabel} response was interrupted.`);
        error.code = 'ECONNRESET';
        finish(reject, error);
      });
      response.on('close', () => {
        if (settled || bodyEnded || response.complete) return;
        const error = new Error(serviceLabel + ' response closed before completion.');
        error.code = 'ECONNRESET'; finish(reject,error);
      });
      response.on('error', (error) => {
        finish(reject, error);
      });
      response.on('end', async () => {
        if (settled || manualError) {
          return;
        }
        bodyEnded = true;
        wait?.mark(waitAttempt,'finishing');
        if (!this.isActive(session)) {
          finish(reject, new Error('Reading stopped.'));
          return;
        }

        try {
          const responseBytes = Buffer.concat(chunks);
          verify?.();
          const audioBytes = decodeAudio && !audioOnly ? decodeAudio(responseBytes) : responseBytes;
          if (outputPath) await fs.promises.writeFile(outputPath, audioBytes, { mode: 0o600 });
          finish(resolve, outputPath ? undefined : audioBytes);
        } catch (error) {
          finish(reject, error);
        }
      });
    });

    this.currentRequests.add(request);
    request.setTimeout(2 * 60 * 1000, () => {
      const error = new Error(`${serviceLabel} synthesis timed out after 2 minutes.`);
      error.code = 'ETIMEDOUT';
      finish(reject, error);
      request.destroy();
    });
    request.on('error', (error) => {
      finish(reject, error);
    });
    request.on('close', () => {
      closed = true;
      if (manualError) finish(reject,manualError);
      else if (!settled && !this.isActive(session)) finish(reject, new Error('Reading stopped.'));
      else if (!settled && !gotResponse) {
        const error = new Error(serviceLabel + ' connection closed before a response.');
        error.code = 'ECONNRESET'; finish(reject,error);
      }
    });
    if (waitAttempt) waitAttempt.cancel = () => {
      if (settled || closed || manualError || request.destroyed) return false;
      manualError = new Error('Audio request superseded by manual retry.');
      manualError.name = 'AbortError'; manualError[MANUAL_RETRY] = true;
      request.destroy(manualError);
      return true;
    };
    request.end(body);
  });
}


module.exports = { waitForRemoteRetry, requestRemoteAudio, requestRemoteAudioOnce,
  createRemoteHttpError, createRemoteRetryExhaustedError, getRemoteHttpErrorDetail, isRetryableRemoteError, parseRetryAfterMs };
