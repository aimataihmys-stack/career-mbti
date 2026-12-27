// api/_lib/wav.js — raw PCM → WAV(RIFF/WAVE) 컨테이너 헬퍼.
// Lyria RealTime 출력(48kHz·16-bit·stereo raw PCM)에 표준 44바이트 WAV 헤더를 붙인다.
// 순수 함수(외부 의존 없음). base64/PCM 내용은 로그에 남기지 않는다.

/**
 * 16-bit(기본) PCM 버퍼에 표준 WAV 헤더를 부착해 재생 가능한 WAV Buffer로 반환.
 * @param {Buffer} pcmBuffer - 인터리브된 raw PCM 샘플.
 * @param {{sampleRate?:number, channels?:number, bitDepth?:number}} [opts]
 * @returns {Buffer} 완성된 WAV(헤더+데이터).
 */
export function pcmToWav(pcmBuffer, { sampleRate = 48000, channels = 2, bitDepth = 16 } = {}) {
  const bytesPerSample = bitDepth / 8;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = pcmBuffer.length;

  const header = Buffer.alloc(44);
  // RIFF chunk descriptor
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + dataSize, 4); // ChunkSize = 36 + Subchunk2Size
  header.write("WAVE", 8, "ascii");
  // fmt sub-chunk
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16); // Subchunk1Size = 16 for PCM
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM, uncompressed)
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitDepth, 34);
  // data sub-chunk
  header.write("data", 36, "ascii");
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer], header.length + dataSize);
}
