import { STATUS_CODES } from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';
import { GameError } from './catalog.mjs';

const maxPcmBytes = 24_000 * 2 * 20;
const maxBufferedBytes = 256_000;

function connectGradium() {
  return new WebSocket('wss://api.gradium.ai/api/speech/asr', {
    headers: { 'x-api-key': process.env.GRADIUM_API_KEY },
    handshakeTimeout: 7000,
    maxPayload: 24_000,
    perMessageDeflate: false,
  });
}

// Gradium accepts base64 PCM and emits a text segment for each recognized word.
export function relayVoice(client, upstream, release) {
  let ready = false;
  let ended = false;
  let closed = false;
  let bytes = 0;
  let frames = 0;
  let text = '';
  let timer;
  function finish(message) {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    release();
    if (client.readyState === WebSocket.OPEN) {
      if (message) client.send(JSON.stringify({ type: 'error', message }));
      client.close();
      const deadline = setTimeout(() => client.terminate(), 1200).unref();
      client.once('close', () => clearTimeout(deadline));
    }
    upstream.terminate();
  }
  function timeout(ms, message) {
    clearTimeout(timer);
    timer = setTimeout(() => finish(message), ms).unref();
  }
  timeout(8500, 'Voice could not connect. Try the microphone again.');
  upstream.on('open', () => {
    upstream.send(
      JSON.stringify({
        type: 'setup',
        model_name: 'default',
        input_format: 'pcm',
        json_config: { language: 'en' },
      }),
    );
  });
  upstream.on('message', (data) => {
    if (closed || client.readyState !== WebSocket.OPEN) return;
    if (client.bufferedAmount > maxBufferedBytes)
      return finish('The connection is too slow for live captions.');
    let event;
    try {
      event = JSON.parse(data.toString());
    } catch {
      return finish('Voice returned an unreadable response.');
    }
    switch (event?.type) {
      case 'ready':
        if (ready) break;
        ready = true;
        timeout(22_000, 'Recording timed out. Please try a shorter idea.');
        client.send(JSON.stringify({ type: 'ready' }));
        break;
      case 'text':
        if (typeof event.text !== 'string' || !event.text.trim()) break;
        text = (text + ' ' + event.text.trim()).trim();
        if (text.length > 500)
          return finish('Describe one object in a short phrase.');
        client.send(JSON.stringify({ type: 'partial', text }));
        break;
      case 'end_of_stream':
        if (!ended) return finish('Voice ended before the recording finished.');
        if (!text)
          return finish(
            'No words were heard. Try saying your request again.',
          );
        client.send(JSON.stringify({ type: 'final', text }));
        finish();
        break;
      case 'error':
        finish('Gradium could not transcribe this recording.');
    }
  });
  client.on('message', (data, isBinary) => {
    if (closed) return;
    if (!ready || ended || upstream.readyState !== WebSocket.OPEN)
      return finish('The recording is no longer accepting audio.');
    if (isBinary) {
      bytes += data.length;
      if (
        !data.length ||
        data.length > 32_768 ||
        data.length % 2 ||
        bytes > maxPcmBytes ||
        ++frames > 4000
      )
        return finish(
          'Recording is too long or uses an unsupported audio format.',
        );
      if (upstream.bufferedAmount > maxBufferedBytes)
        return finish('The connection is too slow for live audio.');
      upstream.send(
        JSON.stringify({ type: 'audio', audio: data.toString('base64') }),
      );
    } else {
      let control;
      try {
        control = JSON.parse(data.toString());
      } catch {
        /* Invalid control. */
      }
      if (control?.type !== 'end')
        return finish('Unrecognized recording control.');
      ended = true;
      timeout(7000, 'Voice could not finish the transcript. Please try again.');
      upstream.send(JSON.stringify({ type: 'end_of_stream' }));
    }
  });
  upstream.on('error', () =>
    finish('Gradium could not be reached. Please try again.'),
  );
  upstream.on('close', () =>
    finish('Gradium disconnected before the transcript was ready.'),
  );
  client.on('error', () => finish());
  client.on('close', () => finish());
  return () => finish('This recording has ended.');
}

export function attachStreamProxy(server, authorize) {
  const sockets = new WebSocketServer({
    noServer: true,
    clientTracking: false,
    maxPayload: 32_768,
    perMessageDeflate: false,
  });
  const active = new Set();
  function upgrade(req, socket, head) {
    if (req.url?.split('?', 1)[0] !== '/api/voice/stream') return;
    const url = new URL(req.url, 'http://localhost');
    try {
      let origin;
      try {
        origin = new URL(req.headers.origin);
      } catch {
        /* Require a browser origin. */
      }
      if (
        !origin ||
        !['http:', 'https:'].includes(origin.protocol) ||
        origin.host !== req.headers.host ||
        req.headers['sec-fetch-site'] === 'cross-site'
      )
        throw new GameError(403, 'Open the game to start recording.');
      const session = authorize(req, url.searchParams.get('roundId'));
      if (active.size >= 4 || session.closeVoice)
        throw new GameError(429, 'A recording is already active.');
      sockets.handleUpgrade(req, socket, head, (client) => {
        const stop = relayVoice(client, connectGradium(), () => {
          active.delete(stop);
          delete session.closeVoice;
        });
        active.add(stop);
        session.closeVoice = stop;
      });
    } catch (error) {
      const status = error instanceof GameError ? error.status : 400;
      socket.end(
        'HTTP/1.1 ' +
          status +
          ' ' +
          STATUS_CODES[status] +
          '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n',
      );
    }
  }
  server.on('upgrade', upgrade);
  server.once('close', () => {
    server.off('upgrade', upgrade);
    for (const stop of active) stop();
    sockets.close();
  });
}
