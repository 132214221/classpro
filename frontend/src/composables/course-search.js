import { computed, reactive, ref, shallowRef, watch } from 'vue';
import { CHECK_GROUPS, TEXT_KEYS, filterCourses } from '../core/course-filter.js';
import { dayLabel, periodLabel, termLabel } from '../core/format.js';
import { createCatalogXls } from '../core/xls-export.mjs';
import { courseTypeLabel, isEn, t } from '../i18n/index.js';
import {
    fetchCatalogOptions,
    fetchSemesterBundle,
    fetchSemesterFullDetailsMap,
    getCachedCatalogOptions,
    getCachedSemesterBundle,
    prefetchAllSemesters,
} from '../services/catalog-service.mjs';
import { catalog } from '../stores/catalog.js';
import { hasConflictWithPlan } from '../stores/planner.js';
import { isStudent } from '../stores/session.js';
import { downloadFile } from '../utils/download.js';
import { loadSpreadsheet } from '../utils/spreadsheet.js';
import { notify } from './notice.js';

export const SEARCH_KEY = Symbol('course-search');
export const PAGE_SIZE = 20;

const COLLATOR = new Intl.Collator('zh-TW', { numeric: true });
const ADVANCED_KEYS = ['types', 'grades', 'days', 'periods', 'classGroup', 'room', 'code', 'teacher'];

const emptyForm = () => ({
    semester: '',
    department: '',
    types: [],
    grades: [],
    days: [],
    periods: [],
    q: '',
    teacher: '',
    classGroup: '',
    room: '',
    code: '',
    sort: 'default',
    noConflict: false,
});

const copyForm = form => ({
    ...form,
    types: [...form.types],
    grades: [...form.grades],
    days: [...form.days],
    periods: [...form.periods],
});
const sorted = values => [...values].sort(COLLATOR.compare);

/** 表單狀態轉為查詢條件。 */
function toQuery(form) {
    return {
        semesters: form.semester ? [form.semester] : [],
        departments: form.department ? [form.department] : [],
        types: sorted(form.types),
        grades: sorted(form.grades),
        days: sorted(form.days),
        periods: sorted(form.periods),
        ...Object.fromEntries(TEXT_KEYS.map(key => [key, form[key].trim()])),
        sort: form.sort,
        noConflict: form.noConflict,
    };
}

