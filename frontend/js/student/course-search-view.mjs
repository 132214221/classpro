import { normalizeText } from '../core/course-schema.mjs';
import { dayLabel, downloadFile, el, formatNumber, iconSvg, meetingText, node, openDialog, optionEl, periodLabel, termLabel } from '../core/dom.mjs';
import { courseTitleForLang, courseTypeLabel, isEn, t } from '../core/i18n.mjs';
import { createCatalogXls } from '../core/xls-export.mjs';
import {
    fetchCatalogOptions,
    fetchCourseDetail,
    fetchSemesterBundle,
    fetchSemesterDetailsMap,
    fetchSemesterFullDetailsMap,
    getCachedCatalogOptions,
    getCachedCourseDetail,
    getCachedSemesterBundle,
    prefetchAllSemesters,
} from '../services/catalog-service.mjs';
import { renderSwatchButtons } from './schedule-view.mjs';

const PAGE_SIZE = 20;
const GROUPS = ['semesters', 'departments', 'types', 'grades', 'days', 'periods'];
const TEXT_KEYS = ['q', 'teacher', 'classGroup', 'room', 'code'];
const COLLATOR = new Intl.Collator('zh-TW', { numeric: true });

function readForm(form) {
    const values = new FormData(form);
    return {
        ...Object.fromEntries(GROUPS.map(key => [key, values.getAll(key).map(String).filter(Boolean)])),
        ...Object.fromEntries(TEXT_KEYS.map(key => [key, String(values.get(key) ?? '').trim()])),
        sort: String(values.get('sort') ?? 'default'),
        noConflict: Boolean(el('filter-no-conflict')?.checked),
    };
}

function restoreForm(form, filters) {
    for (const input of form.elements) {
        if (!input.name) continue;
        const value = filters[input.name];
        if (input.type === 'checkbox') {
            input.checked = Boolean(Array.isArray(value) && value.includes(input.value));
        } else {
            input.value = Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
        }
    }
    const noConflictEl = el('filter-no-conflict');
    if (noConflictEl) noConflictEl.checked = Boolean(filters.noConflict);
}

function filterCoursesLocally(courses, f, hasPlanConflict) {
    const deptCode = f.departments[0] ?? '';
    const typeSet = new Set(f.types.map(normalizeText));
    const gradeSet = new Set(f.grades.map(normalizeText));
    const daySet = new Set(f.days.map(Number));
    const periodSet = new Set(f.periods.map(Number));
    const roomQ = normalizeText(f.room);
    const nameQ = normalizeText(f.q);
    const teacherQ = normalizeText(f.teacher);
    const codeQ = normalizeText(f.code);
    const groupQ = normalizeText(f.classGroup);

    const matched = courses.filter(c => {
        if (c.is_archived) return false;
        if (f.noConflict && (c.is_closed || hasPlanConflict(c))) return false;
        if (deptCode && c.department_code !== deptCode) return false;
        if (typeSet.size && !typeSet.has(normalizeText(c.course_type_code))) return false;
        if (gradeSet.size && !gradeSet.has(normalizeText(c.grade))) return false;

        const idx = c._search;
        if (groupQ) {
            const grp = idx ? idx.group : normalizeText(c.class_group);
            if (!grp.includes(groupQ)) return false;
        }
        if (teacherQ) {
            const tch = idx ? idx.teacher : `${normalizeText(c.main_teacher)} ${normalizeText(c.teachers)}`;
            if (!tch.includes(teacherQ)) return false;
        }
        if (nameQ) {
            const zh = idx ? idx.name : normalizeText(c.course_name);
            const en = idx ? idx.en : normalizeText(c.english_name);
            if (!zh.includes(nameQ) && !en.includes(nameQ)) return false;
        }
        if (codeQ) {
            const core = idx ? idx.code : normalizeText(c.course_code);
            const full = idx ? idx.fullCode : normalizeText(c.full_code);
            if (!core.includes(codeQ) && !full.includes(codeQ)) return false;
        }
        if (daySet.size || periodSet.size || roomQ) {
            return (c.meetings ?? []).some(m => {
                if (daySet.size && !daySet.has(m.weekday)) return false;
                if (periodSet.size && !(m.periods ?? []).some(p => periodSet.has(p))) return false;
                if (roomQ && !normalizeText(m.classroom).includes(roomQ)) return false;
                return true;
            });
        }
        return true;
    });

    return [...matched].sort((a, b) => {
        switch (f.sort) {
            case 'code_asc':
                return a.course_code.localeCompare(b.course_code) || a.id.localeCompare(b.id);
            case 'name_asc':
                return COLLATOR.compare(a.course_name, b.course_name) || a.id.localeCompare(b.id);
            case 'credits_desc':
                return (b.credits - a.credits) || a.course_key.localeCompare(b.course_key);
            case 'credits_asc':
                return (a.credits - b.credits) || a.course_key.localeCompare(b.course_key);
            default:
                return a.course_key.localeCompare(b.course_key);
        }
    });
}

