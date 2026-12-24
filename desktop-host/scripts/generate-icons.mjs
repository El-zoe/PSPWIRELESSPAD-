import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BUILD_DIR = path.resolve(__dirname, '..', 'build');

// CRC32 table for valid PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function parseHex(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function distToRoundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - r;
}

function blendPixel(rgba, idx, r, g, b, a) {
  if (a <= 0) return;
  const alpha = Math.min(1, a);
  const inv = 1 - alpha;
  const dstA = rgba[idx + 3] / 255;
  const outA = alpha + dstA * inv;
  if (outA <= 0) return;
  rgba[idx] = Math.round((r * alpha + rgba[idx] * dstA * inv) / outA);
  rgba[idx + 1] = Math.round((g * alpha + rgba[idx + 1] * dstA * inv) / outA);
  rgba[idx + 2] = Math.round((b * alpha + rgba[idx + 2] * dstA * inv) / outA);
  rgba[idx + 3] = Math.round(outA * 255);
}

/**
 * Renders the PSP Wireless Pad emblem at arbitrary square resolution with
 * anti-aliased SDF geometry matching /public/icon.svg and the dark gaming UI.
 */
function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const s = size / 512;
  const aa = Math.max(0.75, 1.0);

  const bg = parseHex('#0c0e12');
  const bgBorder = parseHex('#252d3d');
  const shellFill = parseHex('#171b23');
  const shellStroke = parseHex('#354056');
  const screenFill = parseHex('#0d1016');
  const screenStroke = parseHex('#263042');
  const dpadFill = parseHex('#2d3647');
  const dpadStroke = parseHex('#54627c');
  const btnFill = parseHex('#1a2029');
  const triColor = parseHex('#2fd4a2');
  const cirColor = parseHex('#f0636e');
  const crsColor = parseHex('#5fa8ff');
  const sqrColor = parseHex('#d47ee8');
  const wifiColor = parseHex('#5fa8ff');
  const wifiGlow = parseHex('#2fd4a2');

  const faceButtons = [
    { x: 392 * s, y: 222 * s, r: 15 * s, color: triColor },
    { x: 426 * s, y: 260 * s, r: 15 * s, color: cirColor },
    { x: 392 * s, y: 298 * s, r: 15 * s, color: crsColor },
    { x: 358 * s, y: 260 * s, r: 15 * s, color: sqrColor },
  ];

  const smoothAlpha = (d) => Math.max(0, Math.min(1, 0.5 - d / aa));

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * size + x) * 4;

      // Base rounded square tile
      const tileD = distToRoundedRect(px, py, 256 * s, 256 * s, 248 * s, 248 * s, 108 * s);
      const tileA = smoothAlpha(tileD);
      if (tileA <= 0) continue;

      // Subtle vertical dark gradient on background tile
      const grad = py / size;
      const br = Math.min(255, bg[0] + Math.round((1 - grad) * 14));
      const bgc = Math.min(255, bg[1] + Math.round((1 - grad) * 18));
      const bb = Math.min(255, bg[2] + Math.round((1 - grad) * 28));
      blendPixel(rgba, idx, br, bgc, bb, tileA);

      // Subtle outer rim highlight
      const rimD = Math.abs(tileD + 4 * s) - 3.5 * s;
      const rimA = smoothAlpha(rimD) * tileA * 0.7;
      blendPixel(rgba, idx, bgBorder[0], bgBorder[1], bgBorder[2], rimA);

      // Wireless signal arcs above PSP silhouette
      const arcCx = 256 * s;
      const arcCy = 132 * s;
      const arcDist = Math.hypot(px - arcCx, py - arcCy);
      if (py < arcCy) {
        const dx = Math.abs(px - arcCx);
        const angleOk = dx / Math.max(0.001, arcDist) < 0.74;
        if (angleOk) {
          const arc1 = Math.abs(arcDist - 42 * s) - 7 * s;
          const arc2 = Math.abs(arcDist - 74 * s) - 7 * s;
          const a1 = smoothAlpha(arc1);
          const a2 = smoothAlpha(arc2);
          if (a1 > 0) blendPixel(rgba, idx, wifiGlow[0], wifiGlow[1], wifiGlow[2], a1);
          if (a2 > 0) blendPixel(rgba, idx, wifiColor[0], wifiColor[1], wifiColor[2], a2 * 0.9);
        }
      }
      const wifiDotD = Math.hypot(px - arcCx, py - (122 * s)) - 10 * s;
      blendPixel(rgba, idx, wifiGlow[0], wifiGlow[1], wifiGlow[2], smoothAlpha(wifiDotD));

      // PSP Handheld body
      const bodyD = distToRoundedRect(px, py, 256 * s, 260 * s, 212 * s, 108 * s, 108 * s);
      blendPixel(rgba, idx, shellFill[0], shellFill[1], shellFill[2], smoothAlpha(bodyD));
      const bodyStrokeD = Math.abs(bodyD) - Math.max(1.2, 5.5 * s);
      blendPixel(rgba, idx, shellStroke[0], shellStroke[1], shellStroke[2], smoothAlpha(bodyStrokeD));

      // Center screen bezel
      const scrD = distToRoundedRect(px, py, 256 * s, 260 * s, 90 * s, 62 * s, 14 * s);
      blendPixel(rgba, idx, screenFill[0], screenFill[1], screenFill[2], smoothAlpha(scrD));
      const scrStrokeD = Math.abs(scrD) - Math.max(1, 3.2 * s);
      blendPixel(rgba, idx, screenStroke[0], screenStroke[1], screenStroke[2], smoothAlpha(scrStrokeD));

      // Subtle glowing accent bar inside screen
      const barD = distToRoundedRect(px, py, 256 * s, 260 * s, 44 * s, 4.5 * s, 4 * s);
      blendPixel(rgba, idx, wifiColor[0], wifiColor[1], wifiColor[2], smoothAlpha(barD) * 0.55);

      // Left D-Pad (plus sign)
      const dv = distToRoundedRect(px, py, 120 * s, 254 * s, 13 * s, 40 * s, 5 * s);
      const dh = distToRoundedRect(px, py, 120 * s, 254 * s, 40 * s, 13 * s, 5 * s);
      const dpadD = Math.min(dv, dh);
      blendPixel(rgba, idx, dpadFill[0], dpadFill[1], dpadFill[2], smoothAlpha(dpadD));
      const dpadStrokeD = Math.abs(dpadD) - Math.max(0.8, 2.2 * s);
      blendPixel(rgba, idx, dpadStroke[0], dpadStroke[1], dpadStroke[2], smoothAlpha(dpadStrokeD));

      // Left Analog nub
      const nubOuterD = Math.hypot(px - 120 * s, py - 322 * s) - 20 * s;
      blendPixel(rgba, idx, screenFill[0], screenFill[1], screenFill[2], smoothAlpha(nubOuterD));
      const nubRingD = Math.abs(nubOuterD) - Math.max(0.8, 2.5 * s);
      blendPixel(rgba, idx, shellStroke[0], shellStroke[1], shellStroke[2], smoothAlpha(nubRingD));
      const nubInnerD = Math.hypot(px - 120 * s, py - 322 * s) - 9 * s;
      blendPixel(rgba, idx, dpadStroke[0], dpadStroke[1], dpadStroke[2], smoothAlpha(nubInnerD));

      // Right Face Buttons (△ ○ × □)
      for (const btn of faceButtons) {
        const bd = Math.hypot(px - btn.x, py - btn.y) - btn.r;
        blendPixel(rgba, idx, btnFill[0], btnFill[1], btnFill[2], smoothAlpha(bd));
        const ring = Math.abs(bd) - Math.max(1.1, 4.2 * s);
        blendPixel(rgba, idx, btn.color[0], btn.color[1], btn.color[2], smoothAlpha(ring));
      }
    }
  }

  return rgba;
}