/** 課程查詢頁的狀態與操作。 */
export function useCourseSearch() {
    const form = reactive(emptyForm());
    const applied = shallowRef(null);
    const results = shallowRef([]);
    const page = ref(1);
    const advancedOpen = ref(false);
    const noSemesters = ref(false);
    let advancedSnapshot = null;
    let prefetchStarted = false;
    let latestRequest = 0;

    const options = computed(() => catalog.options);
    const dirty = computed(() => Boolean(applied.value)
        && JSON.stringify(toQuery(form)) !== JSON.stringify(applied.value));

    function labelFor(key, value) {
        if (key === 'semesters') return termLabel(value);
        if (key === 'departments') {
            return options.value?.departments?.find(d => d.department_code === value)?.department_name || value;
        }
        if (key === 'types') {
            const name = options.value?.types?.find(type => type.code === value)?.name;
            return courseTypeLabel({ course_type_code: value, course_type: name || value });
        }
        if (key === 'days') return dayLabel(value) || value;
        if (key === 'periods') return periodLabel(value);
        if (key === 'grades') return isEn() ? `Y${value}` : `${value}年級`;
        return value;
    }

    const chips = computed(() => {
        const query = applied.value;
        if (!query) return [];
        const groupNames = {
            departments: 'search.department',
            grades: 'search.grade',
            days: 'search.day',
            periods: 'search.period',
        };
        const textNames = {
            q: 'search.courseName',
            teacher: 'search.teacher',
            classGroup: 'search.classGroup',
            room: 'search.room',
            code: 'search.code',
        };
        const list = CHECK_GROUPS.flatMap(key => query[key].map(value => {
            const label = labelFor(key, value);
            return {
                key,
                value,
                text: groupNames[key] ? `${t(groupNames[key])}：${label}` : label,
                removable: key !== 'semesters',
            };
        }));
        for (const key of TEXT_KEYS) {
            if (query[key]) list.push({ key, value: '', text: `${t(textNames[key])}：${query[key]}`, removable: true });
        }
        if (query.noConflict) list.push({ key: 'noConflict', value: '', text: t('search.noConflictOnly'), removable: true });
        return list;
    });

    function scheduleRecentSemestersPrefetch() {
        if (prefetchStarted || !options.value?.semesters?.length) return;
        prefetchStarted = true;
        void prefetchAllSemesters(options.value.semesters, options.value.catalogRevision).catch(() => undefined);
    }

    async function execute(nextPage = 1, { closeAdvanced = true } = {}) {
        if (!isStudent.value) form.noConflict = false;
        const query = toQuery(form);
        applied.value = query;
        if (closeAdvanced) advancedOpen.value = false;
        const semester = query.semesters[0] ?? '';
        const revision = options.value?.catalogRevision;
        const request = ++latestRequest;
        const courses = getCachedSemesterBundle(semester, revision) ?? await fetchSemesterBundle(semester, revision);
        if (request !== latestRequest) return; // 較舊的查詢結果不覆蓋較新的
        results.value = filterCourses(courses, query, course => isStudent.value && hasConflictWithPlan(course));
        page.value = nextPage;
        scheduleRecentSemestersPrefetch();
    }

    const canSearchLocally = () => Boolean(applied.value && form.semester
        && getCachedSemesterBundle(form.semester, options.value?.catalogRevision));

    function searchAsYouType() {
        if (canSearchLocally()) void execute(1, { closeAdvanced: false });
    }

    const rerun = () => execute(1, { closeAdvanced: !advancedOpen.value });

    function setAdvanced(open) {
        if (open) advancedSnapshot = copyForm(form);
        else if (advancedSnapshot) Object.assign(form, advancedSnapshot);
        advancedOpen.value = open;
    }

    function clearAdvanced() {
        const blank = emptyForm();
        for (const key of ADVANCED_KEYS) form[key] = blank[key];
        return execute(1);
    }

    function resetAll() {
        Object.assign(form, emptyForm(), { semester: options.value?.semesters?.[0] ?? '' });
        return execute(1);
    }

    function removeFilter({ key, value }) {
        if (key === 'noConflict') form.noConflict = false;
        else if (key === 'departments') form.department = '';
        else if (Array.isArray(form[key])) form[key] = form[key].filter(item => item !== value);
        else form[key] = '';
        return execute(1, { closeAdvanced: false });
    }

    async function init() {
        const stale = getCachedCatalogOptions({ allowStale: true });
        if (stale?.semesters?.length && getCachedSemesterBundle(stale.semesters[0], stale.catalogRevision)) {
            if (options.value?.catalogRevision !== stale.catalogRevision) catalog.options = stale;
            if (!applied.value) await execute(1, { closeAdvanced: false });
            void fetchCatalogOptions(undefined, { includeLatestBundle: true }).then(fresh => {
                if (!fresh?.semesters?.length) return;
                if (fresh.catalogRevision !== options.value?.catalogRevision) {
                    catalog.options = fresh;
                    void execute(1, { closeAdvanced: false });
                }
                void prefetchAllSemesters(fresh.semesters, fresh.catalogRevision).catch(() => undefined);
            }).catch(() => undefined);
            return;
        }
        const fresh = await fetchCatalogOptions(undefined, { includeLatestBundle: true });
        if (options.value?.catalogRevision !== fresh.catalogRevision) catalog.options = fresh;
        else if (applied.value) return;
        noSemesters.value = !fresh.semesters?.length;
        if (!noSemesters.value) {
            form.semester ||= fresh.semesters[0];
            await execute(1);
        }
    }

    async function exportResults() {
        const semester = applied.value.semesters[0] ?? '';
        const [spreadsheet, details] = await Promise.all([
            loadSpreadsheet(),
            fetchSemesterFullDetailsMap(semester, options.value?.catalogRevision).catch(() => new Map()),
        ]);
        const courses = results.value.map(course => details.get(course.id) ?? course);
        const bytes = createCatalogXls({ courses, spreadsheet });
        downloadFile(bytes, `${semester || 'all'}-${isEn() ? 'courses' : '課程查詢'}.xls`);
        notify(t('search.exportedXls', { count: courses.length }));
    }

    // 選項載入後讓下拉選單停在有效的值
    watch(options, value => {
        if (value?.semesters?.length && !value.semesters.includes(form.semester)) form.semester = value.semesters[0];
    }, { immediate: true, flush: 'sync' });

    // 管理員修改課程目錄後清除舊結果
    watch(() => catalog.generation, () => {
        latestRequest += 1;
        applied.value = null;
        results.value = [];
        prefetchStarted = false;
    });

    return {
        form, applied, results, page, advancedOpen, noSemesters, options, dirty, chips,
        labelFor, execute, rerun, searchAsYouType, setAdvanced, clearAdvanced, resetAll,
        removeFilter, init, exportResults,
    };
}
