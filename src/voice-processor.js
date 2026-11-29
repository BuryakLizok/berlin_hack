// The recording context resamples the microphone to 24 kHz. Deliver short
// signed-PCM frames and flush the last partial frame when the player stops.
class MicrophoneFrames extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Int16Array(1920);
    this.length = 0;
    this.finished = false;
    this.port.onmessage = () => {
      this.finished = true;
      this.emit();
      this.port.postMessage('end');
    };
  }
  emit() {
    if (!this.length) return;
    const data = this.frame.slice(0, this.length).buffer;
    this.port.postMessage(data, [data]);
    this.length = 0;
  }
  process(inputs) {
    if (this.finished) return false;
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const sample of channel) {
      const value = Math.max(-1, Math.min(1, sample));
      this.frame[this.length++] = Math.round(
        value * (value < 0 ? 32768 : 32767),
      );
      if (this.length === this.frame.length) this.emit();
    }
    return true;
  }
}
registerProcessor('microphone-frames', MicrophoneFrames);
