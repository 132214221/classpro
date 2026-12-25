import { normalizeText } from '../core/course-schema.mjs';
import { askConfirm, downloadFile, el, formatNumber, node, openDialog, optionEl, termLabel } from '../core/dom.mjs';
import { applyStaticI18n, courseTitleForLang, isEn, t } from '../core/i18n.mjs';
import {
    adminArchiveCourse,
    adminCommitImport,
    adminCreateCourse,
    adminExportCatalog,
    adminGetCourseById,
    adminListCourses,
    adminListCoursesCompact,
    adminPreviewImport,
    adminUpdateCourse,
    createImportTemplateXls,
    parseAdminSpreadsheetFile,
} from '../services/admin-service.mjs';
import { getAdminCompactCache, setAdminCompactCache } from '../services/catalog-service.mjs';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 250;
const QUERY_CACHE_TTL_MS = 60_000;

function parseOptionalInt(value, label) {
    const text = String(value ?? '').trim();
    if (!text) return 0;
    const num = Number(text);
    if (!Number.isInteger(num) || num < 0 || num > 10_000) {
        throw new Error(t('admin.errIntRange', { label }));
    }
    return num;
}

function parseIndexList(value, optional, label) {
    const text = String(value ?? '').normalize('NFKC').trim();
    if (!text && optional) return null;
    const parts = text.split(/[,、]/u).map(p => p.trim()).filter(Boolean);
    if (!parts.length || !parts.every(p => /^\d+$/u.test(p))) {
        throw new Error(t('admin.errCommaInts', { label }));
    }
    const nums = parts.map(Number);
    if (new Set(nums).size !== nums.length) throw new Error(t('admin.errDupInts', { label }));
    return nums;
}

function buildAdminSearchKey(c) {
    return [
        c.course_name,
        c.english_name,
        c.full_code,
        c.course_code,
        c.main_teacher,
        c.teachers,
        c.class_group,
    ].map(normalizeText).filter(Boolean).join(' ');
}

function attachSearchIndex(items) {
    return (items ?? []).map(item => (item._search ? item : { ...item, _search: buildAdminSearchKey(item) }));
}

function filterAdminCourses(items, { q, semester, state }) {
    const qNorm = normalizeText(q);
    return items.filter(c => {
        if (semester && c.semester !== semester) return false;
        if (state === 'archived' && !c.is_archived) return false;
        if (state === 'listed' && c.is_archived) return false;
        if (qNorm && !(c._search ?? buildAdminSearchKey(c)).includes(qNorm)) return false;
        return true;
    });
}

function statusLabelFor(course) {
    if (course.is_archived) return t('admin.stateArchived');
    if (course.is_closed) return t('admin.stateClosed');
    return t('admin.stateListed');
}

function bindMeetingSlots() {
    const container = el('catalog-editor-slots');
    const template = el('catalog-slot-template');

    function addSlot(m = null) {
        const frag = template.content.firstElementChild.cloneNode(true);
        applyStaticI18n(frag);
        if (m) {
            frag.querySelector('[name="day"]').value = String(m.weekday ?? '');
            frag.querySelector('[name="periods"]').value = (m.periods ?? []).join(',');
            frag.querySelector('[name="weeks"]').value = m.weeks ? m.weeks.join(',') : '';
            frag.querySelector('[name="room"]').value = m.classroom ?? '';
        }
        container.append(frag);
        return frag;
    }

    el('catalog-add-slot').addEventListener('click', () => {
        addSlot().querySelector('[name="day"]').focus();
    });
    container.addEventListener('click', event => {
        const btn = event.target.closest('[data-remove-slot]');
        if (!btn) return;
        btn.closest('fieldset').remove();
        el('catalog-add-slot').focus();
    });

    return {
        load: meetings => {
            container.replaceChildren();
            (meetings ?? []).forEach(addSlot);
        },
        read: () => [...container.children].map(fs => {
            const weekday = Number(fs.querySelector('[name="day"]').value);
            const periods = parseIndexList(fs.querySelector('[name="periods"]').value, false, t('search.period'));
            const weeks = parseIndexList(fs.querySelector('[name="weeks"]').value, true, t('admin.weeks'));
            const classroom = fs.querySelector('[name="room"]').value.trim();
            return {
                weekday,
                periods,
                periods_text: periods.join(','),
                weeks,
                weeks_text: weeks ? (weeks.length === 18 ? '全18週' : `第${weeks.join(',')}週`) : '未公告週次',
                classroom,
            };
        }),
    };
}