/**
 * Packages multiple PNG buffers into a valid Windows .ico container
 * (supported by Windows Vista/7/10/11, Electron, and electron-builder/NSIS).
 */
function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(entries.length, 4);

  const dirBuffers = [];
  const dataBuffers = [];
  let offset = 6 + entries.length * 16;

  for (const { size, png } of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = size >= 256 ? 0 : size; // width (0 = 256)
    dir[1] = size >= 256 ? 0 : size; // height (0 = 256)
    dir[2] = 0; // palette count
    dir[3] = 0; // reserved
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirBuffers.push(dir);
    dataBuffers.push(png);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirBuffers, ...dataBuffers]);
}

const BRAND_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <rect x="8" y="8" width="496" height="496" rx="108" fill="#0c0e12" stroke="#252d3d" stroke-width="8"/>
  <path d="M204 102a74 74 0 0 1 104 0" stroke="#5fa8ff" stroke-width="14" stroke-linecap="round"/>
  <path d="M226 118a42 42 0 0 1 60 0" stroke="#2fd4a2" stroke-width="14" stroke-linecap="round"/>
  <circle cx="256" cy="122" r="10" fill="#2fd4a2"/>
  <rect x="44" y="152" width="424" height="216" rx="108" fill="#171b23" stroke="#354056" stroke-width="10"/>
  <rect x="166" y="198" width="180" height="124" rx="14" fill="#0d1016" stroke="#263042" stroke-width="6"/>
  <rect x="212" y="255" width="88" height="10" rx="5" fill="#5fa8ff" fill-opacity="0.55"/>
  <path d="M107 214h26v27h27v26h-27v27h-26v-27H80v-26h27v-27z" fill="#2d3647" stroke="#54627c" stroke-width="4" stroke-linejoin="round"/>
  <circle cx="120" cy="322" r="20" fill="#0d1016" stroke="#354056" stroke-width="4"/>
  <circle cx="120" cy="322" r="9" fill="#54627c"/>
  <circle cx="392" cy="222" r="15" stroke="#2fd4a2" stroke-width="6" fill="#1a2029"/>
  <circle cx="426" cy="260" r="15" stroke="#f0636e" stroke-width="6" fill="#1a2029"/>
  <circle cx="392" cy="298" r="15" stroke="#5fa8ff" stroke-width="6" fill="#1a2029"/>
  <circle cx="358" cy="260" r="15" stroke="#d47ee8" stroke-width="6" fill="#1a2029"/>
