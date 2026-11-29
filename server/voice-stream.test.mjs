import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import WebSocket from 'ws';
import { attachStreamProxy, relayVoice } from './voice-stream.mjs';

class Socket extends EventEmitter {
  readyState = WebSocket.OPEN;
  bufferedAmount = 0;
  sent = [];
  send(data) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = WebSocket.CLOSED;
  }
  terminate() {
    this.close();
  }
  receive(object) {
    this.emit('message', Buffer.from(JSON.stringify(object)), false);
  }
}
function connection() {
  const client = new Socket(),
    upstream = new Socket();
  let releases = 0;
  const stop = relayVoice(client, upstream, () => releases++);
  upstream.emit('open');
  upstream.receive({ type: 'ready' });
  return { client, upstream, stop, releases: () => releases };
}

test('live relay streams PCM frames and partial words before the recording ends', () => {
  const { client, upstream, releases } = connection();
  assert.equal(upstream.sent[0].input_format, 'pcm');
  assert.deepEqual(client.sent, [{ type: 'ready' }]);
  const frame = Buffer.alloc(3840, 4);
  client.emit('message', frame, true);
  assert.deepEqual(upstream.sent.at(-1), {
    type: 'audio',
    audio: frame.toString('base64'),
  });
  upstream.receive({ type: 'text', text: 'long' });
  upstream.receive({ type: 'end_text' });
  upstream.receive({ type: 'text', text: 'baguette' });
  assert.deepEqual(client.sent.at(-1), {
    type: 'partial',
    text: 'long baguette',
  });
  client.receive({ type: 'end' });
  assert.deepEqual(upstream.sent.at(-1), { type: 'end_of_stream' });
  upstream.receive({ type: 'end_of_stream' });
  assert.deepEqual(client.sent.at(-1), {
    type: 'final',
    text: 'long baguette',
  });
  assert.equal(releases(), 1);
  assert.equal(upstream.readyState, WebSocket.CLOSED);
});

test('relay bounds the audio and releases both sides when a client leaves or changes round', () => {
  const oversized = connection();
  for (let i = 0; i < 31; i++)
    oversized.client.emit('message', Buffer.alloc(32_768), true);
  assert.match(oversized.client.sent.at(-1).message, /too long/);
  const disconnected = connection();
  disconnected.client.emit('close');
  assert.equal(disconnected.upstream.readyState, WebSocket.CLOSED);
  const handedOff = connection();
  handedOff.stop();
  handedOff.stop();
  assert.equal(handedOff.releases(), 1);
  assert.equal(handedOff.client.sent.at(-1).type, 'error');
});

test('stream upgrades reject foreign origins and leave other WebSocket routes to Vite', () => {
  const server = new EventEmitter();
  let authorized = 0;
  attachStreamProxy(server, () => {
    authorized++;
    throw Error('Unexpected auth');
  });
  const replies = [];
  const socket = { end: (data) => replies.push(data) };
  const headers = { origin: 'https://another.test', host: 'localhost:4173' };
  server.emit(
    'upgrade',
    { url: '/api/voice/stream?roundId=one', headers },
    socket,
  );
  server.emit('upgrade', { url: '/', headers }, socket);
  assert.equal(authorized, 0);
  assert.equal(replies.length, 1);
  assert.match(replies[0], /^HTTP\/1.1 403/);
  server.emit('close');
});
