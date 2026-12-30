import { normalizeText } from './course-schema.mjs';

/** 課程查詢的本地篩選與排序（純函式，不依賴 DOM）。 */

export const CHECK_GROUPS = Object.freeze(['semesters', 'departments', 'types', 'grades', 'days', 'periods']);
export const TEXT_KEYS = Object.freeze(['q', 'teacher', 'classGroup', 'room', 'code']);

const COLLATOR = new Intl.Collator('zh-TW', { numeric: true });

const SORTERS = Object.freeze({
    default: (a, b) => a.course_key.localeCompare(b.course_key),
    code_asc: (a, b) => a.course_code.localeCompare(b.course_code) || a.id.localeCompare(b.id),
    name_asc: (a, b) => COLLATOR.compare(a.course_name, b.course_name) || a.id.localeCompare(b.id),
    credits_desc: (a, b) => (b.credits - a.credits) || a.course_key.localeCompare(b.course_key),
    credits_asc: (a, b) => (a.credits - b.credits) || a.course_key.localeCompare(b.course_key),
});

function matchesText(course, query) {
    const index = course._search;
    if (query.classGroup) {
        const group = index ? index.group : normalizeText(course.class_group);
        if (!group.includes(query.classGroup)) return false;
    }
    if (query.teacher) {
        const teacher = index ? index.teacher : `${normalizeText(course.main_teacher)} ${normalizeText(course.teachers)}`;
        if (!teacher.includes(query.teacher)) return false;
    }
    if (query.q) {
        const zh = index ? index.name : normalizeText(course.course_name);
        const en = index ? index.en : normalizeText(course.english_name);
        if (!zh.includes(query.q) && !en.includes(query.q)) return false;
    }
    if (query.code) {
        const core = index ? index.code : normalizeText(course.course_code);
        const full = index ? index.fullCode : normalizeText(course.full_code);
        if (!core.includes(query.code) && !full.includes(query.code)) return false;
    }
    return true;
}

export function filterCourses(courses, filters, hasPlanConflict = () => false) {
    const department = filters.departments[0] ?? '';
    const types = new Set(filters.types.map(normalizeText));
    const grades = new Set(filters.grades.map(normalizeText));
    const days = new Set(filters.days.map(Number));
    const periods = new Set(filters.periods.map(Number));
    const query = Object.fromEntries(TEXT_KEYS.map(key => [key, normalizeText(filters[key])]));

    const matched = courses.filter(course => {
        if (course.is_archived) return false;
        if (filters.noConflict && (course.is_closed || hasPlanConflict(course))) return false;
        if (department && course.department_code !== department) return false;
        if (types.size && !types.has(normalizeText(course.course_type_code))) return false;
        if (grades.size && !grades.has(normalizeText(course.grade))) return false;
        if (!matchesText(course, query)) return false;
        if (!days.size && !periods.size && !query.room) return true;
        return (course.meetings ?? []).some(meeting => {
            if (days.size && !days.has(meeting.weekday)) return false;
            if (periods.size && !(meeting.periods ?? []).some(period => periods.has(period))) return false;
            return !query.room || normalizeText(meeting.classroom).includes(query.room);
        });
    });

    return matched.sort(SORTERS[filters.sort] ?? SORTERS.default);
}
