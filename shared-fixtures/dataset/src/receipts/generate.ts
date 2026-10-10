/**
 * One-off script that creates the 40 sample receipt files (14 JPEG, 10 PNG, 6 HEIC, 10 PDF).
 * The output is committed and checksummed in manifest.json; this is NOT part of `dataset:generate`
 * and is not expected to be re-run. JPEG and HEIC are converted from the PNG with macOS `sips`.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { RECEIPTS_DIR } from "../io.ts";
import { Rng } from "../prng.ts";

const GLYPHS: Record<string, string[]> = {
  R: ["1111.", "1...1", "1...1", "1111.", "1.1..", "1..1.", "1...1"],
  E: ["11111", "1....", "1....", "1111.", "1....", "1....", "11111"],
  C: [".1111", "1....", "1....", "1....", "1....", "1....", ".1111"],
  I: ["11111", "..1..", "..1..", "..1..", "..1..", "..1..", "11111"],
  P: ["1111.", "1...1", "1...1", "1111.", "1....", "1....", "1...."],
  T: ["11111", "..1..", "..1..", "..1..", "..1..", "..1..", "..1.."],
  "0": [".111.", "1...1", "1..11", "1.1.1", "11..1", "1...1", ".111."],
  "1": ["..1..", ".11..", "..1..", "..1..", "..1..", "..1..", ".111."],
  "2": [".111.", "1...1", "....1", "...1.", "..1..", ".1...", "11111"],
  "3": ["1111.", "....1", "....1", ".111.", "....1", "....1", "1111."],
  "4": ["...1.", "..11.", ".1.1.", "1..1.", "11111", "...1.", "...1."],
  "5": ["11111", "1....", "1111.", "....1", "....1", "1...1", ".111."],
  "6": [".111.", "1....", "1....", "1111.", "1...1", "1...1", ".111."],
  "7": ["11111", "....1", "...1.", "..1..", ".1...", ".1...", ".1..."],
  "8": [".111.", "1...1", "1...1", ".111.", "1...1", "1...1", ".111."],
  "9": [".111.", "1...1", "1...1", ".1111", "....1", "....1", ".111."],
};

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(width: number, height: number, pixel: Uint8Array): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    Buffer.from(pixel.subarray(y * width * 3, (y + 1) * width * 3)).copy(
      raw,
      y * (width * 3 + 1) + 1,
    );
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function renderReceipt(n: number): Buffer {
  const rng = Rng.forStream(20261010, `receipt:${n}`);
  const width = 360;
  const height = 420 + rng.int(0, 480);
  const tint = rng.int(238, 255);
  const px = new Uint8Array(width * height * 3).fill(tint);
  const rect = (x: number, y: number, w: number, h: number, v: number) => {
    for (let yy = y; yy < Math.min(height, y + h); yy++)
      for (let xx = x; xx < Math.min(width, x + w); xx++)
        px.fill(v, (yy * width + xx) * 3, (yy * width + xx) * 3 + 3);
  };
  const text = (s: string, x: number, y: number, scale: number) => {
    let cx = x;
    for (const ch of s) {
      const g = GLYPHS[ch];
      for (const [r, row] of (g ?? []).entries()) {
        for (const [col, c] of [...row].entries()) {
          if (c === "1") rect(cx + col * scale, y + r * scale, scale, scale, 30);
        }
      }
      cx += 6 * scale;
    }
  };
  text(`RECEIPT ${String(n).padStart(2, "0")}`, 24, 24, 5);
  rect(24, 76, width - 48, 2, 120);
  let y = 100;
  const lines = rng.int(5, 14);
  for (let i = 0; i < lines && y < height - 120; i++, y += 26) {
    rect(24, y, rng.int(90, 200), 8, 90);
    rect(width - 24 - rng.int(30, 60), y, rng.int(30, 60), 8, 90);
  }
  rect(24, y + 6, width - 48, 2, 120);
  text(String(rng.int(100, 99999)), 24, y + 24, 4);
  return png(width, height, px);
}

function pdf(n: number): Buffer {
  const rng = Rng.forStream(20261010, `pdf:${n}`);
  const body = [
    `BT /F1 20 Tf 50 740 Td (Sample receipt ${String(n).padStart(2, "0")}) Tj ET`,
    ...Array.from(
      { length: rng.int(4, 10) },
      (_, i) =>
        `BT /F1 12 Tf 50 ${700 - i * 20} Td (Item ${i + 1}      ${rng.int(1, 99)}.${String(rng.int(0, 99)).padStart(2, "0")}) Tj ET`,
    ),
    `BT /F1 14 Tf 50 460 Td (TOTAL   ${rng.int(10, 900)}.${String(rng.int(0, 99)).padStart(2, "0")}) Tj ET`,
  ].join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

mkdirSync(RECEIPTS_DIR, { recursive: true });
const scratch = mkdtempSync(join(tmpdir(), "receipts-"));
try {
  const formats = [..."j".repeat(14), ..."p".repeat(10), ..."h".repeat(6), ..."d".repeat(10)];
  for (const [i, f] of formats.entries()) {
    const n = i + 1;
    const name = `sample-${String(n).padStart(2, "0")}`;
    if (f === "d") {
      writeFileSync(join(RECEIPTS_DIR, `${name}.pdf`), pdf(n));
    } else if (f === "p") {
      writeFileSync(join(RECEIPTS_DIR, `${name}.png`), renderReceipt(n));
    } else {
      const src = join(scratch, `${name}.png`);
      writeFileSync(src, renderReceipt(n));
      const [fmt, ext] = f === "j" ? ["jpeg", "jpg"] : ["heic", "heic"];
      execFileSync(
        "sips",
        ["-s", "format", fmt as string, src, "--out", join(RECEIPTS_DIR, `${name}.${ext}`)],
        {
          stdio: "ignore",
        },
      );
    }
  }
  console.log(`Wrote ${formats.length} sample receipts to ${RECEIPTS_DIR}`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
