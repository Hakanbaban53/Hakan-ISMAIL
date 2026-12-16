import test from 'node:test';
import assert from 'node:assert/strict';
import { validImage } from '../scripts/sync-logos.mjs';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
// Exercise the header checks with a real, tiny PNG and an ICO wrapping it.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2n0AAAAASUVORK5CYII=', 'base64');
test('logo header checks accept PNG and ICO, reject wrong formats and truncated entries', () => {
    assert.equal(validImage(png, '.png'), true);
    assert.equal(validImage(png, '.ico'), false);
    assert.equal(validImage(Buffer.from('<html>'), '.png'), false);
    const oversized = Buffer.from(png);
    oversized.writeUInt32BE(4096, 16);
    assert.equal(validImage(oversized, '.png'), false);
    const ico = Buffer.alloc(22 + png.length);
    ico.writeUInt16LE(1, 2);
    ico.writeUInt16LE(1, 4);
    ico[6] = 1;
    ico[7] = 1;
    ico.writeUInt32LE(png.length, 14);
    ico.writeUInt32LE(22, 18);
    png.copy(ico, 22);
    assert.equal(validImage(ico, '.ico'), true);
    assert.equal(validImage(ico.subarray(0, 30), '.ico'), false);
    assert.equal(validImage(png, '.svg'), false);
});
test('logo sync failure and invalid arguments exit nonzero without changing manifest', async () => {
    const manifest = new URL('../data/logo-sources.json', import.meta.url);
    const before = await readFile(manifest, 'utf8');
    const root = new URL('../', import.meta.url);
    const mock = 'data:text/javascript,globalThis.fetch%3Dasync()%3D%3E(%7Bok%3Afalse%2Cstatus%3A503%7D)';
    const failed = spawnSync(process.execPath, ['--import', mock, 'scripts/sync-logos.mjs'], { cwd: root, encoding: 'utf8' });
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /logo not changed/);
    const invalid = spawnSync(process.execPath, ['scripts/sync-logos.mjs', 'Zarestia-Dev/rclone-manager', 'master', '../icon.png'], { cwd: root, encoding: 'utf8' });
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /Usage:/);
    assert.equal(await readFile(manifest, 'utf8'), before);
});

test('official site icon discovery stays inside the rcman site and ranks declared images', async () => {
    const {siteIconCandidates}=await import('../scripts/sync-logos.mjs');
    const page='https://hakanismail.info/zarestia/rcman/';
    const html=`<link rel="icon" href="small.png" sizes="32x32"><link rel="apple-touch-icon" href="large.png" sizes="192x192"><link href="assets/logo.svg" rel="icon"><link rel="icon" href="https://other.example/logo.png"><link rel="icon" href="/unrelated.png"><link rel="stylesheet" href="fake.svg">`;
    assert.deepEqual(siteIconCandidates(html,page),[page+'assets/logo.svg',page+'large.png',page+'small.png']);
    assert.equal(validImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L1 1"/></svg>'),'.svg'),true);
    assert.equal(validImage(Buffer.from('<svg><script>alert(1)</script></svg>'),'.svg'),false);
});
