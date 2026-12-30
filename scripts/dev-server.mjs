import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { lstat, readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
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

export function startPreviewServer(directory = serveDir, listenPort = port) {
    const base = resolve(directory);
    const server = createServer(async (req, res) => {
        if (!['GET', 'HEAD'].includes(req.method || '')) {
            res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
            res.end();
            return;
        }
        const rawPath = decodeURIComponent((req.url || '/').split('?')[0]);
        const rel = rawPath === '/' ? 'index.html' : rawPath.replace(/^\/+/u, '');
        const full = resolve(base, rel);
        const prefix = base.endsWith(sep) ? base : base + sep;
        if (!full.startsWith(prefix) && full !== base) {
            res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
            res.end('Forbidden');
            return;
        }
        try {
            const info = await lstat(full);
            if (info.isSymbolicLink() || info.isDirectory()) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
                res.end('Not found');
                return;
            }
            const data = await readFile(full);
            res.writeHead(200, safeHeaders(extname(full).toLowerCase()));
            res.end(req.method === 'HEAD' ? undefined : data);
        } catch (error) {
            const isMissing = error?.code === 'ENOENT' || error?.code === 'ENOTDIR';
            res.writeHead(isMissing ? 404 : 500, {
                'Content-Type': 'text/plain; charset=utf-8',
                'X-Content-Type-Options': 'nosniff',
                'Cache-Control': 'no-store',
            });
            res.end(isMissing ? 'Not found' : 'Internal server error');
        }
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
