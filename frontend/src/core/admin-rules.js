import { t } from '../i18n/index.js';
import { normalizeText } from './course-schema.mjs';

/** 管理後台的資料驗證與本地篩選規則（純函式，不依賴 DOM）。 */

export function parseOptionalInt(value, label) {
    const text = String(value ?? '').trim();
    if (!text) return 0;
    const num = Number(text);
    if (!Number.isInteger(num) || num < 0 || num > 10_000) {
        throw new Error(t('admin.errIntRange', { label }));
    }
    return num;
}

export function parseIndexList(value, optional, label) {
    const text = String(value ?? '').normalize('NFKC').trim();
    if (!text && optional) return null;
    const parts = text.split(/[,、]/u).map(part => part.trim()).filter(Boolean);
    if (!parts.length || !parts.every(part => /^\d+$/u.test(part))) {
        throw new Error(t('admin.errCommaInts', { label }));
    }
    const numbers = parts.map(Number);
    if (new Set(numbers).size !== numbers.length) throw new Error(t('admin.errDupInts', { label }));
    return numbers;
}

/** 表單中的上課時段文字欄位轉為 API 格式。 */
export function toMeetingPayload(slot) {
    const periods = parseIndexList(slot.periods, false, t('search.period'));
    const weeks = parseIndexList(slot.weeks, true, t('admin.weeks'));
    let weeksText = '未公告週次';
    if (weeks) weeksText = weeks.length === 18 ? '全18週' : `第${weeks.join(',')}週`;
    return {
        weekday: Number(slot.day),
        periods,
        periods_text: periods.join(','),
        weeks,
        weeks_text: weeksText,
        classroom: String(slot.room ?? '').trim(),
    };
}

export function buildCourseSearchKey(course) {
    return [
        course.course_name,
        course.english_name,
        course.full_code,
        course.course_code,
        course.main_teacher,
        course.teachers,
        course.class_group,
    ].map(normalizeText).filter(Boolean).join(' ');
}

export function filterAdminCourses(items, { q, semester, state }) {
    const keyword = normalizeText(q);
    return items.filter(course => {
        if (semester && course.semester !== semester) return false;
        if (state === 'archived' && !course.is_archived) return false;
        if (state === 'listed' && course.is_archived) return false;
        return !keyword || (course._search ?? buildCourseSearchKey(course)).includes(keyword);
    });
}

export function filterUsers(items, { q = '', role = '', departmentId = '', admissionYear = null, isActive = '' }) {
    const keyword = normalizeText(q);
    return items.filter(user => {
        if (role && user.role !== role) return false;
        if (departmentId && user.department_id !== departmentId) return false;
        if (admissionYear !== null && Number(user.admission_year) !== admissionYear) return false;
        if (isActive === 'true' && !user.is_active) return false;
        if (isActive === 'false' && user.is_active) return false;
        if (!keyword) return true;
        return [user.account_id, user.full_name, user.email].map(normalizeText).join(' ').includes(keyword);
    });
}
