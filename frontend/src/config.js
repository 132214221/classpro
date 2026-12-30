/** 前端公開設定：由 public/js/config.js（部署時產生）提供，不含任何私密金鑰。 */
export const APP_CONFIG = Object.freeze({
    supabaseUrl: '',
    supabasePublishableKey: '',
    apiBaseUrl: '',
    environment: 'development',
    ...globalThis.CLASSPRO_CONFIG,
});
