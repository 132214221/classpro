import { createTimetableIcs } from '../core/ics-export.mjs';
import { exportTimetablePng } from '../core/timetable-image.mjs';
import { createCatalogXls } from '../core/xls-export.mjs';
import { isEn, t } from '../i18n/index.js';
import { fetchSemesterFullDetailsMap } from '../services/catalog-service.mjs';
import { downloadFile } from '../utils/download.js';
import { loadSpreadsheet } from '../utils/spreadsheet.js';
import { notify } from './notice.js';

const fileName = (plan, extension) => `${plan.semester}-${plan.name}.${extension}`;

export async function exportPlanImage(plan, week) {
    const blob = await exportTimetablePng(plan, { week });
    downloadFile(blob, fileName(plan, 'png'), 'image/png');
    notify(t('schedule.exportedImg'));
}

export async function exportPlanXls(plan) {
    const [spreadsheet, details] = await Promise.all([
        loadSpreadsheet(),
        fetchSemesterFullDetailsMap(plan.semester).catch(() => new Map()),
    ]);
    const courses = plan.courses.map(course => ({
        ...(details.get(course.id) ?? course),
        color_key: course.color_key,
        note: course.note,
    }));
    const planNotes = courses
        .filter(course => course.note || (course.color_key && course.color_key !== 'default'))
        .map(course => ({
            course_code: course.course_code,
            course_name: course.course_name,
            color_key: course.color_key || 'default',
            note: course.note || '',
        }));
    const bytes = createCatalogXls({ courses, spreadsheet, planNotes });
    downloadFile(bytes, `${plan.semester}-${isEn() ? 'planner' : '預排課表'}.xls`);
    notify(t('schedule.exportedXls'));
}

export function exportPlanIcs(plan) {
    const bytes = createTimetableIcs({ name: plan.name, semester: plan.semester, courses: plan.courses });
    downloadFile(bytes, fileName(plan, 'ics'), 'text/calendar;charset=utf-8');
    notify(t('schedule.exportedIcs'));
}

export function printPlan() {
    document.body.classList.add('printing-plan');
    window.addEventListener('afterprint', () => document.body.classList.remove('printing-plan'), { once: true });
    window.print();
}
