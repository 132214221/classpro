import { t } from '../i18n/index.js';

const SCRIPT_PATH = './assets/vendor/spreadsheet-file-reader.min.js';
let pending = null;

/** 試算表函式庫體積大，僅在匯入或匯出時才載入。 */
export function loadSpreadsheet() {
    if (globalThis.XLSX) return Promise.resolve(globalThis.XLSX);
    pending ??= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        const fail = key => {
            pending = null;
            reject(new Error(t(key)));
        };
        script.src = SCRIPT_PATH;
        script.async = true;
        script.addEventListener('load', () => (globalThis.XLSX ? resolve(globalThis.XLSX) : fail('common.spreadsheetMissing')));
        script.addEventListener('error', () => fail('common.spreadsheetError'));
        document.head.append(script);
    });
    return pending;
}
