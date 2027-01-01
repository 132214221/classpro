// 登入驗證碼圖片：在伺服器端畫成 PNG 點陣圖，回傳內容裡只有像素，不含答案文字。

const WIDTH = 296;
const HEIGHT = 92;
const STROKE_RADIUS = 3.6;
const NOISE_RADIUS = 1.1;

// 色盤：0 背景、1~5 字元與干擾線、6 雜點
const PALETTE = [
    [0xf1, 0xf7, 0xfb],
    [0x07, 0x59, 0x85],
    [0x0e, 0x4d, 0x7a],
    [0x14, 0x4f, 0x96],
    [0x00, 0x62, 0x8f],
    [0x1e, 0x3a, 0x5f],
    [0x7a, 0xa6, 0xbd],
];
const INK_COLORS = 5;
const DOT_COLOR = 6;

// 字形以折線描述（x 0~4、y 0~6），"|" 分隔不同筆畫
const GLYPHS: Record<string, string> = {
    '2': '0,1 1,0 3,0 4,1 4,2 0,6 4,6',
    '3': '0,0 4,0 2,2.5 3,2.5 4,3.5 4,5 3,6 1,6 0,5',
    '4': '3,6 3,0 0,4 4,4',
    '5': '4,0 0,0 0,2.7 3,2.7 4,3.7 4,5 3,6 1,6 0,5',
    '6': '3.5,0 1.5,0 0,2 0,5 1,6 3,6 4,5 4,4 3,3 0,3',
    '7': '0,0 4,0 1.5,6',
    '8': '1,0 3,0 4,1 4,2 3,3 1,3 0,2 0,1 1,0|1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3',
    '9': '4,3 1,3 0,2 0,1 1,0 3,0 4,1 4,4 2.5,6 0.5,6',
    A: '0,6 2,0 4,6|0.8,4 3.2,4',
    B: '0,0 0,6 3,6 4,5 4,4 3,3 0,3|0,0 3,0 4,1 4,2 3,3',
    C: '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5',
    D: '0,0 0,6 2.5,6 4,4.5 4,1.5 2.5,0 0,0',
    E: '4,0 0,0 0,6 4,6|0,3 3,3',
    F: '4,0 0,0 0,6|0,3 3,3',
    G: '4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,3.2 2.3,3.2',
    H: '0,0 0,6|4,0 4,6|0,3 4,3',
    J: '1.5,0 4,0 4,5 3,6 1,6 0,5 0,4',
    K: '0,0 0,6|4,0 0,3.5|1.5,2.4 4,6',
    L: '0,0 0,6 4,6',
    M: '0,6 0,0 2,3 4,0 4,6',
    N: '0,6 0,0 4,6 4,0',
    P: '0,6 0,0 3,0 4,1 4,2 3,3 0,3',
    Q: '1,0 3,0 4,1 4,4.5 2.8,6 1,6 0,5 0,1 1,0|2.3,4.2 4,6',
    R: '0,6 0,0 3,0 4,1 4,2 3,3 0,3|2,3 4,6',
    S: '4,1 3,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 1,6 0,5',
    T: '0,0 4,0|2,0 2,6',
    U: '0,0 0,5 1,6 3,6 4,5 4,0',
    V: '0,0 2,6 4,0',
    W: '0,0 1,6 2,2.5 3,6 4,0',
    X: '0,0 4,6|4,0 0,6',
    Y: '0,0 2,3 4,0|2,3 2,6',
    Z: '0,0 4,0 0,6 4,6',
};

export const CAPTCHA_ALPHABET = Object.keys(GLYPHS).sort().join('');

export function randomInt(maxExclusive: number): number {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % maxExclusive;
}

function randomBetween(min: number, max: number): number {
    return min + (randomInt(10_000) / 10_000) * (max - min);
}

interface Segment {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color: number;
    radius: number;
}

