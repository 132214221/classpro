import { reactive } from 'vue';
import { t } from '../i18n/index.js';

export const confirmState = reactive({ open: false, title: '', message: '', confirmLabel: '' });

let resolvePending = null;

export function settleConfirm(result) {
    confirmState.open = false;
    resolvePending?.(result);
    resolvePending = null;
}

export function askConfirm(title, message, confirmLabel = t('common.confirm')) {
    resolvePending?.(false);
    Object.assign(confirmState, { open: true, title, message, confirmLabel });
    return new Promise(resolve => { resolvePending = resolve; });
}