</svg>
`;

fs.mkdirSync(BUILD_DIR, { recursive: true });
fs.writeFileSync(path.join(BUILD_DIR, 'icon.svg'), BRAND_SVG, 'utf8');

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const icoEntries = [];
for (const size of icoSizes) {
  const rgba = renderIconRgba(size);
  const png = encodePng(size, size, rgba);
  icoEntries.push({ size, png });
  if (size === 32) {
    fs.writeFileSync(path.join(BUILD_DIR, 'tray-icon.png'), png);
  }
  if (size === 256) {
    fs.writeFileSync(path.join(BUILD_DIR, 'icon-256.png'), png);
  }
}

const icon512 = encodePng(512, 512, renderIconRgba(512));
fs.writeFileSync(path.join(BUILD_DIR, 'icon.png'), icon512);

const icoBuffer = buildIco(icoEntries);
fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), icoBuffer);

console.log(`Generated branding assets in ${BUILD_DIR}:`);
console.log(`  - icon.svg`);
console.log(`  - icon.png (512x512, ${icon512.length} bytes)`);
console.log(`  - icon-256.png (256x256)`);
console.log(`  - tray-icon.png (32x32)`);
console.log(`  - icon.ico (${icoSizes.join(', ')} px, ${icoBuffer.length} bytes)`);
