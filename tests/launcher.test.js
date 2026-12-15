'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('VortexPvE.exe is a valid 64-bit Windows PE32+ launcher with embedded icon and metadata', () => {
  const exePath = path.join(__dirname, '..', 'VortexPvE.exe');
  assert.equal(fs.existsSync(exePath), true, 'VortexPvE.exe must exist in repository root');

  const buf = fs.readFileSync(exePath);
  assert.ok(buf.length > 50_000 && buf.length < 5_000_000, `Unexpected exe size: ${buf.length}`);

  // DOS MZ header
  assert.equal(buf.slice(0, 2).toString('ascii'), 'MZ');

  // PE32+ x86_64 header
  const peOff = buf.readUInt32LE(0x3c);
  assert.equal(buf.slice(peOff, peOff + 4).toString('ascii'), 'PE\0\0');
  assert.equal(buf.readUInt16LE(peOff + 4), 0x8664); // IMAGE_FILE_MACHINE_AMD64
  assert.equal(buf.readUInt16LE(peOff + 24), 0x20b); // PE32+ Optional Header

  // Embedded PNG-in-ICO custom icon & UTF-16LE VersionInfo metadata
  assert.ok(buf.includes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'Embedded PNG icon missing');
  assert.ok(buf.includes(Buffer.from('VortexPvE', 'utf16le')), 'VersionInfo ProductName missing');

  // Uses only standard OS DLLs
  const lower = buf.toString('latin1').toLowerCase();
  for (const dll of ['kernel32.dll', 'user32.dll', 'shell32.dll', 'ws2_32.dll']) {
    assert.ok(lower.includes(dll), `Missing expected Win32 import: ${dll}`);
  }
});
