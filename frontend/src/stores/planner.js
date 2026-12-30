import { computed, shallowReactive } from 'vue';
import { notify } from '../composables/notice.js';
import { termLabel } from '../core/format.js';
import { firstConflict } from '../core/schedule-logic.mjs';
import { t } from '../i18n/index.js';
import {
    addCourseToTimetable,
    createTimetable,
    deleteTimetable,
    fetchTimetableDetail,
    fetchTimetables,
    importTimetablePlan,
    removeCourseFromTimetable,
    renameTimetable,
    updateTimetableCourseMeta,
} from '../services/student-service.mjs';
import { semesters } from './catalog.js';

/** 預排課表狀態。物件一律整個替換（不可直接修改內容），以確保畫面更新。 */
export const planner = shallowReactive({
    plans: [],
    detail: null,
    selectedId: null,
    loaded: false,
    loadedAt: 0,
    dialog: { open: false, rename: false, course: null },
});

export const plannableSemesters = computed(() => semesters.value.slice(0, 1));
export const plannedCourses = computed(() => planner.detail?.courses ?? []);

export function isPlannableSemester(semester) {
    const active = plannableSemesters.value;
    return !active.length || active.includes(semester);
}

export const plansFor = semester => planner.plans.filter(plan => plan.semester === semester);

export function targetPlan(semester) {
    const candidates = plansFor(semester);
    return candidates.find(plan => plan.id === planner.selectedId) ?? candidates[0] ?? null;
}

export function isCourseInTargetPlan(semester, courseId) {
    return Boolean(targetPlan(semester)?.course_ids?.includes(courseId));
}

export function hasConflictWithPlan(course) {
    if (planner.detail?.semester !== course.semester) return false;
    if (isCourseInTargetPlan(course.semester, course.id)) return false;
    return plannedCourses.value.some(existing => Boolean(firstConflict(course, existing)));
}

export async function selectPlan(id, prefetched = null) {
    if (!id) {
        planner.selectedId = null;
        planner.detail = null;
        return;
    }
    planner.selectedId = id;
    planner.detail = prefetched?.id === id ? prefetched : await fetchTimetableDetail(id);
}

export async function reloadPlans() {
    const result = await fetchTimetables({ includeFirstDetail: true });
    planner.plans = result.plans ?? [];
    planner.loaded = true;
    planner.loadedAt = Date.now();
    const keepCurrent = planner.plans.some(plan => plan.id === planner.selectedId);
    const nextId = keepCurrent ? planner.selectedId : (planner.plans[0]?.id ?? null);
    await selectPlan(nextId, result.firstDetail);
}

export function openPlanDialog({ course = null, rename = false } = {}) {
    planner.dialog = { open: true, rename, course };
}

export function closePlanDialog() {
    planner.dialog = { ...planner.dialog, open: false };
}

export async function savePlanName({ name, semester }) {
    const { rename, course } = planner.dialog;
    if (rename) {
        await renameTimetable(planner.detail.id, name, planner.detail.version);
    } else {
        const created = await createTimetable({ name, semester, courseId: course?.id });
        planner.selectedId = created.id;
    }
    closePlanDialog();
    await reloadPlans();
    notify(t(course ? 'schedule.createdAdded' : 'schedule.created'));
}

export async function addCourseToPlan(course) {
    if (!isPlannableSemester(course.semester)) {
        const term = termLabel(plannableSemesters.value[0] || course.semester);
        throw new Error(t('schedule.latestOnlyErr', { term }));
    }
    if (!planner.loaded) await reloadPlans();
    const plan = targetPlan(course.semester);
    if (!plan) {
        openPlanDialog({ course });
        return;
    }
    await addCourseToTimetable(plan.id, course.id);
    await reloadPlans();
    notify(t('schedule.addedToast', { name: plan.name }));
}

export async function removeCourseFromPlan(courseId) {
    const previous = planner.detail;
    planner.detail = {
        ...previous,
        courses: previous.courses.filter(course => course.id !== courseId),
        unavailable_course_ids: (previous.unavailable_course_ids ?? []).filter(id => id !== courseId),
    };
    try {
        await removeCourseFromTimetable(previous.id, courseId);
        await reloadPlans();
        notify(t('schedule.removed'));
    } catch (error) {
        planner.detail = previous;
        throw error;
    }
}

export async function saveCourseMeta(courseId, { color_key, note }) {
    const previous = planner.detail;
    if (!previous) return;
    planner.detail = {
        ...previous,
        courses: previous.courses.map(course => (course.id === courseId ? { ...course, color_key, note } : course)),
    };
    try {
        await updateTimetableCourseMeta(previous.id, courseId, { color_key, note });
        notify(t('schedule.savedCustom'));
    } catch (error) {
        planner.detail = previous;
        throw error;
    }
}

export async function deleteCurrentPlan() {
    await deleteTimetable(planner.detail.id);
    planner.selectedId = null;
    await reloadPlans();
    notify(t('schedule.deleted'));
}

export async function importPlan(payload) {
    const result = await importTimetablePlan(payload);
    planner.selectedId = result?.timetable?.id ?? planner.selectedId;
    await reloadPlans();
    return result;
}

export function clearPlanner() {
    Object.assign(planner, {
        plans: [],
        detail: null,
        selectedId: null,
        loaded: false,
        loadedAt: 0,
        dialog: { open: false, rename: false, course: null },
    });
}
