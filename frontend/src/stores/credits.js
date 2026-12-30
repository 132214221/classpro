import { computed, shallowReactive } from 'vue';
import { passedCourseKeys } from '../core/credits-simulation.js';
import { normalizeText } from '../core/course-schema.mjs';
import { fetchGraduationProgress } from '../services/student-service.mjs';

export const credits = shallowReactive({ progress: null, simulatePlan: false, loadedAt: 0 });

const passed = computed(() => passedCourseKeys(credits.progress?.records ?? []));

export function isCoursePassed(course) {
    const { codes, names } = passed.value;
    return codes.has(normalizeText(course.course_code)) || names.has(normalizeText(course.course_name));
}

export async function loadCredits() {
    const next = await fetchGraduationProgress();
    credits.loadedAt = Date.now();
    // 內容相同時保留原物件，避免圖表不必要地重繪
    if (JSON.stringify(next) !== JSON.stringify(credits.progress)) credits.progress = next;
}

export function clearCredits() {
    Object.assign(credits, { progress: null, simulatePlan: false, loadedAt: 0 });
}