function fillCourseEditorFields(form, course, defaultSemester) {
    const deptCode = course?.departments?.department_code ?? '';
    form.elements.semester.value = course?.semester ?? defaultSemester;
    form.elements.semester.readOnly = Boolean(course);
    form.elements.fullCode.value = course?.full_code ?? '';
    form.elements.fullCode.readOnly = Boolean(course);
    form.elements.code.value = course?.course_code ?? '';
    form.elements.departmentCode.value = deptCode;
    form.elements.name.value = course?.course_name ?? '';
    form.elements.englishName.value = course?.english_name ?? '';
    form.elements.classGroup.value = course?.class_group ?? '';
    form.elements.grade.value = course?.grade ?? '';
    form.elements.section.value = course?.section ?? '';
    form.elements.typeCode.value = course?.course_type_code ?? '';
    form.elements.type.value = course?.course_type ?? '';
    form.elements.credits.value = course?.credits ?? 2;
    form.elements.hours.value = course?.hours ?? 2;
    form.elements.sourceSerial.value = course?.source_serial ?? '';
    form.elements.mainTeacher.value = course?.main_teacher ?? '';
    form.elements.teachers.value = course?.teachers ?? '';
    form.elements.enrollmentTotal.value = course?.enrollment_total ?? 0;
    form.elements.enrollmentMale.value = course?.enrollment_male ?? 0;
    form.elements.enrollmentFemale.value = course?.enrollment_female ?? 0;
    form.elements.remarks.value = course?.remarks ?? '';
    form.elements.chineseSummary.value = course?.chinese_summary ?? '';
    form.elements.englishSummary.value = course?.english_summary ?? '';
    form.elements.oldMainTeacherCode.value = course?.old_main_teacher_code ?? '';
    form.elements.oldTeacherCodes.value = course?.old_teacher_codes ?? '';
    form.elements.oldSubjectCode.value = course?.old_subject_code ?? '';
    form.elements.oldScheduleCode.value = course?.old_schedule_code ?? '';
    form.elements.oldScheduleName.value = course?.old_schedule_name ?? '';
    const oldDetails = form.querySelector('.detail-old-codes');
    if (oldDetails) oldDetails.open = false;
    form.elements.closed.checked = Boolean(course?.is_closed);
}

