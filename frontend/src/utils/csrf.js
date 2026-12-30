import { t } from '../i18n/index.js';

const STORAGE_KEY = 'classpro:auth:nonce';

export function issueCsrfToken({ rotate = false } = {}) {
    let nonce = rotate ? '' : (sessionStorage.getItem(STORAGE_KEY) || '');
    if (!nonce) {
        nonce = crypto.randomUUID();
        sessionStorage.setItem(STORAGE_KEY, nonce);
    }
    return nonce;
}

export function assertCsrfToken(token) {
    const expected = sessionStorage.getItem(STORAGE_KEY);
    if (!expected || token !== expected) {
        throw new Error(t('common.csrfTimeout'));
    }
}