function glyphSegments(ch: string, index: number): Segment[] {
    const definition = GLYPHS[ch];
    if (!definition) throw new Error(`不支援的驗證碼字元`);
    const centerX = 50 + index * 66 + randomBetween(-7, 7);
    const centerY = HEIGHT / 2 + randomBetween(-7, 7);
    const scaleX = randomBetween(7.6, 9.4);
    const scaleY = randomBetween(7.6, 9.0);
    const angle = randomBetween(-0.3, 0.3);
    const shear = randomBetween(-0.22, 0.22);
    const color = 1 + randomInt(INK_COLORS);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    const place = (point: string): [number, number] => {
        const [gx, gy] = point.split(',').map(Number);
        const dy = (gy - 3 + randomBetween(-0.18, 0.18)) * scaleY;
        const dx = (gx - 2 + randomBetween(-0.18, 0.18)) * scaleX + shear * dy;
        return [centerX + dx * cos - dy * sin, centerY + dx * sin + dy * cos];
    };

    return definition.split('|').flatMap(stroke => {
        const points = stroke.split(' ').map(place);
        return points.slice(1).map(([x2, y2], i) => ({
            x1: points[i][0], y1: points[i][1], x2, y2, color, radius: STROKE_RADIUS,
        }));
    });
}

function noiseSegments(): Segment[] {
    return Array.from({ length: 5 }, () => ({
        x1: randomBetween(0, WIDTH * 0.6),
        y1: randomBetween(8, HEIGHT - 8),
        x2: randomBetween(WIDTH * 0.4, WIDTH),
        y2: randomBetween(8, HEIGHT - 8),
        color: 1 + randomInt(INK_COLORS),
        radius: NOISE_RADIUS,
    }));
}

function distanceSquared(px: number, py: number, s: Segment): number {
    const vx = s.x2 - s.x1;
    const vy = s.y2 - s.y1;
    const length = vx * vx + vy * vy;
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - s.x1) * vx + (py - s.y1) * vy) / length));
    const dx = px - s.x1 - t * vx;
    const dy = py - s.y1 - t * vy;
    return dx * dx + dy * dy;
}

/** 回傳每列開頭帶 filter byte 的索引色掃描線資料。 */
function rasterize(code: string): Uint8Array {
    const segments = [...code].flatMap((ch, i) => glyphSegments(ch, i)).concat(noiseSegments());
    const waveX = { amp: randomBetween(2, 3.8), period: randomBetween(11, 17), phase: randomBetween(0, 6.28) };
    const waveY = { amp: randomBetween(2, 3.8), period: randomBetween(22, 34), phase: randomBetween(0, 6.28) };
    const rows = new Uint8Array((WIDTH + 1) * HEIGHT);

    for (let y = 0; y < HEIGHT; y++) {
        for (let x = 0; x < WIDTH; x++) {
            const u = x + waveX.amp * Math.sin(y / waveX.period + waveX.phase);
            const v = y + waveY.amp * Math.sin(x / waveY.period + waveY.phase);
            const hit = segments.find(s => distanceSquared(u, v, s) <= s.radius * s.radius);
            if (hit) rows[y * (WIDTH + 1) + 1 + x] = hit.color;
        }
    }

    for (let i = 0; i < 260; i++) {
        const x = randomInt(WIDTH - 1);
        const y = randomInt(HEIGHT - 1);
        for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
            rows[(y + oy) * (WIDTH + 1) + 1 + x + ox] = DOT_COLOR;
        }
    }
    return rows;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
    let c = 0xffffffff;
    for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
    const chunk = new Uint8Array(12 + data.length);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, data.length);
    chunk.set(new TextEncoder().encode(type), 4);
    chunk.set(data, 8);
    view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
    return chunk;
}

async function zlibCompress(data: Uint8Array): Promise<Uint8Array> {
    const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function renderCaptchaPngDataUrl(code: string): Promise<string> {
    const header = new Uint8Array(13);
    const view = new DataView(header.buffer);
    view.setUint32(0, WIDTH);
    view.setUint32(4, HEIGHT);
    header.set([8, 3, 0, 0, 0], 8); // 8-bit、索引色

    const parts = [
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        pngChunk('IHDR', header),
        pngChunk('PLTE', new Uint8Array(PALETTE.flat())),
        pngChunk('IDAT', await zlibCompress(rasterize(code))),
        pngChunk('IEND', new Uint8Array(0)),
    ];

    let binary = '';
    for (const part of parts) {
        for (const byte of part) binary += String.fromCharCode(byte);
    }
    return `data:image/png;base64,${btoa(binary)}`;
}
