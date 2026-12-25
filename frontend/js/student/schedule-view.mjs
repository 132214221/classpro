import { WEEKS_PER_SEMESTER } from '../core/course-schema.mjs';
import {
    DAYS,
    askConfirm,
    dayLabel,
    downloadFile,
    el,
    formatNumber,
    iconSvg,
    meetingText,
    node,
    openDialog,
    optionEl,
    periodLabel,
    termLabel,
} from '../core/dom.mjs';
import { courseTitleForLang, courseTypeLabel, getLang, isEn, t } from '../core/i18n.mjs';
import { createTimetableIcs } from '../core/ics-export.mjs';
import {
    MAX_SEMESTER_CREDITS,
    TIMETABLE_COLOR_OPTIONS,
    firstConflict,
    summarizePlanCourses,
    validatePlanName,
    weekTimetable,
} from '../core/schedule-logic.mjs';
import { exportTimetablePng } from '../core/timetable-image.mjs';
import { parseTimetableShare, serializeTimetableShare } from '../core/timetable-share.mjs';
import { createCatalogXls } from '../core/xls-export.mjs';
import { fetchSemesterFullDetailsMap } from '../services/catalog-service.mjs';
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

function buildWarnings(detail, plannable = true) {
    const boxes = [];
    if (!plannable) {
        boxes.push(node('p', { className: 'notice pending', text: t('schedule.pastNotice') }));
    }
    if (detail.conflicts?.length) {
        const sep = isEn() ? ', ' : '、';
        const colon = isEn() ? ': ' : '：';
        boxes.push(node('div', { className: 'conflict-list', attrs: { role: 'alert' } },
            node('h3', { text: t('schedule.conflictHeading') }),
            node('ul', {}, ...detail.conflicts.map(c => {
                const weekPart = c.weeks
                    ? (isEn() ? ` (W${c.weeks.join(',')})` : `（${c.weeks.join('、')}）`)
                    : '';
                return node('li', {
                    text: `${c.firstName}${sep}${c.secondName}${colon}${dayLabel(c.weekday)} ${c.periods.map(periodLabel).join(sep)}${weekPart}`,
                });
            })),
        ));
    }
    if (detail.courses.some(c => c.is_closed)) {
        boxes.push(node('p', { className: 'notice danger', text: t('schedule.closedNotice') }));
    }
    if (detail.unavailable_course_ids?.length) {
        boxes.push(node('p', { className: 'notice', text: t('schedule.archivedNotice', { count: detail.unavailable_course_ids.length }) }));
    }
    return boxes;
}

function atConflict(conflicts, courseId, weekday, period, week) {
    return conflicts.some(c => [c.firstId, c.secondId].includes(courseId)
        && c.weekday === weekday
        && c.periods.includes(period)
        && (week === 'all' || !c.weeks || c.weeks.includes(Number(week))));
}

function eventColorClass(course) {
    const key = course?.color_key;
    if (key && key !== 'default') return `color-${key}`;
    return { '1': 'general', '5': 'general', '7': 'elective' }[course.course_type_code] ?? '';
}

function renderEventButton(conflicts, { course, meeting, week, period }) {
    const overlap = atConflict(conflicts, course.id, meeting.weekday, period, week);
    const colorClass = eventColorClass(course);
    const classes = `event ${colorClass}${overlap ? ' conflicting' : ''}`.trim();
    const noteText = String(course.note ?? '').trim();
    const headChildren = [node('strong', { text: courseTitleForLang(course) })];
    if (noteText) {
        headChildren.push(node('span', { className: 'event-note-badge', attrs: { title: noteText } }, iconSvg('note')));
    }
    return node('button', {
        className: classes,
        attrs: { type: 'button', ...(noteText ? { title: noteText } : {}) },
        dataset: { courseDetail: course.id },
    },
    node('div', { className: 'event-head' }, ...headChildren),
    node('span', { text: `${course.course_code} · ${meeting.classroom || t('schedule.roomUnset')}` }),
    );
}

export function renderSwatchButtons(container, activeKey, onPick) {
    if (!container) return;
    const buttons = TIMETABLE_COLOR_OPTIONS.map(opt => {
        const selected = opt.key === (activeKey || 'default');
        const btn = node('button', {
            className: `color-swatch swatch-${opt.key}${selected ? ' is-selected' : ''}`,
            attrs: {
                type: 'button',
                role: 'radio',
                'aria-checked': String(selected),
                'aria-label': t(`color.${opt.key}`),
            },
            dataset: { colorKey: opt.key },
            on: { click: () => onPick(opt.key) },
        });
        if (selected) btn.append(iconSvg('check'));
        if (opt.key === 'default') btn.append(document.createTextNode(t('color.default')));
        return btn;
    });
    container.replaceChildren(...buttons);
}

