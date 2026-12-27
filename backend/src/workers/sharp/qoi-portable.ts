import { QOIdecodeJS } from 'picsur-shared/dist/util/qoi-decode';
export function QOIdecode(data: Buffer) {
  if (
    data.length < 22 ||
    data.readUInt32BE(4) * data.readUInt32BE(8) > 64 * 1024 * 1024
  )
    throw Error('Invalid QOI dimensions');
  const decoded = QOIdecodeJS(
    data.buffer as ArrayBuffer,
    data.byteOffset,
    data.length,
    4,
  );
  return {
    ...decoded,
    pixels: Buffer.from(decoded.data),
    channels: 4 as const,
  };
}
// Portable fallback for Windows without native add-ons. Use run and literal chunks.
export function QOIencode(
  pixels: Buffer,
  {
    width,
    height,
    channels,
  }: { width: number; height: number; channels: 3 | 4 },
) {
  const out = Buffer.alloc(22 + width * height * (channels + 1));
  out.write('qoif');
  out.writeUInt32BE(width, 4);
  out.writeUInt32BE(height, 8);
  out[12] = channels;
  let i = 14,
    run = 0;
  for (let p = 0; p < pixels.length; p += channels) {
    if (
      p &&
      pixels.subarray(p, p + channels).equals(pixels.subarray(p - channels, p))
    ) {
      if (++run === 62) {
        out[i++] = 0xfd;
        run = 0;
      }
      continue;
    }
    if (run) {
      out[i++] = 0xc0 | (run - 1);
      run = 0;
    }
    out[i++] = channels === 4 ? 255 : 254;
    i += pixels.copy(out, i, p, p + channels);
  }
  if (run) out[i++] = 0xc0 | (run - 1);
  out[i + 7] = 1;
  return out.subarray(0, i + 8);
}
