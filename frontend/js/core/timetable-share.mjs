import { PLAN_NAME_MAX_LENGTH, TERM_PATTERN } from './course-schema.mjs';
import { TIMETABLE_COLOR_MAP } from './schedule-logic.mjs';

export const SHARE_FORMAT = 'ntunhs-classpro-timetable';
export const SHARE_VERSION = 2;
const MAX_SHARE_ITEMS = 30;

export function serializeTimetableShare(detail) {
    if (!detail) throw new Error('沒有可分享的課表。');
    const payload = {
        format: SHARE_FORMAT,
        version: SHARE_VERSION,
        exportedAt: new Date().toISOString(),
        name: String(detail.name ?? '').trim(),
        semester: String(detail.semester ?? '').trim(),
        courses: (detail.courses ?? []).map(c => ({
            full_code: String(c.full_code ?? ''),
            course_code: String(c.course_code ?? ''),
            course_name: String(c.course_name ?? ''),
            color_key: TIMETABLE_COLOR_MAP.has(c.color_key) ? c.color_key : 'default',
            note: String(c.note ?? '').slice(0, 200),
        })),
    };
    return JSON.stringify(payload, null, 2);
}

export function parseTimetableShare(rawText) {
    let parsed;
    try {
        parsed = JSON.parse(String(rawText ?? ''));
    } catch {
        throw new Error('分享檔或 JSON 格式不正確。');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('課表資料格式不正確。');
    }
    if (parsed.format && parsed.format !== SHARE_FORMAT) {
        throw new Error('不支援的課表分享格式。');
    }

    const semester = String(parsed.semester ?? '').trim();
    if (!TERM_PATTERN.test(semester)) {
        throw new Error('課表學期代碼不正確。');
    }

    const rawName = String(parsed.name ?? '').normalize('NFKC').trim() || '匯入課表';
    const name = rawName.slice(0, PLAN_NAME_MAX_LENGTH);

    if (!Array.isArray(parsed.courses) || parsed.courses.length === 0) {
        throw new Error('分享資料中沒有課程項目。');
    }
    if (parsed.courses.length > MAX_SHARE_ITEMS) {
        throw new Error(`單次匯入最多 ${MAX_SHARE_ITEMS} 門課程。`);
    }

    const items = parsed.courses.map((item, idx) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
            throw new Error(`第 ${idx + 1} 筆課程格式不正確。`);
        }
        const full_code = String(item.full_code ?? '').trim().toUpperCase().slice(0, 24);
        const course_code = String(item.course_code ?? '').trim().toUpperCase().slice(0, 24);
        const course_name = String(item.course_name ?? '').trim().slice(0, 120);
        if (!full_code && !course_code) {
            throw new Error(`第 ${idx + 1} 筆課程缺少科目代碼。`);
        }
        const rawColor = String(item.color_key ?? 'default').trim();
        const color_key = TIMETABLE_COLOR_MAP.has(rawColor) ? rawColor : 'default';
        const note = String(item.note ?? '').normalize('NFKC').trim().slice(0, 200);
        return {
            ...(full_code ? { full_code } : {}),
            ...(course_code ? { course_code } : {}),
            ...(course_name ? { course_name } : {}),
            color_key,
            note,
        };
    });

    return { name, semester, items };
}
