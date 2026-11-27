// PNG generati al volo per i test di caricamento immagini (firma, logo),
// senza file binari nel repo: RGBA, filtro 0, zlib di Node.
import { deflateSync } from "node:zlib";

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

// pixel(x, y) → [r, g, b, a]
export function makePng(width, height, pixel) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x++) raw.set(pixel(x, y), y * (width * 4 + 1) + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// "Foto" di una firma: tratto scuro ondulato su carta bianca, con margini ampi.
export function signaturePhoto() {
  return makePng(800, 500, (x, y) => {
    const curve = 250 + Math.sin(x / 40) * 40;
    const ink = x > 150 && x < 650 && Math.abs(y - curve) < 5;
    return ink ? [20, 30, 90, 255] : [250, 249, 245, 255];
  });
}

export const blankPhoto = () => makePng(300, 200, () => [255, 255, 255, 255]);

// Logo quadrato a due colori.
export const logoPng = () => makePng(300, 300, (x, y) => (x < 150 ? [161, 74, 34, 255] : [26, 26, 26, (y % 2) ? 255 : 200]));
