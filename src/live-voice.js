import processorUrl from './voice-processor.js?url';

function wav(frames) {
  const bytes = frames.reduce((sum, frame) => sum + frame.byteLength, 0);
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const tag = (at, value) =>
    [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  tag(0, 'RIFF');
  view.setUint32(4, bytes + 36, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 24000, true);
  view.setUint32(28, 48000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, bytes, true);
  return new Blob([header, ...frames], { type: 'audio/wav' });
}

const modules = new WeakMap();
const SAMPLE_RATE = 24_000;
const PREROLL_FRAMES = 6; // The worklet delivers 80 ms per frame.
const SILENCE_SECONDS = 0.8;
const MAX_SECONDS = 15;
const STREAM_GRACE_MS = 2000;

function loadProcessor(context) {
  if (!modules.has(context)) {
    modules.set(
      context,
      context.audioWorklet.addModule(processorUrl).catch((error) => {
        modules.delete(context);
        throw error;
      }),
    );
  }
  return modules.get(context);
}

function volume(frame) {
  const samples = new Int16Array(frame);
  let power = 0;
  for (const sample of samples) power += sample * sample;
  return Math.sqrt(power / samples.length) / 32768;
}

// The idle microphone keeps only a short local preroll. The first voiced
// syllables open one ASR stream and one trailing silence closes the utterance.
export function captureVoice({
  context,
  roundId,
  waitForQuiet = false,
  onListening,
  onGestureRequired,
  onSpeech,
  onPartial,
  onStopping,
  onFinish,
  onError,
}) {
  let stream, source, worklet, socket, timer, handshakeTimer;
  let closed = false,
    recording = false,
    stopped = false,
    flushed = false;
  let ready = false,
    fallback = false,
    limited = false,
    listening = false,
    endSent = false;
  let sent = 0,
    loudTime = 0,
    quietTime = 0,
    elapsed = 0,
    noise = 0.002;
  const preroll = [],
    frames = [];
  const controller = new AbortController();

  function releaseMic() {
    source?.disconnect();
    source = null;
    if (worklet) {
      worklet.port.onmessage = null;
      worklet.port.postMessage('stop');
      worklet.port.close();
      worklet.disconnect();
      worklet = null;
    }
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  function cancel() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    clearTimeout(handshakeTimer);
    controller.abort();
    releaseMic();
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
    preroll.length = frames.length = 0;
  }
  function fail(message, kind = 'retry') {
    if (closed) return;
    cancel();
    onError(message, kind);
  }
  function finish(text) {
    if (closed) return;
    cancel();
    if (typeof text === 'string' && text.trim())
      onFinish(text.trim(), { limited });
    else onError('No words were heard.', 'empty');
  }
  async function transcribeFile() {
    if (closed || fallback || !flushed) return;
    fallback = true;
    clearTimeout(handshakeTimer);
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
    try {
      const response = await fetch('/api/voice/transcribe', {
        method: 'POST',
        headers: { 'content-type': 'audio/wav', 'X-Imagine-Round': roundId },
        signal: controller.signal,
        body: wav(frames),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || 'I couldn’t hear that.');
      finish(data.text);
    } catch (error) {
      if (!closed) fail(error.message);
    }
  }
  function send() {
    if (!ready || closed || fallback || socket.readyState !== WebSocket.OPEN)
      return;
    while (sent < frames.length) socket.send(frames[sent++]);
    if (flushed && !endSent) {
      endSent = true;
      socket.send(JSON.stringify({ type: 'end' }));
    }
  }
  function connect() {
    try {
      const url = new URL('/api/voice/stream', location.href);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('roundId', roundId);
      socket = new WebSocket(url);
      socket.onmessage = (event) => {
        if (closed || fallback) return;
        let message;
        try {
          message = JSON.parse(event.data);
        } catch {
          return;
        }
        if (message.type === 'ready' && !ready) {
          clearTimeout(handshakeTimer);
          ready = true;
          send();
        }
        // Gradium can emit the first or last word after our silence detector
        // has ended capture, while it's processing the audio already sent.
        if (message.type === 'partial' && typeof message.text === 'string' && message.text.trim())
          onPartial(message.text.trim());
        if (message.type === 'final' && flushed) finish(message.text);
        if (message.type === 'error') socket.close();
      };
      socket.onclose = () => {
        if (closed || fallback) return;
        ready = false;
        if (flushed) void transcribeFile();
      };
    } catch {
      // A blocked WebSocket still permits one HTTPS transcription at the endpoint.
    }
  }
  function endFrames() {
    if (closed || flushed || !recording) return;
    flushed = true;
    releaseMic();
    clearTimeout(timer);
    timer = setTimeout(
      () => fail('Voice timed out. I’ll listen again.'),
      23_000,
    );
    if (ready && socket?.readyState === WebSocket.OPEN) send();
    else if (socket && socket.readyState < WebSocket.CLOSING) {
      // A short phrase can finish during setup. Keep its preroll and frames so
      // the streaming decoder can still deliver partials once it becomes ready.
      handshakeTimer = setTimeout(() => void transcribeFile(), STREAM_GRACE_MS);
    } else void transcribeFile();
  }
  function stop() {
    if (closed || stopped || !recording) return;
    stopped = true;
    onStopping();
    worklet.port.postMessage('stop');
    timer = setTimeout(endFrames, 250);
  }
  function receive(frame) {
    if (closed || flushed) return;
    if (frame === 'end') return endFrames();
    if (!(frame instanceof ArrayBuffer) || !frame.byteLength) return;
    const duration = frame.byteLength / (2 * SAMPLE_RATE);
    const rms = volume(frame);
    const voiced = rms >= Math.max(0.009, noise * 2.8);
    if (!recording) {
      if (!voiced) noise += 0.06 * (rms - noise);
      if (waitForQuiet) {
        quietTime = voiced ? 0 : quietTime + duration;
        if (quietTime >= SILENCE_SECONDS) {
          waitForQuiet = false;
          quietTime = 0;
        }
        return;
      }
      preroll.push(frame);
      if (preroll.length > PREROLL_FRAMES) preroll.shift();
      loudTime = voiced ? loudTime + duration : 0;
      if (loudTime < 0.15) return;
      recording = true;
      frames.push(...preroll);
      preroll.length = 0;
      elapsed = loudTime;
      onSpeech();
      connect();
    } else {
      frames.push(frame);
      elapsed += duration;
      quietTime = voiced ? 0 : quietTime + duration;
      if (
        !stopped &&
        (quietTime >= SILENCE_SECONDS || elapsed >= MAX_SECONDS)
      ) {
        limited = quietTime < SILENCE_SECONDS;
        stop();
      }
    }
    send();
  }
  function checkAudioState() {
    if (!worklet || closed || stopped) return;
    if (context.state === 'running') {
      if (!listening) {
        listening = true;
        onListening();
      }
    } else {
      listening = false;
      onGestureRequired();
    }
  }
  async function start() {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !context?.audioWorklet)
        return fail('This browser cannot capture microphone audio.', 'blocked');
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      if (closed) return releaseMic();
      for (const track of stream.getAudioTracks()) {
        track.addEventListener(
          'ended',
          () => fail('Microphone disconnected. Reconnecting…'),
          { signal: controller.signal },
        );
      }
      await loadProcessor(context);
      if (closed) return;
      worklet = new AudioWorkletNode(context, 'microphone-frames', {
        numberOfOutputs: 0,
      });
      worklet.port.onmessage = (event) => receive(event.data);
      source = context.createMediaStreamSource(stream);
      source.connect(worklet);
      context.addEventListener('statechange', checkAudioState, {
        signal: controller.signal,
      });
      if (context.state !== 'running')
        void context.resume().catch(checkAudioState);
      checkAudioState();
    } catch (error) {
      const denied =
        error.name === 'NotAllowedError' || error.name === 'SecurityError';
      const unavailable =
        denied ||
        error.name === 'NotFoundError' ||
        error.name === 'NotSupportedError';
      fail(
        denied
          ? 'Allow microphone access in your browser to speak with Vesper.'
          : error.message,
        unavailable ? 'blocked' : 'retry',
      );
    }
  }
  queueMicrotask(start);
  return { cancel };
}
