// 本機開發的公開設定。正式部署時由 scripts/build-pages.mjs 覆寫；此檔不可放任何私密金鑰。
globalThis.CLASSPRO_CONFIG = Object.freeze({
    supabaseUrl: '',
    supabasePublishableKey: '',
    apiBaseUrl: '',
    environment: 'development',
});
