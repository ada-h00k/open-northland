const BYTES_PER_SAMPLE = 2;

/** A 16-bit PCM wav of `samples`, interleaved when there are more `channels`; the pack ships its clips mono. */
export function pcmWav(samples: Int16Array, sampleRate: number, channels = 1): Uint8Array {
  const header = new DataView(new ArrayBuffer(44));
  const ascii = (at: number, text: string): void => {
    for (const [i, char] of [...text].entries()) header.setUint8(at + i, char.charCodeAt(0));
  };
  ascii(0, 'RIFF');
  header.setUint32(4, 36 + samples.byteLength, true);
  ascii(8, 'WAVEfmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, channels, true);
  header.setUint32(24, sampleRate, true);
  header.setUint32(28, sampleRate * channels * BYTES_PER_SAMPLE, true);
  header.setUint16(32, channels * BYTES_PER_SAMPLE, true);
  header.setUint16(34, 16, true);
  ascii(36, 'data');
  header.setUint32(40, samples.byteLength, true);
  const out = new Uint8Array(44 + samples.byteLength);
  out.set(new Uint8Array(header.buffer));
  out.set(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength), 44);
  return out;
}
