// Gradium's file API accepts WAV. MediaRecorder chooses a different container on each browser.
export async function toWav(blob) {
  const context = new AudioContext();
  let decoded;
  try {
    decoded = await context.decodeAudioData(await blob.arrayBuffer());
  } finally {
    await context.close();
  }
  const sampleRate = 24000;
  const frameCount = Math.ceil(decoded.duration * sampleRate);
  if (!frameCount || frameCount > sampleRate * 40) {
    throw new Error('Record an idea lasting up to 40 seconds.');
  }

  const mixer = new OfflineAudioContext(1, frameCount, sampleRate);
  const source = mixer.createBufferSource();
  source.buffer = decoded;
  source.connect(mixer.destination);
  source.start();
  const mono = (await mixer.startRendering()).getChannelData(0);
  const buffer = new ArrayBuffer(44 + mono.length * 2);
  const header = new DataView(buffer);
  const writeLabel = (offset, label) => {
    for (let i = 0; i < label.length; i++)
      header.setUint8(offset + i, label.charCodeAt(i));
  };

  writeLabel(0, 'RIFF');
  header.setUint32(4, buffer.byteLength - 8, true);
  writeLabel(8, 'WAVE');
  writeLabel(12, 'fmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, sampleRate, true);
  header.setUint32(28, sampleRate * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  writeLabel(36, 'data');
  header.setUint32(40, mono.length * 2, true);

  for (let i = 0; i < mono.length; i++) {
    const sample = Math.max(-1, Math.min(1, mono[i]));
    header.setInt16(
      44 + i * 2,
      Math.round(sample * (sample < 0 ? 32768 : 32767)),
      true,
    );
  }
  return new Blob([buffer], { type: 'audio/wav' });
}
