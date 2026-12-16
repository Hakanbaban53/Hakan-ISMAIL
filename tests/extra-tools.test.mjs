import test from 'node:test';
import assert from 'node:assert/strict';
import { convertBase, convertBytes, transferTime, inspectUrl, textStats, colorConvert, jwtDecode } from '../src/lib/tools.mjs';
test('base conversions and signed exact integers', () => { assert.match(convertBase('FF', 16), /Decimal: 255/); assert.match(convertBase('-101', 2), /Decimal: -5/); assert.match(convertBase('9007199254740993', 10), /Hexadecimal: 20000000000001/); assert.match(convertBase('777', 8), /Decimal: 511/); for (const x of [['2', 2], ['0xff', 16], ['1.5', 10], ['1', 3], ['', 10], ['1'.repeat(257), 10]])
    assert.throws(() => convertBase(...x)); });
test('SI and IEC units and invalid amounts', () => { assert.match(convertBytes('1', 'KiB'), /^B: 1024\n/); assert.match(convertBytes('1', 'GB'), /^B: 1000000000\n/); assert.match(convertBytes(0, 'B'), /^B: 0/); for (const x of [['', 'B'], [-1, 'B'], ['Infinity', 'B'], [1, 'bad'], [1e308, 'TB']])
    assert.throws(() => convertBytes(...x)); });
test('transfer duration and rate conversions', () => { assert.match(transferTime(10, 'GB', 100, 'Mbps'), /^0d 0h 13m 20s/); assert.match(transferTime(1, 'MiB', 1, 'MiB/s'), /^0d 0h 0m 1s/); assert.match(transferTime(0, 'B', 1, 'Mbps'), /^0d 0h 0m 0s/); for (const x of [[1, 'GB', 0, 'Mbps'], [-1, 'GB', 2, 'Mbps'], [1, 'B', -1, 'Mbps'], [1, 'B', 1, 'bad'], ['', 'GB', 1, 'Mbps']])
    assert.throws(() => transferTime(...x)); });
test('URL inspector preserves repeated parameters and hides credentials', () => { const out = inspectUrl('https://user:secret@example.org:8443/a?q=hello+world&q=2#foo'); assert.match(out, /Port: 8443/); assert.match(out, /"q": "hello world"/); assert.match(out, /"q": "2"/); assert.match(out, /Credentials present: yes/); assert.doesNotMatch(out, /secret/); assert.match(inspectUrl('http://example.org'), /Port: 80/); for (const s of ['javascript:alert(1)', 'foo', 'file:///etc/passwd'])
    assert.throws(() => inspectUrl(s)); });
test('text counts handle Unicode and line endings', () => { assert.match(textStats('🐧 İ\r\nx'), /code points\): 6/); assert.match(textStats('🐧 İ\r\nx'), /UTF-8 bytes: 10/); assert.match(textStats('🐧 İ\r\nx'), /Lines: 2/); assert.match(textStats(''), /Lines: 0/); assert.match(textStats('  '), /Words \(whitespace-separated\): 0/); });
test('color conversion primary, grayscale, shorthand and validation', () => { assert.equal(colorConvert('#f00'), 'HEX: #FF0000\nRGB: rgb(255, 0, 0)\nHSL: hsl(0, 100%, 50%)'); assert.match(colorConvert('00ff00'), /hsl\(120, 100%, 50%\)/); assert.match(colorConvert('0000ff'), /hsl\(240, 100%, 50%\)/); assert.match(colorConvert('fff'), /hsl\(0, 0%, 100%\)/); assert.match(colorConvert('000'), /hsl\(0, 0%, 0%\)/); for (const s of ['#ggg', '#abcd', '#', '12345678'])
    assert.throws(() => colorConvert(s)); });
test('JWT decoder explicitly unverified, malformed tokens rejected', () => { const token = 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJleGFtcGxlIn0.'; assert.match(jwtDecode(token), /"sub": "example"/); assert.match(jwtDecode(token), /Signature not verified/); for (const s of ['a.b', 'a.b.c', 'e30.e30.!!!', 'e30.W10.', 'e30.bnVsbA.', 'x'.repeat(65537)])
    assert.throws(() => jwtDecode(s)); });
