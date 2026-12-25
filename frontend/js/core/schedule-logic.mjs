import { DAYS_PER_WEEK, PERIODS_PER_DAY, PLAN_NAME_MAX_LENGTH } from './course-schema.mjs';

export const MIN_SEMESTER_CREDITS = 9;
export const MAX_SEMESTER_CREDITS = 25;

export const TIMETABLE_COLOR_OPTIONS = Object.freeze([
    { key: 'default', bg: '#edf4fb', border: '#bdd6e1', text: '#144f96', dot: '#0078ae' },
    { key: 'sky', bg: '#e0f2fe', border: '#7dd3fc', text: '#075985', dot: '#0284c7' },
    { key: 'indigo', bg: '#e0e7ff', border: '#a5b4fc', text: '#3730a3', dot: '#4f46e5' },
    { key: 'teal', bg: '#ccfbf1', border: '#5eead4', text: '#115e59', dot: '#0d9488' },
    { key: 'emerald', bg: '#dcfce7', border: '#86efac', text: '#166534', dot: '#16a34a' },
    { key: 'amber', bg: '#fef3c7', border: '#fcd34d', text: '#92400e', dot: '#d97706' },
    { key: 'rose', bg: '#ffe4e6', border: '#fda4af', text: '#9f1239', dot: '#e11d48' },
    { key: 'plum', bg: '#f3e8ff', border: '#d8b4fe', text: '#6b21a8', dot: '#9333ea' },
    { key: 'slate', bg: '#f1f5f9', border: '#94a3b8', text: '#334155', dot: '#475569' },
]);

export const TIMETABLE_COLOR_MAP = new Map(TIMETABLE_COLOR_OPTIONS.map(c => [c.key, c]));

export function resolveCourseBlockStyle(course, overlapping = false) {
    if (overlapping) {
        return { bg: '#fff0ec', border: '#d99788', text: '#b42318', dot: '#b42318' };
    }
    const key = course?.color_key && course.color_key !== 'default' ? course.color_key : '';
    if (key && TIMETABLE_COLOR_MAP.has(key)) {
        return TIMETABLE_COLOR_MAP.get(key);
    }
    const code = String(course?.course_type_code ?? '');
    if (code === '1' || code === '5') {
        return { bg: '#f4f0f9', border: '#c7b3e2', text: '#603891', dot: '#603891' };
    }
    if (code === '7') {
        return { bg: '#fff7e9', border: '#dfc386', text: '#8a4700', dot: '#8a4700' };
    }
    return { bg: '#edf4fb', border: '#bdd6e1', text: '#144f96', dot: '#144f96' };
}

const indexes = count => Array.from({ length: count }, (_, idx) => idx + 1);

function overlaps(left, right) {
    const rightSet = new Set(right);
    return left.filter(value => rightSet.has(value));
}

export function validatePlanName(value) {
    const name = String(value ?? '').normalize('NFKC').trim();
    if (!name) throw new Error('請輸入預排課表名稱。');
    if (name.length > PLAN_NAME_MAX_LENGTH) {
        throw new Error(`預排課表名稱不可超過 ${PLAN_NAME_MAX_LENGTH} 字。`);
    }
    return name;
}

export function meetingConflict(left, right) {
    const leftDay = left.weekday ?? left.day;
    const rightDay = right.weekday ?? right.day;
    if (leftDay !== rightDay) return null;
    const periods = overlaps(left.periods ?? [], right.periods ?? []);
    if (!periods.length) return null;
    const weeks = left.weeks && right.weeks ? overlaps(left.weeks, right.weeks) : null;
    if (weeks?.length === 0) return null;
    return { weekday: leftDay, periods, weeks };
}

export function firstConflict(left, right) {
    for (const meeting of left.meetings ?? []) {
        for (const other of right.meetings ?? []) {
            const match = meetingConflict(meeting, other);
            if (match) return { ...match, first: left, second: right };
        }
    }
    return null;
}

function availableForWeek(meeting, week) {
    return week === 'all' || !meeting.weeks || meeting.weeks.includes(Number(week));
}

export function weekTimetable(courses, week) {
    const grid = indexes(PERIODS_PER_DAY).map(period => ({
        period,
        days: indexes(DAYS_PER_WEEK).map(() => []),
    }));
    for (const course of courses) {
        for (const meeting of (course.meetings ?? []).filter(item => availableForWeek(item, week))) {
            const dayIdx = (meeting.weekday ?? meeting.day) - 1;
            for (const period of meeting.periods ?? []) {
                if (grid[period - 1]?.days[dayIdx]) {
                    grid[period - 1].days[dayIdx].push({ course, meeting });
                }
            }
        }
    }
    return grid;
}

export function summarizePlanCourses(courses) {
    const conflicts = [];
    for (let i = 0; i < courses.length; i++) {
        for (let j = i + 1; j < courses.length; j++) {
            const conflict = firstConflict(courses[i], courses[j]);
            if (conflict) conflicts.push(conflict);
        }
    }
    const credits = Math.round(courses.reduce((sum, c) => sum + Number(c.credits ?? 0), 0) * 100) / 100;
    return { courses, credits, conflicts };
}

export function evaluateSemesterCreditLimit(plannedCourses = []) {
    const active = (plannedCourses ?? []).filter(c => !c?.is_closed && !c?.is_archived);
    const credits = Math.round(active.reduce((sum, c) => sum + Number(c.credits ?? 0), 0) * 100) / 100;
    let status = 'ok';
    if (active.length > 0 && credits < MIN_SEMESTER_CREDITS) status = 'under';
    else if (credits > MAX_SEMESTER_CREDITS) status = 'over';
    return {
        credits,
        courseCount: active.length,
        status,
        min: MIN_SEMESTER_CREDITS,
        max: MAX_SEMESTER_CREDITS,
    };
}
