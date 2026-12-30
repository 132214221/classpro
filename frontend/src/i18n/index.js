import { ref } from 'vue';
import en from './en.js';
import zhHant from './zh-Hant.js';

const STORAGE_KEY = 'classpro:lang';
const DEFAULT_LANG = 'zh-Hant';
const DICTIONARIES = Object.freeze({ 'zh-Hant': zhHant, en });

function readStoredLang() {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (Object.hasOwn(DICTIONARIES, stored)) return stored;
    } catch {
        // 無法使用儲存空間時採用預設語言
    }
    return DEFAULT_LANG;
}

/** 目前語言為響應式狀態：樣板中呼叫 t() 會在切換語言時自動重繪。 */
const currentLang = ref(readStoredLang());

export function getLang() {
    return currentLang.value;
}

export function isEn() {
    return currentLang.value === 'en';
}

export function t(key, params = null) {
    let text = DICTIONARIES[currentLang.value][key] ?? DICTIONARIES[DEFAULT_LANG][key] ?? key;
    for (const [name, value] of Object.entries(params ?? {})) {
        text = text.replaceAll(`{${name}}`, String(value ?? ''));
    }
    return text;
}

export function courseTitleForLang(course) {
    if (!course) return '';
    if (isEn() && course.english_name) return course.english_name;
    return course.course_name || '';
}

export function courseTypeLabel(course) {
    if (!course) return '';
    if (!isEn()) return course.course_type || '';
    const labels = { 1: 'Gen. Req', 3: 'Major Req', 5: 'Gen. Elec', 7: 'Major Elec' };
    return labels[String(course.course_type_code ?? '')] ?? course.course_type ?? '';
}

export function applyDocumentLang() {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = currentLang.value;
    document.title = t('app.title');
}

export function setLang(nextLang) {
    const target = Object.hasOwn(DICTIONARIES, nextLang) ? nextLang : DEFAULT_LANG;
    if (target === currentLang.value) return target;
    currentLang.value = target;
    try {
        localStorage.setItem(STORAGE_KEY, target);
    } catch {
        // 忽略儲存限制
    }
    applyDocumentLang();
    return target;
}

export function toggleLang() {
    return setLang(isEn() ? DEFAULT_LANG : 'en');
}
