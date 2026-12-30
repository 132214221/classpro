import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { loadLocalEnv } from './lib/env.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const distDir = join(root, 'dist');
const LOCAL_HOSTS = ['127.0.0.1', 'localhost'];
/** frontend/index.html 為本機開發保留的連線來源；正式建置時移除。 */
const LOCAL_CSP_SOURCES = ' http://127.0.0.1:* http://localhost:*';

const isLocalUrl = url => Boolean(url) && LOCAL_HOSTS.includes(new URL(url).hostname);

function validatePublicUrl(url) {
    if (!url) return '';
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && !LOCAL_HOSTS.includes(parsed.hostname)) {
        throw new Error(`SUPABASE_URL 必須為 HTTPS 網址（本機測試除外）：${url}`);
    }
    return parsed.origin;
}

async function readPublicConfig() {
    const localEnv = await loadLocalEnv(root);
    const read = name => (process.env[name] ?? localEnv[name] ?? '').trim();

    const supabaseUrl = validatePublicUrl(read('SUPABASE_URL'));
    const supabasePublishableKey = read('SUPABASE_PUBLISHABLE_KEY') || read('SUPABASE_ANON_KEY');
    const apiBaseUrl = read('API_BASE_URL') || (supabaseUrl ? `${supabaseUrl}/functions/v1` : '');

    return {
        supabaseUrl,
        supabasePublishableKey,
        apiBaseUrl,
        environment: read('DEPLOY_ENV') || 'production',
    };
}

function renderConfigSource(config) {
    if (/service_role|sb_secret_/iu.test(config.supabasePublishableKey)) {
        throw new Error('安全阻斷：不可將 Service Role / Secret Key 注入前端公開設定！');
    }
    return [
        '// 由 scripts/build-pages.mjs 自動產生之公開前端設定（不含任何私密金鑰）',
        `globalThis.CLASSPRO_CONFIG = Object.freeze(${JSON.stringify(config, null, 4)});`,
        '',
    ].join('\n');
}

/**
 * 以 Vite 建置靜態網站並寫入部署環境的公開設定。
 * @param {{ outDir?: string, config?: object }} [options] 測試時可指定輸出目錄與設定
 */
export async function buildPagesArtifact({ outDir = distDir, config = null } = {}) {
    const publicConfig = config ?? await readPublicConfig();
    const configSource = renderConfigSource(publicConfig);

    await build({
        configFile: join(root, 'vite.config.mjs'),
        logLevel: 'warn',
        build: { outDir, emptyOutDir: true },
    });

    await writeFile(join(outDir, 'js', 'config.js'), configSource, 'utf8');
    if (![publicConfig.supabaseUrl, publicConfig.apiBaseUrl].some(isLocalUrl)) {
        const indexPath = join(outDir, 'index.html');
        const html = await readFile(indexPath, 'utf8');
        await writeFile(indexPath, html.replace(LOCAL_CSP_SOURCES, ''), 'utf8');
    }
    await writeFile(join(outDir, '.nojekyll'), '', 'utf8');
    return outDir;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const out = await buildPagesArtifact();
    console.log(`靜態網站建置完成：${out}`);
}
