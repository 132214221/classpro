import { openCourseDetail } from '../stores/course-detail.js';

/** 由課表開啟課程詳情：可同時編輯色塊與筆記。 */
export function openPlanCourseDetail(course) {
    openCourseDetail(course, {
        colorKey: course.color_key || 'default',
        note: course.note || '',
    });
}