function buildTimeNodes(course) {
    if (!course.meetings?.length) return [document.createTextNode(t('search.unscheduled'))];
    const frag = document.createDocumentFragment();
    course.meetings.forEach((m, idx) => {
        if (idx > 0) frag.append(document.createElement('br'));
        frag.append(document.createTextNode(meetingText(m)));
    });
    return [frag];
}

function teacherDisplay(course) {
    return course.teachers || course.main_teacher || '';
}

export function bindCourseSearch({
    canUseStudentFeatures = () => true,
    isFavorited,
    toggleFavorite,
    isCourseInTargetPlan,
    isCoursePassed = () => false,
    hasPlanConflict = () => false,
    isPlannableSemester = () => true,
    getTargetPlans,
    onSelectTargetPlan,
    onAddToPlan,
    run,
    notice,
    getSpreadsheet,
}) {
    const form = el('search-form');
    const resultsContent = el('results-content');
    const initialState = el('initial-state');
    let optionsData = null;
    let applied = null;
    let advancedSnapshot = null;
    let filteredAll = [];
    let page = 1;
    let lastChipsKey = '';
    let prefetchStarted = false;
    let activeDetailCourseId = null;
    let activeDetailCustomCtx = null;
    let activeCustomColor = 'default';
    const itemById = new Map();

    const deptNameMap = () => new Map((optionsData?.departments ?? []).map(d => [d.department_code, d.department_name]));
    const typeNameMap = () => new Map((optionsData?.types ?? []).map(tItem => [tItem.code, tItem.name]));

    function labelFor(key, value) {
        if (key === 'semesters') return termLabel(value);
        if (key === 'departments') return deptNameMap().get(value) || value;
        if (key === 'types') return courseTypeLabel({ course_type_code: value, course_type: typeNameMap().get(value) || value });
        if (key === 'days') return dayLabel(value) || value;
        if (key === 'periods') return periodLabel(value);
        if (key === 'grades') return isEn() ? `Y${value}` : `${value}年級`;
        return value;
    }

    function fillCheckOptions(containerId, name, values) {
        const container = el(containerId);
        container.replaceChildren(...values.map(val => {
            const input = node('input', { attrs: { type: 'checkbox', name, value: String(val) } });
            return node('label', { className: 'check-option' }, input, node('span', { text: labelFor(name, String(val)) }));
        }));
    }

    function populateOptions(opts) {
        optionsData = opts;
        el('query-semester').replaceChildren(...(opts.semesters ?? []).map(s => optionEl(s, termLabel(s))));
        el('query-department').replaceChildren(
            optionEl('', t('search.allDepartments')),
            ...(opts.departments ?? []).map(d => optionEl(d.department_code, `${d.department_code} ${d.department_name}`)),
        );
        fillCheckOptions('filter-types', 'types', (opts.types ?? []).map(tItem => tItem.code));
        fillCheckOptions('filter-grades', 'grades', opts.grades ?? []);
        fillCheckOptions('filter-days', 'days', opts.weekdays ?? []);
        fillCheckOptions('filter-periods', 'periods', opts.periods ?? []);
    }

    function refreshOptionLabels() {
        if (!optionsData) return;
        const current = readForm(form);
        populateOptions(optionsData);
        restoreForm(form, current);
    }

    function syncStudentOnlyControls() {
        const studentMode = canUseStudentFeatures();
        const noConflictInput = el('filter-no-conflict');
        const noConflictWrap = noConflictInput?.closest('.inline-check');
        if (noConflictWrap) noConflictWrap.hidden = !studentMode;
        if (!studentMode && noConflictInput) noConflictInput.checked = false;
    }

    function buildTitleBadges(course) {
        if (!canUseStudentFeatures()) return [];
        const badges = [];
        if (isCoursePassed(course)) {
            badges.push(node('span', { className: 'inline-badge passed', text: t('search.badgePassed') }));
        }
        if (isPlannableSemester(course.semester) && !isCourseInTargetPlan(course.semester, course.id) && hasPlanConflict(course)) {
            badges.push(node('span', { className: 'inline-badge conflict', text: t('search.badgeConflict') }));
        }
        return badges;
    }

    function buildCourseInfoNodes(course, includeTerm = false) {
        const tName = teacherDisplay(course);
        const parts = [course.department_name, course.class_group, course.course_code];
        if (tName) parts.push(tName);
        if (course.enrollment_total > 0) parts.push(t('search.people', { count: course.enrollment_total }));
        if (includeTerm) parts.push(termLabel(course.semester));

        const btn = node('button', {
            className: 'course-name',
            attrs: { type: 'button' },
            dataset: { courseDetail: course.id },
            text: courseTitleForLang(course),
        });
        const badges = buildTitleBadges(course);
        const titleRow = node('div', { className: 'course-title-row' }, btn, ...badges);
        titleRow.dataset.courseBadges = course.id;
        return [titleRow, node('span', { className: 'course-meta', text: parts.join(' · ') })];
    }

    function buildActionButtons(course) {
        if (!canUseStudentFeatures()) return [];
        const fav = isFavorited(course.id);
        const favBtn = node('button', {
            className: fav ? 'button small favorited' : 'button small',
            attrs: { type: 'button', 'aria-pressed': String(fav) },
            dataset: { courseFavorite: course.id },
            text: fav ? t('search.faved') : t('search.fav'),
        });

        if (!isPlannableSemester(course.semester)) {
            return [favBtn];
        }

        const inPlan = isCourseInTargetPlan(course.semester, course.id);
        const blocked = course.is_closed || inPlan;
        const addBtn = node('button', {
            className: 'button small',
            attrs: { type: 'button', disabled: blocked },
            dataset: { courseAdd: course.id },
            text: course.is_closed ? t('search.closed') : inPlan ? t('search.addedPlan') : t('search.addPlan'),
        });
        return [addBtn, favBtn];
    }

    function makeRemovableChip(text, key, value = '') {
        const removeBtn = node('button', {
            attrs: { type: 'button', 'aria-label': `${t('common.delete')} ${text}` },
            dataset: { removeFilter: key, removeValue: value },
        }, iconSvg('x'));
        return node('span', { className: 'chip' }, node('span', { className: 'chip-text', text }), removeBtn);
    }

    function renderAppliedChips() {
        const chipBox = el('applied-chips');
        const region = el('applied-region');
        if (!applied) {
            region.hidden = true;
            lastChipsKey = '';
            return;
        }
        const groupLabels = {
            departments: t('search.department'),
            grades: t('search.grade'),
            days: t('search.day'),
            periods: t('search.period'),
        };
        const textLabels = {
            q: t('search.courseName'),
            teacher: t('search.teacher'),
            classGroup: t('search.classGroup'),
            room: t('search.room'),
            code: t('search.code'),
        };
        const chips = [];
        const sig = [];
        for (const key of GROUPS) {
            for (const val of applied[key]) {
                const text = labelFor(key, val);
                const full = groupLabels[key] ? `${groupLabels[key]}：${text}` : text;
                sig.push(`${key}:${val}`);
                if (key === 'semesters') {
                    chips.push(node('span', { className: 'chip' }, node('span', { className: 'chip-text', text: full })));
                } else {
                    chips.push(makeRemovableChip(full, key, val));
                }
            }
        }
        for (const key of TEXT_KEYS) {
            if (applied[key]) {
                sig.push(`${key}:${applied[key]}`);
                chips.push(makeRemovableChip(`${textLabels[key]}：${applied[key]}`, key));
            }
        }
        if (applied.noConflict) {
            sig.push('noConflict:1');
            chips.push(makeRemovableChip(t('search.noConflictOnly'), 'noConflict'));
        }
        const sigKey = sig.join('|');
        region.hidden = chips.length === 0;
        if (sigKey === lastChipsKey) return;
        lastChipsKey = sigKey;
        chipBox.replaceChildren(...chips);
    }

    function syncRowStates(targetCourseId = null) {
        const studentMode = canUseStudentFeatures();
        const rows = targetCourseId
            ? resultsContent.querySelectorAll(`[data-course-row="${CSS.escape(targetCourseId)}"]`)
            : resultsContent.querySelectorAll('[data-course-row]');
        for (const row of rows) {
            const id = row.dataset.courseRow;
            const course = itemById.get(id);
            if (!course) continue;
            const badgeHost = row.querySelector(`[data-course-badges="${CSS.escape(id)}"]`);
            if (badgeHost) {
                const nameBtn = badgeHost.querySelector('[data-course-detail]');
                badgeHost.replaceChildren(...(nameBtn ? [nameBtn] : []), ...buildTitleBadges(course));
            }
            const opCell = row.querySelector('.operations, .card-actions');
            if (opCell && studentMode) {
                opCell.replaceChildren(...buildActionButtons(course));
            }
        }

        const currentSem = applied?.semesters?.[0] ?? '';
        const planSelect = el('result-plan-select');
        const targetPlans = studentMode && isPlannableSemester(currentSem) ? getTargetPlans(currentSem) : null;
        if (planSelect && targetPlans && targetPlans.selectedId && planSelect.value !== targetPlans.selectedId) {
            planSelect.value = targetPlans.selectedId;
        }
    }

    function renderResults() {
        if (!applied) return;
        syncStudentOnlyControls();
        renderAppliedChips();
        const studentMode = canUseStudentFeatures();
        const total = filteredAll.length;
        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        page = Math.min(page, totalPages);
        const start = (page - 1) * PAGE_SIZE;
        const pageItems = filteredAll.slice(start, start + PAGE_SIZE);
        const currentSem = applied.semesters[0] ?? '';

        const headingLeft = node('h2', { attrs: { id: 'result-heading', tabindex: '-1' } },
            document.createTextNode(t('search.results')),
            node('span', { className: 'result-count', text: t('search.totalCount', { total }) }),
        );

        const headingRight = node('div', { className: 'result-target' });
        if (studentMode && isPlannableSemester(currentSem)) {
            const targetPlans = getTargetPlans(currentSem);
            if (targetPlans.plans.length) {
                const planSelect = node('select', { attrs: { id: 'result-plan-select', 'aria-label': t('search.targetPlan') } });
                for (const p of targetPlans.plans) {
                    planSelect.append(optionEl(p.id, p.name, p.id === targetPlans.selectedId));
                }
                headingRight.append(node('label', { text: t('search.targetPlan') }, planSelect));
            }
        }
        const exportBtn = node('button', {
            className: 'button small',
            attrs: { id: 'export-results', type: 'button', disabled: total === 0 },
        }, iconSvg('download'), document.createTextNode(t('search.exportXls')));
        headingRight.append(exportBtn);

        const headingBar = node('div', { className: 'results-heading' }, headingLeft, headingRight);

        if (pageItems.length === 0) {
            resultsContent.replaceChildren(
                headingBar,
                node('div', { className: 'empty-state bordered' },
                    node('h3', { text: t('search.empty') }),
                ),
            );
            return;
        }

        const tbody = node('tbody');
        for (const c of pageItems) {
            const badgeClass = `type-badge type-${c.course_type_code}`;
            const rowCells = [
                node('td', { className: 'course-column' }, ...buildCourseInfoNodes(c, false)),
                node('td', { className: 'number', text: formatNumber(c.credits) }),
                node('td', {}, node('span', { className: badgeClass, text: courseTypeLabel(c) })),
                node('td', { text: termLabel(c.semester) }),
                node('td', {}, ...buildTimeNodes(c)),
            ];
            if (studentMode) {
                rowCells.push(node('td', { className: 'operations' }, ...buildActionButtons(c)));
            }
            const tr = node('tr', {}, ...rowCells);
            tr.dataset.courseRow = c.id;
            tbody.append(tr);
        }

        const headerCells = [
            node('th', { className: 'course-column', attrs: { scope: 'col' }, text: t('search.thCourse') }),
            node('th', { attrs: { scope: 'col' }, text: t('search.thCredits') }),
            node('th', { attrs: { scope: 'col' }, text: t('search.thType') }),
            node('th', { attrs: { scope: 'col' }, text: t('search.thSemester') }),
            node('th', { attrs: { scope: 'col' }, text: t('search.thTime') }),
        ];
        if (studentMode) {
            headerCells.push(node('th', { attrs: { scope: 'col' }, text: t('search.thActions') }));
        }

        const tableWrap = node('div', { className: 'result-table-wrap' },
            node('table', { className: 'course-table' },
                node('thead', {},
                    node('tr', {}, ...headerCells),
                ),
                tbody,
            ),
        );

        const cardsWrap = node('div', { className: 'result-cards' },
            ...pageItems.map(c => {
                const cardParts = [
                    ...buildCourseInfoNodes(c, true),
                    node('p', { text: `${formatNumber(c.credits)} ${t('schedule.creditUnit')} · ${courseTypeLabel(c)}` }),
                    node('p', {}, ...buildTimeNodes(c)),
                ];
                if (studentMode) {
                    cardParts.push(node('div', { className: 'card-actions' }, ...buildActionButtons(c)));
                }
                const card = node('article', { className: 'course-card' }, ...cardParts);
                card.dataset.courseRow = c.id;
                return card;
            }),
        );

        const pager = node('div', { className: 'results-pager' },
            node('span', {
                text: t('search.pager', {
                    start: start + 1,
                    end: Math.min(start + PAGE_SIZE, total),
                    total,
                    page,
                    totalPages,
                }),
            }),
            node('div', {},
                node('button', {
                    className: 'button small',
                    attrs: { type: 'button', disabled: page <= 1 },
                    dataset: { resultPage: page - 1 },
                    text: t('common.prev'),
                }),
                node('button', {
                    className: 'button small',
                    attrs: { type: 'button', disabled: page >= totalPages },
                    dataset: { resultPage: page + 1 },
                    text: t('common.next'),
                }),
            ),
        );

        resultsContent.replaceChildren(headingBar, tableWrap, cardsWrap, pager);
    }

    function renderDetailBody(course) {
        const enrollText = Number(course.enrollment_total ?? 0) > 0
            ? (isEn()
                ? `${course.enrollment_total} (M ${course.enrollment_male ?? 0} / F ${course.enrollment_female ?? 0})`
                : `${course.enrollment_total} 人（男 ${course.enrollment_male ?? 0}／女 ${course.enrollment_female ?? 0}）`)
            : '0';
        const facts = [
            [t('detail.semester'), termLabel(course.semester)],
            [t('detail.serial'), course.source_serial || '—'],
            [t('detail.fullCode'), course.full_code],
            [t('detail.coreCode'), `${course.course_code}${course.section ? ` (${course.section})` : ''}`],
            [t('detail.creditsHours'), `${formatNumber(course.credits)} / ${formatNumber(course.hours)}`],
            [t('detail.type'), `${courseTypeLabel(course)} (${course.course_type_code})`],
            [t('detail.deptGroup'), `${course.department_code} ${course.department_name}／${course.class_group}`],
            [t('detail.grade'), `${course.grade}`],
            [t('detail.mainTeacher'), course.main_teacher || '—'],
            [t('detail.teachers'), course.teachers || course.main_teacher || '—'],
            [t('detail.enrollment'), enrollText],
            [t('detail.status'), course.is_closed ? t('search.closed') : t('search.open')],
        ];
        const dl = node('dl', { className: 'facts' },
            ...facts.map(([k, v]) => node('div', { className: 'fact' }, node('dt', { text: k }), node('dd', { text: v }))),
        );

        const parts = [
            node('h2', { className: 'detail-title', attrs: { id: 'detail-title' }, text: course.course_name }),
            node('p', { className: 'english-title', text: course.english_name || '' }),
            dl,
            node('h3', { text: t('detail.meetings') }),
            node('p', { className: 'course-meeting' }, ...buildTimeNodes(course)),
            node('h3', { text: t('detail.remarks') }),
            node('p', { className: 'detail-summary', text: course.remarks || t('detail.noRemarks') }),
        ];

        const hasLoadedFull = course.chinese_summary !== undefined;
        if (!hasLoadedFull) {
            parts.push(node('p', { className: 'muted', text: t('detail.loadingSummary') }));
        } else {
            parts.push(
                node('h3', { text: t('detail.zhSummary') }),
                node('p', { className: 'detail-summary', text: course.chinese_summary || t('detail.noZhSummary') }),
                node('h3', { text: t('detail.enSummary') }),
                node('p', { className: 'detail-summary', text: course.english_summary || t('detail.noEnSummary') }),
                node('details', { className: 'detail-old-codes' },
                    node('summary', { text: t('detail.oldCodes') }),
                    node('dl', { className: 'facts' },
                        ...[
                            [t('detail.oldMainTeacher'), course.old_main_teacher_code || '—'],
                            [t('detail.oldTeachers'), course.old_teacher_codes || '—'],
                            [t('detail.oldSubject'), course.old_subject_code || '—'],
                            [t('detail.oldScheduleCode'), course.old_schedule_code || '—'],
                            [t('detail.oldScheduleName'), course.old_schedule_name || '—'],
                        ].map(([k, v]) => node('div', { className: 'fact' }, node('dt', { text: k }), node('dd', { text: v }))),
                    ),
                ),
            );
        }

        el('detail-content').replaceChildren(...parts);
    }

    function bindDetailPlanCustomSection(customCtx) {
        const box = el('detail-plan-custom');
        if (!box) return;
        activeDetailCustomCtx = customCtx;
        if (!customCtx) {
            box.hidden = true;
            return;
        }
        activeCustomColor = customCtx.colorKey || 'default';
        el('detail-plan-note').value = customCtx.note || '';
        const pick = key => {
            activeCustomColor = key;
            renderSwatchButtons(el('detail-plan-swatches'), activeCustomColor, pick);
        };
        renderSwatchButtons(el('detail-plan-swatches'), activeCustomColor, pick);
        box.hidden = false;
    }

    el('detail-plan-save')?.addEventListener('click', () => {
        if (!activeDetailCustomCtx?.onSaveMeta) return;
        void run(async () => {
            const note = el('detail-plan-note').value.trim();
            await activeDetailCustomCtx.onSaveMeta({ color_key: activeCustomColor, note });
            activeDetailCustomCtx.colorKey = activeCustomColor;
            activeDetailCustomCtx.note = note;
        });
    });

    function openDetail(course, planCustomCtx = null) {
        const cachedDetail = course.chinese_summary === undefined
            ? getCachedCourseDetail(course.id, course.semester)
            : null;
        const enriched = cachedDetail ? { ...course, ...cachedDetail } : course;
        itemById.set(enriched.id, enriched);
        activeDetailCourseId = enriched.id;
        bindDetailPlanCustomSection(planCustomCtx);
        renderDetailBody(enriched);
        const detailActions = el('detail-actions');
        if (detailActions) {
            const buttons = planCustomCtx ? [] : buildActionButtons(enriched);
            detailActions.hidden = buttons.length === 0;
            detailActions.replaceChildren(...buttons);
        }
        el('detail-error').hidden = true;
        openDialog('detail-dialog');

        if (enriched.chinese_summary === undefined) {
            const applyResolved = full => {
                if (!full) return;
                const merged = { ...enriched, ...full };
                itemById.set(merged.id, merged);
                const idx = filteredAll.findIndex(item => item.id === merged.id);
                if (idx >= 0) filteredAll[idx] = merged;
                if (activeDetailCourseId === merged.id && el('detail-dialog')?.open) {
                    renderDetailBody(merged);
                }
            };
            const rev = optionsData?.catalogRevision ?? null;
            const bulkPromise = enriched.semester
                ? fetchSemesterDetailsMap(enriched.semester, rev).then(map => map.get(enriched.id) ?? null)
                : Promise.resolve(null);
            const singlePromise = fetchCourseDetail(enriched.id, enriched.semester);
            void Promise.any([
                bulkPromise.then(d => (d ? d : Promise.reject(new Error('empty')))),
                singlePromise.then(d => (d ? d : Promise.reject(new Error('empty')))),
            ]).then(applyResolved).catch(() => {
                if (activeDetailCourseId === enriched.id && el('detail-dialog')?.open) {
                    renderDetailBody({ ...enriched, chinese_summary: '', english_summary: '' });
                }
            });
        }
    }

    function updateDirty() {
        el('filter-dirty').hidden = !applied || JSON.stringify(readForm(form)) === JSON.stringify(applied);
    }

    function toggleAdvanced(open, snapshot = false) {
        if (snapshot && open) advancedSnapshot = readForm(form);
        if (snapshot && !open && advancedSnapshot) restoreForm(form, advancedSnapshot);
        el('advanced-panel').hidden = !open;
        el('advanced-toggle').setAttribute('aria-expanded', String(open));
        updateDirty();
    }

    function scheduleRecentSemestersPrefetch() {
        if (prefetchStarted || !optionsData?.semesters?.length) return;
        prefetchStarted = true;
        void prefetchAllSemesters(optionsData.semesters, optionsData.catalogRevision).catch(() => undefined);
    }

    async function executeSearch(nextPage = 1, { closeAdvanced = true } = {}) {
        applied = readForm(form);
        if (!canUseStudentFeatures()) applied.noConflict = false;
        if (closeAdvanced) toggleAdvanced(false);
        updateDirty();
        const semester = applied.semesters[0] ?? '';
        let semesterCourses = getCachedSemesterBundle(semester, optionsData?.catalogRevision);
        if (!semesterCourses) {
            semesterCourses = await fetchSemesterBundle(semester, optionsData?.catalogRevision);
        }
        for (const c of semesterCourses) itemById.set(c.id, c);
        filteredAll = filterCoursesLocally(semesterCourses, applied, c => canUseStudentFeatures() && hasPlanConflict(c));
        page = nextPage;
        initialState.hidden = true;
        renderResults();
        scheduleRecentSemestersPrefetch();
    }

    async function handleCourseAction(button) {
        const { courseDetail, courseAdd, courseFavorite } = button.dataset;
        const id = courseDetail ?? courseAdd ?? courseFavorite;
        let course = itemById.get(id);
        if (!course && courseDetail) course = await fetchCourseDetail(id);
        if (!course) return;

        if (courseDetail) {
            openDetail(course);
            return;
        }
        if (!canUseStudentFeatures()) return;

        const detail = el('detail-dialog');
        try {
            if (courseFavorite) {
                const added = await toggleFavorite(course.id);
                syncRowStates(course.id);
                if (detail.open) el('detail-actions').replaceChildren(...buildActionButtons(course));
                notice(added ? t('search.favAdded') : t('search.favRemoved'));
                return;
            }
            if (courseAdd) {
                button.disabled = true;
                button.textContent = t('search.adding');
                await onAddToPlan(course);
                syncRowStates();
                if (detail.open) detail.close();
            }
        } catch (error) {
            syncRowStates();
            if (!detail.open) throw error;
            el('detail-error').textContent = error.message;
            el('detail-error').hidden = false;
        }
    }

    form.addEventListener('submit', event => {
        event.preventDefault();
        void run(() => executeSearch(1));
    });
    form.addEventListener('input', event => {
        if (event.target.tagName === 'SELECT') return;
        const sem = el('query-semester')?.value ?? '';
        if (applied && sem && getCachedSemesterBundle(sem, optionsData?.catalogRevision)) {
            void executeSearch(1, { closeAdvanced: false });
        } else {
            updateDirty();
        }
    });
    el('advanced-panel')?.addEventListener('change', event => {
        if (event.target.type === 'checkbox') {
            const sem = el('query-semester')?.value ?? '';
            if (applied && sem && getCachedSemesterBundle(sem, optionsData?.catalogRevision)) {
                void executeSearch(1, { closeAdvanced: false });
            }
        }
    });
    el('query-semester').addEventListener('change', () => void run(() => executeSearch(1, { closeAdvanced: el('advanced-panel').hidden })));
    el('query-department').addEventListener('change', () => void run(() => executeSearch(1, { closeAdvanced: el('advanced-panel').hidden })));
    el('sort-select')?.addEventListener('change', () => {
        if (applied) void run(() => executeSearch(1, { closeAdvanced: el('advanced-panel').hidden }));
    });
    el('filter-no-conflict')?.addEventListener('change', () => {
        if (applied) void run(() => executeSearch(1, { closeAdvanced: el('advanced-panel').hidden }));
    });
    el('advanced-toggle').addEventListener('click', () => toggleAdvanced(el('advanced-panel').hidden, true));
    el('cancel-advanced').addEventListener('click', () => {
        toggleAdvanced(false, true);
        el('advanced-toggle').focus();
    });
    el('clear-advanced').addEventListener('click', () => {
        const { semesters, departments, q, sort, noConflict } = readForm(form);
        restoreForm(form, { semesters, departments, q, sort, noConflict });
        void run(() => executeSearch(1));
    });
    el('clear-all-search')?.addEventListener('click', () => {
        const firstSem = optionsData?.semesters?.[0] ?? '';
        restoreForm(form, { semesters: firstSem ? [firstSem] : [], sort: 'default', noConflict: false });
        void run(() => executeSearch(1));
    });
    el('applied-chips')?.addEventListener('click', event => {
        const btn = event.target.closest('[data-remove-filter]');
        if (!btn) return;
        const { removeFilter: key, removeValue: val } = btn.dataset;
        const current = readForm(form);
        if (key === 'noConflict') {
            current.noConflict = false;
        } else if (Array.isArray(current[key])) {
            current[key] = current[key].filter(item => item !== val);
        } else {
            current[key] = '';
        }
        restoreForm(form, current);
        void run(() => executeSearch(1, { closeAdvanced: false }));
    });

    resultsContent.addEventListener('change', event => {
        if (event.target.id === 'result-plan-select') {
            void run(() => onSelectTargetPlan(event.target.value));
        }
    });
    resultsContent.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.id === 'export-results') {
            void run(async () => {
                const semester = applied.semesters[0] ?? '';
                const [spreadsheet, fullMap] = await Promise.all([
                    getSpreadsheet(),
                    fetchSemesterFullDetailsMap(semester, optionsData?.catalogRevision).catch(() => new Map()),
                ]);
                const enriched = filteredAll.map(c => fullMap.get(c.id) ?? c);
                const bytes = createCatalogXls({ courses: enriched, spreadsheet });
                downloadFile(bytes, `${semester || 'all'}-${isEn() ? 'courses' : '課程查詢'}.xls`);
                notice(t('search.exportedXls', { count: enriched.length }));
            });
            return;
        }
        if (button.dataset.resultPage !== undefined) {
            page = Number(button.dataset.resultPage);
            renderResults();
            el('result-heading')?.focus();
        }
    });
    el('search-page').addEventListener('click', event => {
        const button = event.target.closest('[data-course-detail], [data-course-add], [data-course-favorite]');
        if (button && !button.disabled) void run(() => handleCourseAction(button));
    });
    el('detail-actions').addEventListener('click', event => {
        const button = event.target.closest('[data-course-add], [data-course-favorite]');
        if (button && !button.disabled) void run(() => handleCourseAction(button));
    });

    async function init() {
        syncStudentOnlyControls();
        const staleOpts = getCachedCatalogOptions({ allowStale: true });
        if (staleOpts?.semesters?.length && getCachedSemesterBundle(staleOpts.semesters[0], staleOpts.catalogRevision)) {
            if (!optionsData || optionsData.catalogRevision !== staleOpts.catalogRevision) {
                populateOptions(staleOpts);
                el('search-fields').disabled = false;
            }
            if (!applied) {
                await executeSearch(1, { closeAdvanced: false });
            } else {
                syncRowStates();
            }
            void fetchCatalogOptions(undefined, { includeLatestBundle: true }).then(freshOpts => {
                if (!freshOpts?.semesters?.length) return;
                if (freshOpts.catalogRevision !== optionsData?.catalogRevision) {
                    populateOptions(freshOpts);
                    void executeSearch(1, { closeAdvanced: false });
                }
                void prefetchAllSemesters(freshOpts.semesters, freshOpts.catalogRevision).catch(() => undefined);
            }).catch(() => undefined);
            return;
        }
        const opts = await fetchCatalogOptions(undefined, { includeLatestBundle: true });
        if (!optionsData || optionsData.catalogRevision !== opts.catalogRevision) {
            populateOptions(opts);
            el('search-fields').disabled = false;
        } else if (applied) {
            syncRowStates();
            return;
        }
        if (opts.semesters?.length) {
            await executeSearch(1);
        } else {
            initialState.hidden = false;
            initialState.textContent = t('search.noSemesters');
        }
    }

    function refreshLanguage() {
        lastChipsKey = '';
        refreshOptionLabels();
        renderResults();
        if (el('detail-dialog')?.open && activeDetailCourseId) {
            const c = itemById.get(activeDetailCourseId);
            if (c) {
                renderDetailBody(c);
                const detailActions = el('detail-actions');
                if (detailActions) {
                    const buttons = activeDetailCustomCtx ? [] : buildActionButtons(c);
                    detailActions.hidden = buttons.length === 0;
                    detailActions.replaceChildren(...buttons);
                }
                if (activeDetailCustomCtx) {
                    const pick = key => {
                        activeCustomColor = key;
                        renderSwatchButtons(el('detail-plan-swatches'), activeCustomColor, pick);
                    };
                    renderSwatchButtons(el('detail-plan-swatches'), activeCustomColor, pick);
                }
            }
        }
    }

    function resetCache() {
        optionsData = null;
        applied = null;
        filteredAll = [];
        lastChipsKey = '';
        prefetchStarted = false;
        activeDetailCourseId = null;
        activeDetailCustomCtx = null;
        itemById.clear();
        resultsContent.replaceChildren();
        el('detail-content')?.replaceChildren();
        const customBox = el('detail-plan-custom');
        if (customBox) customBox.hidden = true;
        const detailActions = el('detail-actions');
        if (detailActions) {
            detailActions.replaceChildren();
            detailActions.hidden = true;
        }
        const detailDialog = el('detail-dialog');
        if (detailDialog?.open) detailDialog.close();
        syncStudentOnlyControls();
    }

    return {
        init,
        render: renderResults,
        refreshLanguage,
        syncRowStates,
        openDetail,
        resetCache,
        getOptions: () => optionsData,
    };
}
