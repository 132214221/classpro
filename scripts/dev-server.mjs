import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const serveDir = join(root, 'dist');
const headersFile = join(root, 'frontend', 'public', '_headers');
const port = Number(process.env.PORT || 8765);
const host = '127.0.0.1';

const CONTENT_TYPES = Object.freeze({
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.json': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
});

/** 安全標頭與部署平台共用同一份 _headers，本機僅額外放行本機 API。 */
function loadSecurityHeaders() {
    const headers = {};
    for (const line of readFileSync(headersFile, 'utf8').split(/\r?\n/u)) {
        const match = /^\s+([A-Za-z][A-Za-z-]*):\s*(.+)$/u.exec(line);
        if (match) headers[match[1]] = match[2];
    }
    headers['Content-Security-Policy'] = headers['Content-Security-Policy']
        .replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:* http://localhost:*");
    return headers;
}

const SECURITY_HEADERS = Object.freeze(loadSecurityHeaders());

function safeHeaders(ext) {
    return {
        ...SECURITY_HEADERS,
        'Content-Type': CONTENT_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=300',
    };
}

/**
 * 啟動時一次讀入發佈目錄，之後只用網址查表：請求內容不會拿去組檔案路徑，
 * 也沒有「先檢查、再讀取」的時間差。符號連結不收錄。
 */
async function loadFiles(base) {
    const files = new Map();
    for (const entry of await readdir(base, { withFileTypes: true, recursive: true })) {
        if (!entry.isFile()) continue;
        const full = join(entry.parentPath, entry.name);
        files.set(`/${relative(base, full).split(sep).join('/')}`, await readFile(full));
    }
    return files;
}

function sendText(res, status, message, extra = {}) {
    res.writeHead(status, {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
        ...extra,
    });
    res.end(message);
}

function requestPath(url) {
    try {
        const path = decodeURIComponent((url || '/').split('?')[0]);
        return path === '/' ? '/index.html' : path;
    } catch {
        return '';
    }
}

export async function startPreviewServer(directory = serveDir, listenPort = port) {
    const files = await loadFiles(resolve(directory));
    const server = createServer((req, res) => {
        if (!['GET', 'HEAD'].includes(req.method || '')) {
            sendText(res, 405, '', { Allow: 'GET, HEAD' });
            return;
        }
        const path = requestPath(req.url);
        const data = files.get(path);
        if (data === undefined) {
            sendText(res, 404, 'Not found');
            return;
        }
        res.writeHead(200, safeHeaders(extname(path).toLowerCase()));
        res.end(req.method === 'HEAD' ? undefined : data);
    });
    return new Promise((resolveServer, rejectServer) => {
        server.once('error', rejectServer);
        server.listen(listenPort, host, () => {
            server.off('error', rejectServer);
            resolveServer(server);
        });
    });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const server = await startPreviewServer();
    const addr = server.address();
    console.log(`預覽伺服器已啟動（${serveDir}）：http://${host}:${addr.port}/`);
    const close = () => {
        server.closeIdleConnections?.();
        server.closeAllConnections?.();
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 500).unref();
    };
    process.on('SIGINT', close);
    process.on('SIGTERM', close);
}