export function bindScheduleView({ getSemesters, onChanged, onOpenCourseDetail = null, run, notice, getSpreadsheet }) {
    let plans = [];
    let selectedDetail = null;
    let selectedId = null;
    let loadedOnce = false;
    let lastLoadedAt = 0;
    let lastRenderSig = '';
    let view = matchMedia('(max-width: 600px)').matches ? 'list' : 'week';
    let pendingCourse = null;
    let renamingPlan = null;
    let customizingCourse = null;
    let customizingColor = 'default';

    const plannableSemesters = () => getSemesters().slice(0, 1);
    const isPlannableSemester = semester => {
        const active = plannableSemesters();
        if (!active.length) return true;
        return active.includes(semester);
    };
    const plansFor = semester => plans.filter(p => p.semester === semester);
    const targetPlan = semester => plansFor(semester).find(p => p.id === selectedId) ?? plansFor(semester)[0] ?? null;

    function isCourseInTargetPlan(semester, courseId) {
        const tPlan = targetPlan(semester);
        return Boolean(tPlan?.course_ids?.includes(courseId));
    }

    function hasConflictWithCourse(course) {
        if (!selectedDetail || selectedDetail.semester !== course.semester) return false;
        if (isCourseInTargetPlan(course.semester, course.id)) return false;
        return (selectedDetail.courses ?? []).some(existing => Boolean(firstConflict(course, existing)));
    }

    function getTargetPlanCourses() {
        return selectedDetail?.courses ?? [];
    }

    async function saveCourseMeta(courseId, { color_key, note }) {
        if (!selectedDetail) return;
        const prevCourses = selectedDetail.courses;
        selectedDetail = {
            ...selectedDetail,
            courses: selectedDetail.courses.map(c => (c.id === courseId ? { ...c, color_key, note } : c)),
        };
        renderWorkspace({ forceDom: true });
        try {
            await updateTimetableCourseMeta(selectedDetail.id, courseId, { color_key, note });
            notice(t('schedule.savedCustom'));
        } catch (err) {
            selectedDetail = { ...selectedDetail, courses: prevCourses };
            renderWorkspace({ forceDom: true });
            throw err;
        }
    }

    function renderGrid(detail, week) {
        const weekTxt = week === 'all' ? t('schedule.allWeeks') : t('schedule.weekNum', { n: week });
        const caption = `${detail.name} · ${termLabel(detail.semester)} · ${weekTxt}`;
        const grid = weekTimetable(detail.courses, week);
        const table = node('table', { className: 'week-table' },
            node('caption', { text: caption }),
            node('thead', {},
                node('tr', {},
                    node('th', { className: 'period-column', attrs: { scope: 'col' }, text: t('schedule.periodCol') }),
                    ...DAYS.slice(1).map((_, idx) => node('th', { attrs: { scope: 'col' }, text: dayLabel(idx + 1) })),
                ),
            ),
            node('tbody', {}, ...grid.map(({ period, days }) => node('tr', {},
                node('th', { className: 'period', attrs: { scope: 'row' }, text: periodLabel(period) }),
                ...days.map(events => node('td', {}, ...events.map(entry =>
                    renderEventButton(detail.conflicts, { ...entry, week, period }),
                ))),
            ))),
        );
        el('week-grid').replaceChildren(table);
    }

    function openCustomizeDialog(course) {
        customizingCourse = course;
        customizingColor = course.color_key || 'default';
        el('plan-course-name').textContent = `${courseTitleForLang(course)} (${course.course_code})`;
        el('plan-course-note').value = course.note || '';
        el('plan-course-error').hidden = true;
        renderSwatchButtons(el('plan-course-swatches'), customizingColor, key => {
            customizingColor = key;
            renderSwatchButtons(el('plan-course-swatches'), customizingColor, pickAgain);
        });
        function pickAgain(key) {
            customizingColor = key;
            renderSwatchButtons(el('plan-course-swatches'), customizingColor, pickAgain);
        }
        openDialog('plan-course-dialog');
    }

    function renderList(detail) {
        const makeRemoveBtn = courseId => node('button', {
            className: 'button small danger-button',
            attrs: { type: 'button' },
            text: t('schedule.removeCourse'),
            on: {
                click: () => void run(async () => {
                    const prev = selectedDetail;
                    selectedDetail = {
                        ...selectedDetail,
                        courses: selectedDetail.courses.filter(c => c.id !== courseId),
                        unavailable_course_ids: (selectedDetail.unavailable_course_ids ?? []).filter(id => id !== courseId),
                    };
                    renderWorkspace({ forceDom: true });
                    try {
                        await removeCourseFromTimetable(detail.id, courseId);
                        await reload({ force: true });
                        notice(t('schedule.removed'));
                    } catch (err) {
                        selectedDetail = prev;
                        renderWorkspace({ forceDom: true });
                        throw err;
                    }
                }),
            },
        });

        const cards = detail.courses.map(c => {
            const dotClass = c.color_key && c.color_key !== 'default'
                ? `plan-color-dot dot-${c.color_key}`
                : 'plan-color-dot';
            const cardChildren = [
                node('div', { className: 'plan-card-head' },
                    node('span', { className: dotClass, attrs: { 'aria-hidden': 'true' } }),
                    node('h3', {}, node('button', {
                        className: 'course-name',
                        attrs: { type: 'button' },
                        dataset: { courseDetail: c.id },
                        text: courseTitleForLang(c),
                    })),
                ),
                node('p', { text: `${c.course_code} · ${formatNumber(c.credits)} ${t('schedule.creditUnit')} · ${courseTypeLabel(c)}` }),
                node('p', { text: (c.meetings ?? []).map(meetingText).join(isEn() ? '; ' : '；') || t('search.unscheduled') }),
            ];
            if (c.note) {
                cardChildren.push(node('div', { className: 'plan-note-chip' }, iconSvg('note'), node('span', { text: c.note })));
            }
            cardChildren.push(node('div', { className: 'card-actions' },
                node('button', {
                    className: 'button small',
                    attrs: { type: 'button' },
                    on: { click: () => openCustomizeDialog(c) },
                }, iconSvg('palette'), document.createTextNode(t('schedule.customize'))),
                makeRemoveBtn(c.id),
            ));
            return node('article', { className: 'course-card' }, ...cardChildren);
        });
        for (const missingId of detail.unavailable_course_ids ?? []) {
            cards.push(node('article', { className: 'course-card' },
                node('h3', { text: t('fav.archived') }),
                node('p', { text: missingId }),
                makeRemoveBtn(missingId),
            ));
        }
        el('plan-courses').replaceChildren(...cards);
    }

    function refreshWeekSelectLabels() {
        const weekSelect = el('week-select');
        if (!weekSelect) return;
        const currentVal = weekSelect.value || 'all';
        weekSelect.replaceChildren(optionEl('all', t('schedule.allWeeks')));
        for (let i = 1; i <= WEEKS_PER_SEMESTER; i++) {
            weekSelect.append(optionEl(String(i), t('schedule.weekNum', { n: i })));
        }
        weekSelect.value = currentVal;
    }

    function renderWorkspace({ forceDom = false } = {}) {
        el('plan-count').textContent = String(plans.length);
        const plan = selectedDetail;
        el('plan-workspace').hidden = !plan;
        el('no-plans').hidden = Boolean(plan);
        if (!plan) {
            lastRenderSig = '';
            return;
        }

        const weekVal = el('week-select').value;
        const sig = JSON.stringify({
            lang: getLang(),
            plans: plans.map(p => [p.id, p.name, p.semester, p.version]),
            id: plan.id,
            version: plan.version,
            view,
            weekVal,
            courses: (plan.courses ?? []).map(c => [c.id, c.color_key ?? 'default', c.note ?? '']),
            unavailable: plan.unavailable_course_ids ?? [],
        });
        if (!forceDom && sig === lastRenderSig) {
            return;
        }
        lastRenderSig = sig;

        el('plan-select').replaceChildren(
            ...plans.map(p => optionEl(p.id, `${p.name} · ${termLabel(p.semester)}`, p.id === selectedId)),
        );
        const summary = summarizePlanCourses(plan.courses ?? []);
        const totalCredits = Number(plan.total_credits ?? summary.credits);
        const totalConflicts = plan.conflicts?.length ?? summary.conflicts.length;
        el('summary-count').textContent = String(plan.courses.length);
        el('summary-credits').textContent = formatNumber(totalCredits);
        const overloadTag = el('summary-overload-tag');
        if (overloadTag) overloadTag.hidden = totalCredits <= MAX_SEMESTER_CREDITS;
        el('summary-conflicts').textContent = String(totalConflicts);
        el('summary-conflicts').classList.toggle('has-conflicts', totalConflicts > 0);
        el('empty-plan').hidden = (plan.courses.length + (plan.unavailable_course_ids?.length ?? 0)) > 0;

        const noCourses = plan.courses.length === 0;
        el('export-plan').disabled = noCourses;
        if (el('export-plan-ics')) el('export-plan-ics').disabled = noCourses;
        if (el('export-plan-image')) el('export-plan-image').disabled = noCourses;
        if (el('export-plan-share')) el('export-plan-share').disabled = noCourses;

        el('conflict-region').replaceChildren(...buildWarnings(plan, isPlannableSemester(plan.semester)));
        el('week-grid').hidden = view !== 'week';
        el('plan-courses').hidden = view !== 'list';
        el('grid-help').hidden = view !== 'week';
        document.querySelectorAll('[data-view]').forEach(btn => {
            btn.setAttribute('aria-pressed', String(btn.dataset.view === view));
        });
        renderGrid(plan, weekVal);
        renderList(plan);
    }

    async function select(id, prefetchedDetail = null) {
        if (!id) {
            selectedId = null;
            selectedDetail = null;
            renderWorkspace();
            onChanged();
            return;
        }
        selectedId = id;
        selectedDetail = prefetchedDetail && prefetchedDetail.id === id
            ? prefetchedDetail
            : await fetchTimetableDetail(id);
        renderWorkspace();
        onChanged();
    }

    async function reload({ force = false } = {}) {
        const res = await fetchTimetables({ includeFirstDetail: true });
        plans = res.plans ?? [];
        loadedOnce = true;
        lastLoadedAt = Date.now();
        if (!plans.length) {
            selectedId = null;
            selectedDetail = null;
            renderWorkspace({ forceDom: force });
            onChanged();
            return;
        }
        const nextId = plans.some(p => p.id === selectedId) ? selectedId : plans[0].id;
        const prefetched = res.firstDetail && res.firstDetail.id === nextId ? res.firstDetail : null;
        await select(nextId, prefetched);
    }

    function clearState() {
        plans = [];
        selectedId = null;
        selectedDetail = null;
        loadedOnce = false;
        lastLoadedAt = 0;
        lastRenderSig = '';
        renderWorkspace({ forceDom: true });
    }

    function openPlanModal({ course = null, rename = false } = {}) {
        pendingCourse = course;
        renamingPlan = rename ? selectedDetail : null;
        const activeSemesters = plannableSemesters();
        const term = renamingPlan?.semester ?? course?.semester ?? activeSemesters[0] ?? '1152';
        const list = renamingPlan ? [renamingPlan.semester] : (activeSemesters.length ? activeSemesters : [term]);
        el('plan-dialog-title').textContent = renamingPlan ? t('schedule.planModalRename') : t('schedule.planModalCreate');
        el('plan-dialog-description').textContent = pendingCourse
            ? t('schedule.planModalDescAdd', { term: termLabel(term), course: courseTitleForLang(pendingCourse) })
            : t('schedule.planModalDescCreate');
        el('plan-semester').replaceChildren(...list.map(s => optionEl(s, termLabel(s), s === term)));
        el('plan-semester').disabled = true;
        el('plan-name').value = renamingPlan?.name ?? '';
        el('plan-form-error').hidden = true;
        el('plan-save').textContent = renamingPlan ? t('schedule.planModalSaveRename') : t('schedule.planModalSaveCreate');
        openDialog('plan-dialog');
        el('plan-name').focus();
    }

    async function addCourse(course) {
        if (!isPlannableSemester(course.semester)) {
            throw new Error(t('schedule.latestOnlyErr', { term: termLabel(plannableSemesters()[0] || course.semester) }));
        }
        if (!loadedOnce) await reload();
        const plan = targetPlan(course.semester);
        if (!plan) {
            openPlanModal({ course });
            return;
        }
        await addCourseToTimetable(plan.id, course.id);
        await reload({ force: true });
        notice(t('schedule.addedToast', { name: plan.name }));
    }

    function openImportModal() {
        const form = el('import-plan-form');
        form?.reset();
        el('import-plan-preview').hidden = true;
        el('import-plan-error').hidden = true;
        openDialog('import-plan-dialog');
    }

    function updateImportPreview() {
        const raw = el('import-plan-json').value.trim();
        const previewEl = el('import-plan-preview');
        const errEl = el('import-plan-error');
        errEl.hidden = true;
        if (!raw) {
            previewEl.hidden = true;
            return null;
        }
        try {
            const parsed = parseTimetableShare(raw);
            if (!el('import-plan-name').value.trim()) {
                el('import-plan-name').value = parsed.name;
            }
            previewEl.textContent = t('schedule.importPreview', {
                term: termLabel(parsed.semester),
                count: parsed.items.length,
            });
            previewEl.hidden = false;
            return parsed;
        } catch (err) {
            previewEl.hidden = true;
            errEl.textContent = err.message;
            errEl.hidden = false;
            return null;
        }
    }

    el('plan-form').addEventListener('submit', event => {
        event.preventDefault();
        void (async () => {
            try {
                const name = validatePlanName(el('plan-name').value);
                if (renamingPlan) {
                    await renameTimetable(renamingPlan.id, name, renamingPlan.version);
                    selectedId = renamingPlan.id;
                } else {
                    const created = await createTimetable({
                        name,
                        semester: el('plan-semester').value,
                        courseId: pendingCourse?.id,
                    });
                    selectedId = created.id;
                }
                el('plan-dialog').close();
                await reload({ force: true });
                notice(pendingCourse ? t('schedule.createdAdded') : t('schedule.created'));
            } catch (error) {
                el('plan-form-error').textContent = error.message;
                el('plan-form-error').hidden = false;
            }
        })();
    });

    el('plan-course-form')?.addEventListener('submit', event => {
        event.preventDefault();
        if (!customizingCourse) return;
        void (async () => {
            try {
                const note = el('plan-course-note').value.trim();
                await saveCourseMeta(customizingCourse.id, { color_key: customizingColor, note });
                el('plan-course-dialog').close();
            } catch (error) {
                el('plan-course-error').textContent = error.message;
                el('plan-course-error').hidden = false;
            }
        })();
    });

    el('import-plan-file')?.addEventListener('change', event => {
        const file = event.currentTarget.files?.[0];
        if (!file) return;
        void file.text().then(text => {
            el('import-plan-json').value = text;
            el('import-plan-name').value = '';
            updateImportPreview();
        });
    });

    el('import-plan-json')?.addEventListener('input', updateImportPreview);

    el('import-plan-form')?.addEventListener('submit', event => {
        event.preventDefault();
        void (async () => {
            const errEl = el('import-plan-error');
            errEl.hidden = true;
            try {
                const parsed = parseTimetableShare(el('import-plan-json').value);
                const name = validatePlanName(el('import-plan-name').value || parsed.name);
                const res = await importTimetablePlan({
                    name,
                    semester: parsed.semester,
                    items: parsed.items,
                });
                el('import-plan-dialog').close();
                selectedId = res?.timetable?.id ?? selectedId;
                await reload({ force: true });
                if (res?.skipped?.length) {
                    const reasons = res.skipped.map(s => `${s.identifier}(${s.reason})`).join('、');
                    notice(t('schedule.importPartial', {
                        count: res.importedCount ?? 0,
                        skipped: res.skipped.length,
                        reasons,
                    }));
                } else {
                    notice(t('schedule.importSuccess', { count: res?.importedCount ?? parsed.items.length }));
                }
            } catch (error) {
                errEl.textContent = error.message;
                errEl.hidden = false;
            }
        })();
    });

    el('share-plan-copy')?.addEventListener('click', () => void run(async () => {
        const text = el('share-plan-json').value;
        if (!text) return;
        await navigator.clipboard.writeText(text);
        notice(t('schedule.copiedShare'));
    }));

    el('share-plan-download')?.addEventListener('click', () => {
        if (!selectedDetail) return;
        const text = el('share-plan-json').value;
        downloadFile(text, `${selectedDetail.semester}-${selectedDetail.name}.classpro.json`, 'application/json;charset=utf-8');
        notice(t('schedule.downloadedShare'));
    });

    el('schedule-page').addEventListener('click', event => {
        if (event.target.closest('[data-create-plan]')) {
            openPlanModal();
            return;
        }
        if (event.target.closest('[data-import-plan]')) {
            openImportModal();
            return;
        }
        const detailBtn = event.target.closest('[data-course-detail]');
        if (detailBtn && onOpenCourseDetail && selectedDetail) {
            const course = (selectedDetail.courses ?? []).find(c => c.id === detailBtn.dataset.courseDetail);
            if (course) {
                onOpenCourseDetail(course, {
                    colorKey: course.color_key || 'default',
                    note: course.note || '',
                    onSaveMeta: async ({ color_key, note }) => {
                        await saveCourseMeta(course.id, { color_key, note });
                    },
                });
            }
        }
    });

    el('plan-select').addEventListener('change', event => {
        void run(() => select(event.target.value));
    });
    el('rename-plan').addEventListener('click', () => openPlanModal({ rename: true }));
    el('delete-plan').addEventListener('click', () => void run(async () => {
        if (!selectedDetail) return;
        const ok = await askConfirm(
            t('schedule.confirmDeleteTitle'),
            t('schedule.confirmDeleteMsg', { name: selectedDetail.name }),
            t('schedule.confirmDeleteBtn'),
        );
        if (!ok) return;
        await deleteTimetable(selectedDetail.id);
        selectedId = null;
        await reload({ force: true });
        notice(t('schedule.deleted'));
    }));

    refreshWeekSelectLabels();
    el('week-select').addEventListener('change', () => {
        if (selectedDetail) renderGrid(selectedDetail, el('week-select').value);
    });
    document.querySelectorAll('[data-view]').forEach(btn => {
        btn.addEventListener('click', () => {
            view = btn.dataset.view;
            renderWorkspace();
        });
    });

    el('export-plan-image')?.addEventListener('click', () => void run(async () => {
        if (!selectedDetail?.courses?.length) return;
        const blob = await exportTimetablePng(selectedDetail, { week: el('week-select').value });
        downloadFile(blob, `${selectedDetail.semester}-${selectedDetail.name}.png`, 'image/png');
        notice(t('schedule.exportedImg'));
    }));

    el('export-plan-share')?.addEventListener('click', () => {
        if (!selectedDetail?.courses?.length) return;
        el('share-plan-json').value = serializeTimetableShare(selectedDetail);
        openDialog('share-plan-dialog');
    });

    el('export-plan').addEventListener('click', () => void run(async () => {
        if (!selectedDetail?.courses?.length) return;
        const [spreadsheet, fullMap] = await Promise.all([
            getSpreadsheet(),
            fetchSemesterFullDetailsMap(selectedDetail.semester).catch(() => new Map()),
        ]);
        const enriched = selectedDetail.courses.map(c => ({ ...(fullMap.get(c.id) ?? c), color_key: c.color_key, note: c.note }));
        const planNotes = enriched
            .filter(c => c.note || (c.color_key && c.color_key !== 'default'))
            .map(c => ({ course_code: c.course_code, course_name: c.course_name, color_key: c.color_key || 'default', note: c.note || '' }));
        const bytes = createCatalogXls({ courses: enriched, spreadsheet, planNotes });
        downloadFile(bytes, `${selectedDetail.semester}-${isEn() ? 'planner' : '預排課表'}.xls`);
        notice(t('schedule.exportedXls'));
    }));
    el('export-plan-ics')?.addEventListener('click', () => void run(() => {
        if (!selectedDetail?.courses?.length) return;
        const bytes = createTimetableIcs({
            name: selectedDetail.name,
            semester: selectedDetail.semester,
            courses: selectedDetail.courses,
        });
        downloadFile(bytes, `${selectedDetail.semester}-${selectedDetail.name}.ics`, 'text/calendar;charset=utf-8');
        notice(t('schedule.exportedIcs'));
    }));
    el('print-plan').addEventListener('click', () => {
        document.body.classList.add('printing-plan');
        window.print();
    });
    window.addEventListener('afterprint', () => document.body.classList.remove('printing-plan'));

    function refreshSyncedText() {
        el('saved-status').replaceChildren(iconSvg('check'), document.createTextNode(t('schedule.synced')));
    }
    refreshSyncedText();

    return {
        reload,
        clearState,
        select,
        addCourse,
        hasLoaded: () => loadedOnce,
        getLastLoadedAt: () => lastLoadedAt,
        render: () => {
            refreshWeekSelectLabels();
            refreshSyncedText();
            renderWorkspace({ forceDom: true });
            if (el('plan-course-dialog')?.open && customizingCourse) {
                openCustomizeDialog(customizingCourse);
            }
        },
        isCourseInTargetPlan,
        hasConflictWithCourse,
        isPlannableSemester,
        getTargetPlanCourses,
        getTargetPlans: semester => ({ plans: plansFor(semester), selectedId: targetPlan(semester)?.id ?? null }),
    };
}
