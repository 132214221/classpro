import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

/** 開發伺服器以 <style> 熱更新樣式，需移除嚴格 CSP；正式建置不受影響。 */
const relaxCspInDevServer = {
    name: 'classpro:dev-csp',
    apply: 'serve',
    transformIndexHtml: html => html.replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*>/u, ''),
};

export default defineConfig({
    root: fileURLToPath(new URL('./frontend', import.meta.url)),
    base: './',
    plugins: [vue(), relaxCspInDevServer],
    define: {
        __VUE_OPTIONS_API__: 'false',
        __VUE_PROD_DEVTOOLS__: 'false',
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
    },
    build: {
        outDir: fileURLToPath(new URL('./dist', import.meta.url)),
        emptyOutDir: true,
        assetsDir: 'bundle',
        assetsInlineLimit: 0,
        modulePreload: { polyfill: false },
    },
});
