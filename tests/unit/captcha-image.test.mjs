import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateSync } from 'node:zlib';
import { CAPTCHA_ALPHABET, renderCaptchaPngDataUrl } from '../../backend/supabase/functions/auth-login/captcha-image.ts';

function decodePng(dataUrl) {
    assert.match(dataUrl, /^data:image\/png;base64,/u);
    const bytes = Buffer.from(dataUrl.split(',')[1], 'base64');
    assert.deepEqual([...bytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const chunks = {};
    for (let offset = 8; offset < bytes.length;) {
        const length = bytes.readUInt32BE(offset);
        chunks[bytes.toString('latin1', offset + 4, offset + 8)] = bytes.subarray(offset + 8, offset + 8 + length);
        offset += 12 + length;
    }
    return { bytes, chunks };
}

test('驗證碼圖片是 PNG 點陣圖，不夾帶答案文字', async () => {
    const code = 'K7M2';
    const { bytes, chunks } = decodePng(await renderCaptchaPngDataUrl(code));
    assert.deepEqual(Object.keys(chunks), ['IHDR', 'PLTE', 'IDAT', 'IEND']);
    const width = chunks.IHDR.readUInt32BE(0);
    const height = chunks.IHDR.readUInt32BE(4);
    assert.equal(inflateSync(chunks.IDAT).length, (width + 1) * height);
    assert.equal(bytes.includes(code), false);
    assert.equal(bytes.includes('<text'), false);
});

test('相同答案每次畫出的圖片都不同', async () => {
    assert.notEqual(await renderCaptchaPngDataUrl('K7M2'), await renderCaptchaPngDataUrl('K7M2'));
});

test('驗證碼字元集不含易混淆字元，且每個字元都畫得出來', async () => {
    assert.equal(CAPTCHA_ALPHABET, '23456789ABCDEFGHJKLMNPQRSTUVWXYZ');
    for (let i = 0; i < CAPTCHA_ALPHABET.length; i += 4) {
        const { chunks } = decodePng(await renderCaptchaPngDataUrl(CAPTCHA_ALPHABET.slice(i, i + 4)));
        const pixels = inflateSync(chunks.IDAT);
        assert.ok(pixels.filter(value => value >= 1 && value <= 5).length > 1000);
    }
});