export function bindAdminCoursesView({
    getDepartments,
    getSemesters,
    getCatalogRevision = () => null,
    onCatalogChanged,
    run,
    notice,
    getSpreadsheet,
}) {
    let page = 1;
    let total = 0;
    let currentCourses = [];
    let compactCatalog = null;
    let compactSupported = true;
    let editingCourse = null;
    let previewBatchId = null;
    let lastPreview = null;
    let searchTimer = null;
    let activeController = null;
    let compactInFlight = null;
    const queryCache = new Map();
    const fullCourseCache = new Map();

    const slots = bindMeetingSlots();
    const deptCodeToId = () => new Map(getDepartments().map(d => [d.department_code, d.id]));

    function resetCache() {
        compactCatalog = null;
        compactInFlight = null;
        queryCache.clear();
        fullCourseCache.clear();
    }

    function openEditor(course = null) {
        editingCourse = course;
        const form = el('catalog-editor-form');
        form.reset();
        el('catalog-editor-title').textContent = t(course ? 'admin.editorEdit' : 'admin.editorCreate');
        el('catalog-editor-error').hidden = true;
        fillCourseEditorFields(form, course, getSemesters()[0] || '1151');
        slots.load(course?.course_meetings ?? []);
        openDialog('catalog-editor');
    }

    async function handleEditClick(course) {
        if (course.course_meetings !== undefined) {
            openEditor(course);
            return;
        }
        const cacheKey = `${course.id}:${course.version ?? 1}`;
        let full = fullCourseCache.get(cacheKey);
        if (!full) {
            const { data } = await adminGetCourseById(course.id);
            full = data;
            if (full) fullCourseCache.set(cacheKey, full);
        }
        if (full) openEditor(full);
    }

    function deriveSemesters() {
        const fromOpts = getSemesters();
        if (fromOpts.length) return fromOpts;
        if (!compactCatalog?.length) return [];
        return [...new Set(compactCatalog.map(c => c.semester))].sort().reverse();
    }

    function refreshSemesterOptions() {
        const semFilter = el('catalog-filters')?.elements?.semester;
        if (!semFilter) return;
        const selectedSem = semFilter.value;
        const sems = deriveSemesters();
        semFilter.replaceChildren(optionEl('', t('admin.allSemesters')), ...sems.map(s => optionEl(s, termLabel(s))));
        if (sems.includes(selectedSem)) semFilter.value = selectedSem;
    }

    function renderCourses() {
        refreshSemesterOptions();
        const tbody = el('catalog-rows');
        if (!currentCourses.length) {
            tbody.replaceChildren(node('tr', {}, node('td', { attrs: { colspan: '6' }, text: t('admin.noCourses') })));
        } else {
            tbody.replaceChildren(...currentCourses.map(c => node('tr', {},
                node('td', {}, node('strong', { text: courseTitleForLang(c) }), node('span', { className: 'course-meta', text: c.full_code })),
                node('td', { text: termLabel(c.semester) }),
                node('td', { text: c.class_group }),
                node('td', { text: formatNumber(c.credits) }),
                node('td', { text: statusLabelFor(c) }),
                node('td', {}, node('div', { className: 'demo-actions' },
                    node('button', {
                        className: 'button small', attrs: { type: 'button' }, text: t('common.edit'),
                        on: { click: () => void run(() => handleEditClick(c)) },
                    }),
                    node('button', {
                        className: c.is_archived ? 'button small' : 'button small danger-button',
                        attrs: { type: 'button' },
                        text: t(c.is_archived ? 'admin.restore' : 'admin.archive'),
                        on: {
                            click: () => void run(async () => {
                                const archived = !c.is_archived;
                                if (archived) {
                                    const ok = await askConfirm(
                                        t('admin.archiveConfirmTitle'),
                                        t('admin.archiveConfirmMsg', { name: courseTitleForLang(c), code: c.full_code }),
                                        t('admin.archiveConfirmBtn'),
                                    );
                                    if (!ok) return;
                                }
                                await adminArchiveCourse(c.id, archived, c.version);
                                resetCache();
                                onCatalogChanged?.();
                                await reloadCourses({ force: true });
                                notice(t(archived ? 'admin.archivedNotice' : 'admin.restoredNotice'));
                            }),
                        },
                    }),
                )),
            )));
        }

        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        const start = (page - 1) * PAGE_SIZE;
        el('catalog-count').textContent = currentCourses.length
            ? t('admin.pager', { start: start + 1, end: start + currentCourses.length, total, page, totalPages })
            : t('admin.pagerZero');
        el('catalog-prev').disabled = page <= 1;
        el('catalog-next').disabled = page >= totalPages;
    }

    function readFilterParams() {
        const f = el('catalog-filters');
        return {
            q: f.elements.q.value.trim(),
            semester: f.elements.semester.value,
            state: f.elements.state.value,
            page,
            pageSize: PAGE_SIZE,
        };
    }

    function applyLocalFilter() {
        const params = readFilterParams();
        const filtered = filterAdminCourses(compactCatalog ?? [], params);
        total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        if (page > totalPages) page = totalPages;
        const start = (page - 1) * PAGE_SIZE;
        currentCourses = filtered.slice(start, start + PAGE_SIZE);
        const statusEl = el('catalog-status');
        if (statusEl) statusEl.hidden = true;
        renderCourses();
    }

    async function ensureCompactCatalog(force = false) {
        if (compactCatalog && !force) return compactCatalog;
        if (compactInFlight && !force) return compactInFlight;

        compactInFlight = (async () => {
            const expectedRev = getCatalogRevision();
            if (!force && expectedRev) {
                const cached = await getAdminCompactCache(expectedRev);
                if (cached?.items) {
                    compactCatalog = attachSearchIndex(cached.items);
                    return compactCatalog;
                }
            }
            const res = await adminListCoursesCompact();
            const items = attachSearchIndex(res.data ?? []);
            compactCatalog = items;
            const rev = res.meta?.catalogRevision ?? expectedRev ?? 1;
            if (items.length) void setAdminCompactCache(rev, res.data ?? []);
            return compactCatalog;
        })();

        try {
            return await compactInFlight;
        } finally {
            compactInFlight = null;
        }
    }

    async function reloadCourses({ force = false } = {}) {
        clearTimeout(searchTimer);
        if (compactSupported) {
            if (compactCatalog && !force) {
                applyLocalFilter();
                return;
            }
            try {
                await ensureCompactCatalog(force);
                applyLocalFilter();
                return;
            } catch (error) {
                if (error?.status !== 501 && error?.status !== 404) throw error;
                compactSupported = false;
            }
        }

        if (activeController) activeController.abort();
        const controller = new AbortController();
        activeController = controller;
        const params = readFilterParams();
        const cacheKey = `${params.q}\0${params.semester}\0${params.state}\0${params.page}`;
        const cached = !force ? queryCache.get(cacheKey) : null;
        if (cached && (Date.now() - cached.at) <= QUERY_CACHE_TTL_MS) {
            currentCourses = cached.items;
            total = cached.total;
            renderCourses();
            return;
        }

        try {
            const res = await adminListCourses(params, controller.signal);
            if (activeController !== controller) return;
            currentCourses = res.data ?? [];
            total = res.meta?.total ?? currentCourses.length;
            queryCache.set(cacheKey, { items: currentCourses, total, at: Date.now() });
            renderCourses();
        } catch (error) {
            if (error?.name === 'AbortError') return;
            throw error;
        }
    }

    function renderImportPreview(preview) {
        lastPreview = preview;
        previewBatchId = preview.batch?.id ?? null;
        const summary = preview.summary ?? { total: 0, insert: 0, update: 0, skip: 0, error: 0 };
        el('import-summary').textContent = t('admin.importSummary', summary);
        el('import-summary').hidden = false;

        const statusMap = {
            insert: t('admin.importActionInsert'),
            update: t('admin.importActionUpdate'),
            skip: t('admin.importActionSkip'),
            error: t('admin.importActionError'),
        };
        el('import-preview-rows').replaceChildren(...(preview.rows ?? []).slice(0, 100).map(r => node('tr', {},
            node('td', { text: String(r.rowNo) }),
            node('td', {}, node('span', { className: `status-pill ${r.action === 'error' ? 'failed' : 'passed'}`, text: statusMap[r.action] ?? r.action })),
            node('td', { text: r.courseKey || '—' }),
            node('td', { text: r.payload?.name ?? '—' }),
            node('td', { text: r.errorMessage || t('admin.importValid') }),
        )));
        el('import-preview-wrap').hidden = false;
        el('import-commit-btn').disabled = !previewBatchId || summary.error > 0 || (summary.insert + summary.update) === 0;
    }

    function refreshLanguage() {
        renderCourses();
        if (lastPreview) renderImportPreview(lastPreview);
        const slotContainer = el('catalog-editor-slots');
        if (slotContainer) applyStaticI18n(slotContainer);
        if (el('catalog-editor')?.open) {
            el('catalog-editor-title').textContent = t(editingCourse ? 'admin.editorEdit' : 'admin.editorCreate');
        }
    }

    el('catalog-editor-form').addEventListener('submit', event => {
        event.preventDefault();
        void (async () => {
            try {
                const f = event.currentTarget.elements;
                const deptId = deptCodeToId().get(f.departmentCode.value.trim().toUpperCase());
                if (!deptId) throw new Error(t('admin.errDeptNotFound'));
                const payload = {
                    course_code: f.code.value.trim().toUpperCase(),
                    section: f.section.value.trim(),
                    course_name: f.name.value.trim(),
                    english_name: f.englishName.value.trim(),
                    department_id: deptId,
                    credits: f.credits.valueAsNumber,
                    hours: f.hours.valueAsNumber,
                    course_type_code: f.typeCode.value.trim(),
                    course_type: f.type.value.trim(),
                    grade: f.grade.value.trim(),
                    class_group: f.classGroup.value.trim(),
                    is_closed: f.closed.checked,
                    source_serial: f.sourceSerial.value.trim(),
                    main_teacher: f.mainTeacher.value.trim(),
                    teachers: f.teachers.value.trim(),
                    enrollment_total: parseOptionalInt(f.enrollmentTotal.value, t('admin.fieldTotalEnroll')),
                    enrollment_male: parseOptionalInt(f.enrollmentMale.value, t('admin.fieldMale')),
                    enrollment_female: parseOptionalInt(f.enrollmentFemale.value, t('admin.fieldFemale')),
                    remarks: f.remarks.value.trim(),
                    chinese_summary: f.chineseSummary.value.trim(),
                    english_summary: f.englishSummary.value.trim(),
                    old_main_teacher_code: f.oldMainTeacherCode.value.trim(),
                    old_subject_code: f.oldSubjectCode.value.trim(),
                    old_schedule_code: f.oldScheduleCode.value.trim(),
                    old_schedule_name: f.oldScheduleName.value.trim(),
                    old_teacher_codes: f.oldTeacherCodes.value.trim(),
                    meetings: slots.read(),
                };
                if (editingCourse) {
                    payload.version = editingCourse.version;
                    await adminUpdateCourse(editingCourse.id, payload);
                } else {
                    payload.semester = f.semester.value.trim();
                    payload.full_code = f.fullCode.value.trim().toUpperCase();
                    await adminCreateCourse(payload);
                }
                el('catalog-editor').close();
                resetCache();
                onCatalogChanged?.();
                await reloadCourses({ force: true });
                notice(t(editingCourse ? 'admin.courseSavedEdit' : 'admin.courseSavedNew'));
            } catch (error) {
                el('catalog-editor-error').textContent = error.message;
                el('catalog-editor-error').hidden = false;
            }
        })();
    });

    const filtersForm = el('catalog-filters');
    filtersForm.addEventListener('input', event => {
        page = 1;
        if (compactSupported && compactCatalog) {
            applyLocalFilter();
            return;
        }
        if (event.target.tagName === 'SELECT') {
            void run(reloadCourses);
            return;
        }
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => void run(reloadCourses), SEARCH_DEBOUNCE_MS);
    });
    filtersForm.addEventListener('submit', event => {
        event.preventDefault();
        page = 1;
        void run(reloadCourses);
    });
    el('catalog-prev').addEventListener('click', () => {
        if (page > 1) {
            page -= 1;
            if (compactSupported && compactCatalog) applyLocalFilter();
            else void run(reloadCourses);
        }
    });
    el('catalog-next').addEventListener('click', () => {
        page += 1;
        if (compactSupported && compactCatalog) applyLocalFilter();
        else void run(reloadCourses);
    });
    el('catalog-new').addEventListener('click', () => openEditor(null));
    el('catalog-export').disabled = false;
    el('catalog-export').addEventListener('click', () => void run(async () => {
        const { data } = await adminExportCatalog();
        const bytes = new TextEncoder().encode(`${JSON.stringify(data, null, 2)}\n`);
        downloadFile(bytes, 'course-catalog-export.json', 'application/json');
        notice(t('admin.exportedCatalog'));
    }));

    el('import-template-btn')?.addEventListener('click', () => void run(async () => {
        const spreadsheet = await getSpreadsheet();
        const bytes = createImportTemplateXls(spreadsheet);
        downloadFile(
            bytes,
            isEn() ? 'course-import-template-32cols.xlsx' : '課程匯入範本-32欄完整欄位.xlsx',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
        notice(t('admin.importTemplateDone'));
    }));

    el('import-preview-btn')?.addEventListener('click', () => void run(async () => {
        const file = el('import-file-input').files?.[0];
        if (!file) throw new Error(t('admin.importChooseFirst'));
        const spreadsheet = await getSpreadsheet();
        const bytes = await file.arrayBuffer();
        const rows = parseAdminSpreadsheetFile(bytes, spreadsheet);
        const { data } = await adminPreviewImport(rows);
        renderImportPreview(data);
        notice(t('admin.importPreviewDone'));
    }));

    el('import-commit-btn')?.addEventListener('click', () => void run(async () => {
        if (!previewBatchId) return;
        const { data } = await adminCommitImport(previewBatchId);
        previewBatchId = null;
        el('import-commit-btn').disabled = true;
        resetCache();
        onCatalogChanged?.();
        await reloadCourses({ force: true });
        notice(t('admin.importCommitDone', { count: data.applied_count ?? 0 }));
    }));

    return { reloadCourses, resetCache, refreshSemesterOptions, refreshLanguage };
}
