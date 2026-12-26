// Minimal PNG reader/writer for the Art Forge. Uses Node zlib only: no extra packages.
// Supports 8-bit greyscale, RGB, indexed and RGBA, including tRNS. Writes 8-bit RGBA.

import { deflateSync, inflateSync } from "node:zlib";

export interface RgbaImage {
  w: number;
  h: number;
  data: Uint8Array; // length w*h*4
}

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    let c = (crc ^ buf[n]!) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

export function encodePng(img: RgbaImage): Buffer {
  const { w, h, data } = img;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    raw.set(data.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([SIG, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function unfilter(raw: Buffer, w: number, h: number, bpp: number): Buffer {
  const stride = w * bpp;
  const out = Buffer.alloc(stride * h);
  let src = 0;
  for (let y = 0; y < h; y++) {
    const filter = raw[src++]!;
    const row = y * stride;
    const prev = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[src++]!;
      const a = x >= bpp ? out[row + x - bpp]! : 0;
      const b = y > 0 ? out[prev + x]! : 0;
      const c = y > 0 && x >= bpp ? out[prev + x - bpp]! : 0;
      let n = v;
      if (filter === 1) n = (v + a) & 255;
      else if (filter === 2) n = (v + b) & 255;
      else if (filter === 3) n = (v + ((a + b) >> 1)) & 255;
      else if (filter === 4) n = (v + paeth(a, b, c)) & 255;
      else if (filter !== 0) throw new Error("Unsupported PNG filter.");
      out[row + x] = n;
    }
  }
  return out;
}

export function decodePng(buf: Buffer): RgbaImage {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) throw new Error("That file is not a PNG.");
  let off = 8;
  let w = 0, h = 0, depth = 0, color = 0, interlace = 0;
  const idat: Buffer[] = [];
  let plte: Buffer | null = null;
  let trns: Buffer | null = null;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("latin1", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      depth = data[8]!;
      color = data[9]!;
      interlace = data[12]!;
    } else if (type === "PLTE") plte = Buffer.from(data);
    else if (type === "tRNS") trns = Buffer.from(data);
    else if (type === "IDAT") idat.push(Buffer.from(data));
    else if (type === "IEND") break;
  }
  if (!w || !h) throw new Error("PNG is missing its header.");
  if (depth !== 8) throw new Error("Art Forge needs an 8-bit PNG.");
  if (interlace) throw new Error("Art Forge needs a non-interlaced PNG.");
  const bpp = color === 6 ? 4 : color === 2 ? 3 : color === 4 ? 2 : 1;
  const inflated = inflateSync(Buffer.concat(idat));
  const raw = unfilter(inflated, w, h, bpp);
  const data = new Uint8Array(w * h * 4);
  for (let i = 0, p = 0; i < w * h; i++) {
    let r = 0, g = 0, b = 0, a = 255;
    if (color === 6) { r = raw[p]!; g = raw[p + 1]!; b = raw[p + 2]!; a = raw[p + 3]!; p += 4; }
    else if (color === 2) {
      r = raw[p]!; g = raw[p + 1]!; b = raw[p + 2]!; p += 3;
      if (trns && trns.length >= 6 && r === trns.readUInt16BE(0) && g === trns.readUInt16BE(2) && b === trns.readUInt16BE(4)) a = 0;
    } else if (color === 0) {
      r = g = b = raw[p]!; p += 1;
      if (trns && trns.length >= 2 && r === trns.readUInt16BE(0)) a = 0;
    } else if (color === 4) { r = g = b = raw[p]!; a = raw[p + 1]!; p += 2; }
    else if (color === 3) {
      const idx = raw[p]!; p += 1;
      if (!plte) throw new Error("Indexed PNG is missing its palette.");
      r = plte[idx * 3]!; g = plte[idx * 3 + 1]!; b = plte[idx * 3 + 2]!;
      a = trns && idx < trns.length ? trns[idx]! : 255;
    } else throw new Error("Unsupported PNG colour type.");
    const o = i * 4;
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = a;
  }
  return { w, h, data };
}

export function isPng(buf: Buffer): boolean {
  return buf.length >= 8 && buf.subarray(0, 8).equals(SIG);
}
