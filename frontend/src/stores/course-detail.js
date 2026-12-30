import { shallowReactive } from 'vue';
import {
    fetchCourseDetail,
    fetchSemesterDetailsMap,
    getCachedCourseDetail,
} from '../services/catalog-service.mjs';
import { catalog } from './catalog.js';

/** 課程詳情視窗的狀態。planContext 有值代表由課表開啟，可編輯色塊與筆記。 */
export const courseDetail = shallowReactive({ open: false, course: null, planContext: null, error: '' });

const requireValue = value => (value ? value : Promise.reject(new Error('empty')));

function loadSummary(course) {
    const bulk = course.semester
        ? fetchSemesterDetailsMap(course.semester, catalog.options?.catalogRevision ?? null).then(map => map.get(course.id))
        : Promise.resolve(null);
    const single = fetchCourseDetail(course.id, course.semester);
    void Promise.any([bulk.then(requireValue), single.then(requireValue)])
        .then(full => ({ ...course, ...full }))
        .catch(() => ({ ...course, chinese_summary: '', english_summary: '' }))
        .then(resolved => {
            if (courseDetail.open && courseDetail.course?.id === course.id) courseDetail.course = resolved;
        });
}

export function openCourseDetail(course, planContext = null) {
    const cached = course.chinese_summary === undefined ? getCachedCourseDetail(course.id, course.semester) : null;
    const enriched = cached ? { ...course, ...cached } : course;
    Object.assign(courseDetail, { open: true, course: enriched, planContext, error: '' });
    if (enriched.chinese_summary === undefined) loadSummary(enriched);
}

export function closeCourseDetail() {
    courseDetail.open = false;
}

export function clearCourseDetail() {
    Object.assign(courseDetail, { open: false, course: null, planContext: null, error: '' });
}
