import { reactive } from 'vue';
import { t } from '../i18n/index.js';

const TOAST_MS = 2800;

/** 全站訊息與例外處理：一般訊息以浮動提示呈現，錯誤固定顯示於頁面上方。 */
export const noticeState = reactive({ toast: '', error: '', errorCount: 0 });

let toastTimer;
let unauthorizedHandler = null;

export function clearError() {
    noticeState.error = '';
}

export function notify(message, isError = false) {
    clearTimeout(toastTimer);
    noticeState.toast = '';
    noticeState.error = '';
    if (isError) {
        noticeState.error = message;
        noticeState.errorCount += 1;
        return;
    }
    noticeState.toast = message;
    toastTimer = setTimeout(() => { noticeState.toast = ''; }, TOAST_MS);
}

export function onUnauthorized(handler) {
    unauthorizedHandler = handler;
}

/** 執行使用者操作：登入逾時交由登入流程處理，其他例外顯示錯誤訊息。 */
export async function run(task) {
    try {
        await task();
    } catch (error) {
        if (error?.status === 401 && unauthorizedHandler) {
            await unauthorizedHandler(error);
            return;
        }
        notify(error?.message || t('common.errorFallback'), true);
    }
}
