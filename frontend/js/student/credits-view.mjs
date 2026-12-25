import { mapTypeCodeToClassification, normalizeText } from '../core/course-schema.mjs';
import { el, formatNumber, node, termLabel } from '../core/dom.mjs';
import { courseTitleForLang, getLang, isEn, t } from '../core/i18n.mjs';
import { evaluateSemesterCreditLimit } from '../core/schedule-logic.mjs';
import { fetchGraduationProgress } from '../services/student-service.mjs';

const CATEGORY_LABELS_ZH = Object.freeze({
    general_required: '通識必修',
    university_mandatory: '校訂必修',
    department_mandatory: '系訂必修',
    major_required: '專業必修',
    general_elective: '通識選修',
    major_elective: '專業選修',
    other: '操行／其他',
});

const CATEGORY_LABELS_EN = Object.freeze({
    general_required: 'General Req.',
    university_mandatory: 'University Req.',
    department_mandatory: 'Dept. Req.',
    major_required: 'Major Req.',
    general_elective: 'General Elec.',
    major_elective: 'Major Elec.',
    other: 'Other',
});

function categoryLabel(key) {
    return (isEn() ? CATEGORY_LABELS_EN[key] : CATEGORY_LABELS_ZH[key]) ?? key;
}

function countStatusInfo(status) {
    if (status === 'counted') return { text: isEn() ? 'Counted' : '採計', cls: 'counted' };
    if (status === 'excluded_retake') return { text: isEn() ? 'Retake' : '重修未重複計', cls: 'excluded_retake' };
    return { text: isEn() ? 'Failed' : '未通過', cls: 'excluded_failed' };
}

function round2(n) {
    return Math.round(n * 100) / 100;
}

function calcPercent(earned, required) {
    if (!required || required <= 0) return 100;
    return Math.min(100, Math.round((earned / required) * 1000) / 10);
}

export function simulateProgressWithPlan(progressData, plannedCourses = []) {
    const baseSummary = progressData.summary;
    const passedKeys = new Set();
    for (const r of progressData.records ?? []) {
        if (r.status === 'passed') {
            passedKeys.add(normalizeText(r.course_code));
            passedKeys.add(normalizeText(r.course_name));
        }
    }

    let addedMand = 0;
    let addedElec = 0;
    const countedPlanned = [];
    for (const c of plannedCourses) {
        if (c.is_closed || c.is_archived) continue;
        const codeKey = normalizeText(c.course_code);
        const nameKey = normalizeText(c.course_name);
        if (passedKeys.has(codeKey) || passedKeys.has(nameKey)) continue;
        passedKeys.add(codeKey);
        passedKeys.add(nameKey);

        const credits = Number(c.credits ?? 0);
        if (!Number.isFinite(credits) || credits <= 0) continue;
        const { courseType } = mapTypeCodeToClassification(c.course_type_code);
        if (courseType === 'required') addedMand += credits;
        else addedElec += credits;
        countedPlanned.push(c);
    }

    const earned_mandatory = round2(baseSummary.earned_mandatory + addedMand);
    const earned_elective = round2(baseSummary.earned_elective + addedElec);
    const earned_total = round2(baseSummary.earned_total + addedMand + addedElec);
    const hasReq = progressData.hasRequirement;

    return {
        addedTotal: round2(addedMand + addedElec),
        addedCoursesCount: countedPlanned.length,
        summary: {
            ...baseSummary,
            earned_total,
            earned_mandatory,
            earned_elective,
            remaining_total: hasReq ? round2(Math.max(0, baseSummary.required_total - earned_total)) : null,
            remaining_mandatory: hasReq ? round2(Math.max(0, baseSummary.required_mandatory - earned_mandatory)) : null,
            remaining_elective: hasReq ? round2(Math.max(0, baseSummary.required_elective - earned_elective)) : null,
            progress_percent: hasReq ? calcPercent(earned_total, baseSummary.required_total) : null,
            mandatory_percent: hasReq ? calcPercent(earned_mandatory, baseSummary.required_mandatory) : null,
            elective_percent: hasReq ? calcPercent(earned_elective, baseSummary.required_elective) : null,
        },
    };
}

function buildStatCard(key, title, earned, required, remaining, percent) {
    const hasGoal = required !== null && required !== undefined;
    const pctText = hasGoal ? `${formatNumber(percent)}%` : t('credits.noGoal');
    const progressEl = node('progress', {
        className: 'credit-progress',
        attrs: {
            value: hasGoal ? Math.min(earned, required) : 0,
            max: hasGoal && required > 0 ? required : 100,
        },
    });
    const earnedEl = node('strong', { text: formatNumber(earned) });
    const remainingEl = node('span', { text: hasGoal ? t('credits.remaining', { n: formatNumber(remaining) }) : t('credits.noGoal') });
    const pctEl = node('strong', { text: pctText });
    const card = node('article', { className: 'credit-stat-card', dataset: { statCard: key } },
        node('h3', { text: title }),
        node('div', { className: 'credit-stat-numbers' },
            earnedEl,
            node('span', { text: hasGoal ? `/ ${formatNumber(required)} ${t('schedule.creditUnit')}` : t('schedule.creditUnit') }),
        ),
        progressEl,
        node('div', { className: 'credit-stat-meta' }, remainingEl, pctEl),
    );
    card._refs = { earnedEl, progressEl, remainingEl, pctEl, required };
    return card;
}

function updateStatCardInPlace(card, earned, required, remaining, percent) {
    if (!card?._refs) return;
    const { earnedEl, progressEl, remainingEl, pctEl } = card._refs;
    const hasGoal = required !== null && required !== undefined;
    earnedEl.textContent = formatNumber(earned);
    progressEl.value = hasGoal ? Math.min(earned, required) : 0;
    progressEl.max = hasGoal && required > 0 ? required : 100;
    remainingEl.textContent = hasGoal ? t('credits.remaining', { n: formatNumber(remaining) }) : t('credits.noGoal');
    pctEl.textContent = hasGoal ? `${formatNumber(percent)}%` : t('credits.noGoal');
}

function computeBarRects(summary, hasRequirement) {
    const totalGoal = hasRequirement && summary.required_total > 0
        ? summary.required_total
        : Math.max(summary.earned_total, 1);
    const mandPct = Math.min(100, (summary.earned_mandatory / totalGoal) * 100);
    const elecPct = Math.min(100 - mandPct, (summary.earned_elective / totalGoal) * 100);
    return { mandPct, elecPct };
}

function buildBreakdownChart(summary, hasRequirement, animateEnter) {
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const { mandPct, elecPct } = computeBarRects(summary, hasRequirement);

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', animateEnter ? 'credit-chart-svg animate-enter' : 'credit-chart-svg');
    svg.setAttribute('viewBox', '0 0 100 10');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', isEn() ? 'Required vs Elective credits chart' : '必修與選修學分組成圖表');

    const rectMand = document.createElementNS(SVG_NS, 'rect');
    rectMand.setAttribute('class', 'bar-mandatory');
    rectMand.setAttribute('x', '0');
    rectMand.setAttribute('y', '0');
    rectMand.setAttribute('width', mandPct.toFixed(2));
    rectMand.setAttribute('height', '10');

    const rectElec = document.createElementNS(SVG_NS, 'rect');
    rectElec.setAttribute('class', 'bar-elective');
    rectElec.setAttribute('x', mandPct.toFixed(2));
    rectElec.setAttribute('y', '0');
    rectElec.setAttribute('width', elecPct.toFixed(2));
    rectElec.setAttribute('height', '10');

    svg.append(rectMand, rectElec);

    const mandLegendText = document.createTextNode(`${isEn() ? 'Required' : '必修'}：${formatNumber(summary.earned_mandatory)} ${t('schedule.creditUnit')}`);
    const elecLegendText = document.createTextNode(`${isEn() ? 'Elective' : '選修'}：${formatNumber(summary.earned_elective)} ${t('schedule.creditUnit')}`);
    const remLegendText = document.createTextNode(hasRequirement ? t('credits.remaining', { n: formatNumber(summary.remaining_total) }) : t('credits.noGoal'));

    const legend = node('div', { className: 'credit-chart-legend' },
        node('span', {}, node('span', { className: 'legend-dot mandatory' }), mandLegendText),
        node('span', {}, node('span', { className: 'legend-dot elective' }), elecLegendText),
        node('span', {}, node('span', { className: 'legend-dot remaining' }), remLegendText),
    );

    const wrap = node('div', { className: 'credit-chart-wrap' }, svg, legend);
    wrap._refs = { svg, rectMand, rectElec, mandLegendText, elecLegendText, remLegendText };
    return wrap;
}

function summarizeBySemester(records) {
    const groups = new Map();
    for (const r of records) {
        const entry = groups.get(r.semester) ?? { semester: r.semester, credits: 0, weightedSum: 0, weightCredits: 0 };
        if (r.counting_status === 'counted') {
            entry.credits += r.numeric_credits;
            const score = Number(r.grade);
            if (r.numeric_credits > 0 && Number.isFinite(score)) {
                entry.weightedSum += score * r.numeric_credits;
                entry.weightCredits += r.numeric_credits;
            }
        }
        groups.set(r.semester, entry);
    }
    return [...groups.values()].sort((a, b) => a.semester.localeCompare(b.semester));
}

function buildLimitAlertNodes(simulatePlan, planned) {
    if (!simulatePlan || !planned.length) return [];
    const limit = evaluateSemesterCreditLimit(planned);
    if (limit.status === 'under') {
        return [node('p', {
            className: 'notice pending',
            attrs: { role: 'alert' },
            text: t('credits.underMin', { credits: formatNumber(limit.credits) }),
        })];
    }
    if (limit.status === 'over') {
        return [node('p', {
            className: 'notice danger',
            attrs: { role: 'alert' },
            text: t('credits.overMax', { credits: formatNumber(limit.credits) }),
        })];
    }
    return [];
}

export function bindCreditsView({ getPlannedCourses = () => [] } = {}) {
    let progressData = null;
    let simulatePlan = false;
    let lastLoadedAt = 0;
    let lastDataSig = '';
    let passedCodeSet = new Set();
    let passedNameSet = new Set();
    let mountedRefs = null;

    function rebuildPassedSets() {
        const codes = new Set();
        const names = new Set();
        for (const r of progressData?.records ?? []) {
            if (r.status === 'passed') {
                codes.add(normalizeText(r.course_code));
                names.add(normalizeText(r.course_name));
            }
        }
        passedCodeSet = codes;
        passedNameSet = names;
    }

    function isCoursePassed(course) {
        if (!passedCodeSet.size && !passedNameSet.size) return false;
        return passedCodeSet.has(normalizeText(course.course_code))
            || passedNameSet.has(normalizeText(course.course_name));
    }

    function computeDataSig(planned) {
        return JSON.stringify({
            lang: getLang(),
            profile: progressData.profile,
            hasReq: progressData.hasRequirement,
            summary: progressData.summary,
            records: progressData.records?.length ?? 0,
            planned: planned.map(c => c.id),
        });
    }

    function updateSimulationInPlace({ preserveEnter = false } = {}) {
        const container = el('credits-dashboard');
        if (!container || !progressData || !mountedRefs) return false;
        const planned = getPlannedCourses();
        lastDataSig = computeDataSig(planned);
        const sim = simulatePlan ? simulateProgressWithPlan(progressData, planned) : null;
        const summary = sim ? sim.summary : progressData.summary;
        const hasRequirement = progressData.hasRequirement;
        const limit = evaluateSemesterCreditLimit(planned);

        if (mountedRefs.simBar) {
            mountedRefs.simBar.hidden = planned.length === 0;
        }
        if (mountedRefs.simLabel) {
            mountedRefs.simLabel.textContent = t('credits.simToggle', {
                count: planned.length,
                credits: formatNumber(limit.credits),
            });
        }
        if (mountedRefs.simAlerts) {
            const alertNodes = buildLimitAlertNodes(simulatePlan, planned);
            mountedRefs.simAlerts.hidden = alertNodes.length === 0;
            mountedRefs.simAlerts.replaceChildren(...alertNodes);
        }

        updateStatCardInPlace(mountedRefs.totalCard, summary.earned_total, summary.required_total, summary.remaining_total, summary.progress_percent);
        updateStatCardInPlace(mountedRefs.mandCard, summary.earned_mandatory, summary.required_mandatory, summary.remaining_mandatory, summary.mandatory_percent);
        updateStatCardInPlace(mountedRefs.elecCard, summary.earned_elective, summary.required_elective, summary.remaining_elective, summary.elective_percent);

        const chartRefs = mountedRefs.chartWrap?._refs;
        if (chartRefs) {
            if (!preserveEnter) {
                chartRefs.svg.classList.remove('animate-enter');
            }
            const { mandPct, elecPct } = computeBarRects(summary, hasRequirement);
            chartRefs.rectMand.setAttribute('width', mandPct.toFixed(2));
            chartRefs.rectElec.setAttribute('x', mandPct.toFixed(2));
            chartRefs.rectElec.setAttribute('width', elecPct.toFixed(2));
            chartRefs.mandLegendText.textContent = `${isEn() ? 'Required' : '必修'}：${formatNumber(summary.earned_mandatory)} ${t('schedule.creditUnit')}`;
            chartRefs.elecLegendText.textContent = `${isEn() ? 'Elective' : '選修'}：${formatNumber(summary.earned_elective)} ${t('schedule.creditUnit')}`;
            chartRefs.remLegendText.textContent = hasRequirement ? t('credits.remaining', { n: formatNumber(summary.remaining_total) }) : t('credits.noGoal');
        }
        if (mountedRefs.simPill) {
            if (sim && sim.addedTotal > 0) {
                mountedRefs.simPill.textContent = t('credits.simAdded', {
                    added: formatNumber(sim.addedTotal),
                    count: sim.addedCoursesCount,
                });
                mountedRefs.simPill.hidden = false;
            } else {
                mountedRefs.simPill.hidden = true;
            }
        }
        return true;
    }

    function render({ force = false } = {}) {
        const container = el('credits-dashboard');
        if (!container || !progressData) return;

        const planned = getPlannedCourses();
        const dataSig = computeDataSig(planned);
        const alreadyMounted = Boolean(container.firstElementChild && mountedRefs);
        if (!force && alreadyMounted && dataSig === lastDataSig) {
            return;
        }
        lastDataSig = dataSig;

        const sim = simulatePlan ? simulateProgressWithPlan(progressData, planned) : null;
        const summary = sim ? sim.summary : progressData.summary;
        const { profile, hasRequirement, records } = progressData;
        const limit = evaluateSemesterCreditLimit(planned);

        const deptText = profile.department_name
            ? `${profile.department_code} ${profile.department_name}`
            : (isEn() ? 'Dept. unset' : '系所未設定');
        const yearText = profile.admission_year ? `${profile.admission_year}` : (isEn() ? 'Year unset' : '入學年度未設定');

        const headerStrip = node('div', { className: 'notice credit-disclaimer' },
            node('strong', { text: `${deptText} · ${yearText}` }),
            node('span', { text: t('credits.disclaimer') }),
        );

        const blocks = [headerStrip];
        if (!hasRequirement) {
            blocks.push(node('p', {
                className: 'notice pending',
                text: profile.department_name && profile.admission_year
                    ? t('credits.noReq', { dept: deptText, year: yearText })
                    : t('credits.profileMissing'),
            }));
        }

        const simToggle = node('input', {
            attrs: { type: 'checkbox', id: 'credits-simulate-plan', checked: simulatePlan },
            on: {
                change: event => {
                    simulatePlan = event.currentTarget.checked;
                    if (!updateSimulationInPlace()) render({ force: true });
                },
            },
        });
        const simLabel = node('span', {
            text: t('credits.simToggle', {
                count: planned.length,
                credits: formatNumber(limit.credits),
            }),
        });
        const simPill = node('span', {
            className: 'status-pill counted',
            attrs: { hidden: !(sim && sim.addedTotal > 0) },
            text: sim && sim.addedTotal > 0 ? t('credits.simAdded', {
                added: formatNumber(sim.addedTotal),
                count: sim.addedCoursesCount,
            }) : '',
        });
        const simBar = node('div', { className: 'credit-simulate-bar', attrs: { hidden: planned.length === 0 } },
            node('label', { className: 'check-option' }, simToggle, simLabel),
            simPill,
        );
        blocks.push(simBar);

        const alertNodes = buildLimitAlertNodes(simulatePlan, planned);
        const simAlerts = node('div', {
            className: 'credit-sim-alerts',
            attrs: { id: 'credit-sim-alerts', hidden: alertNodes.length === 0 },
        }, ...alertNodes);
        blocks.push(simAlerts);

        const totalCard = buildStatCard('total', t('credits.cardTotal'), summary.earned_total, summary.required_total, summary.remaining_total, summary.progress_percent);
        const mandCard = buildStatCard('mand', t('credits.cardMand'), summary.earned_mandatory, summary.required_mandatory, summary.remaining_mandatory, summary.mandatory_percent);
        const elecCard = buildStatCard('elec', t('credits.cardElec'), summary.earned_elective, summary.required_elective, summary.remaining_elective, summary.elective_percent);
        blocks.push(node('div', { className: 'credit-cards-grid' }, totalCard, mandCard, elecCard));

        const chartWrap = buildBreakdownChart(summary, hasRequirement, !alreadyMounted);
        blocks.push(chartWrap);

        const semesterSummaries = summarizeBySemester(records);
        if (semesterSummaries.length) {
            blocks.push(node('div', { className: 'credit-panel' },
                node('h2', { text: t('credits.semSummaryTitle') }),
                node('div', { className: 'demo-table-wrap' },
                    node('table', { className: 'demo-table' },
                        node('thead', {},
                            node('tr', {},
                                node('th', { attrs: { scope: 'col' }, text: t('detail.semester') }),
                                node('th', { attrs: { scope: 'col' }, text: t('search.thCredits') }),
                                node('th', { attrs: { scope: 'col' }, text: t('credits.avgCol') }),
                            ),
                        ),
                        node('tbody', {}, ...semesterSummaries.map(s => {
                            const avg = s.weightCredits > 0 ? (s.weightedSum / s.weightCredits).toFixed(2) : '—';
                            return node('tr', {},
                                node('td', { text: termLabel(s.semester) }),
                                node('td', { text: formatNumber(s.credits) }),
                                node('td', { text: avg }),
                            );
                        })),
                    ),
                ),
            ));
        }

        const officialRows = records.length
            ? records.map(r => {
                const countInfo = countStatusInfo(r.counting_status);
                const statusInfo = r.status === 'passed'
                    ? { text: isEn() ? 'Passed' : '通過', cls: 'passed' }
                    : { text: isEn() ? 'Failed' : '未通過', cls: 'failed' };
                const typeText = r.course_type === 'required' ? (isEn() ? 'Required' : '必修') : (isEn() ? 'Elective' : '選修');
                return node('tr', {},
                    node('td', { text: termLabel(r.semester) }),
                    node('td', {}, node('strong', { text: courseTitleForLang(r) }), node('span', { className: 'course-meta', text: r.course_code })),
                    node('td', { text: `${typeText} · ${categoryLabel(r.course_category)}` }),
                    node('td', { text: formatNumber(r.numeric_credits) }),
                    node('td', { text: r.grade || '—' }),
                    node('td', {}, node('span', { className: `status-pill ${statusInfo.cls}`, text: statusInfo.text })),
                    node('td', {}, node('span', { className: `status-pill ${countInfo.cls}`, text: countInfo.text })),
                );
            })
            : [node('tr', {}, node('td', { attrs: { colspan: '7' }, text: isEn() ? 'No official records.' : '尚無歷年修課紀錄。' }))];

        blocks.push(node('div', { className: 'credit-panel' },
            node('h2', { text: t('credits.historyTitle', { count: records.length }) }),
            node('div', { className: 'demo-table-wrap' },
                node('table', { className: 'demo-table' },
                    node('thead', {},
                        node('tr', {},
                            node('th', { attrs: { scope: 'col' }, text: t('detail.semester') }),
                            node('th', { attrs: { scope: 'col' }, text: isEn() ? 'Course / Code' : '課程名稱／代碼' }),
                            node('th', { attrs: { scope: 'col' }, text: isEn() ? 'Type / Category' : '修別／分類' }),
                            node('th', { attrs: { scope: 'col' }, text: t('search.thCredits') }),
                            node('th', { attrs: { scope: 'col' }, text: isEn() ? 'Grade' : '成績' }),
                            node('th', { attrs: { scope: 'col' }, text: t('detail.status') }),
                            node('th', { attrs: { scope: 'col' }, text: isEn() ? 'Counted' : '採計' }),
                        ),
                    ),
                    node('tbody', {}, ...officialRows),
                ),
            ),
        ));

        mountedRefs = { totalCard, mandCard, elecCard, chartWrap, simBar, simLabel, simPill, simAlerts };
        container.replaceChildren(...blocks);
    }

    async function reload() {
        const nextData = await fetchGraduationProgress();
        lastLoadedAt = Date.now();
        const prevSig = progressData ? JSON.stringify(progressData) : '';
        const nextSig = JSON.stringify(nextData);
        progressData = nextData;
        rebuildPassedSets();
        if (!mountedRefs || prevSig !== nextSig) {
            render({ force: Boolean(mountedRefs && prevSig !== nextSig) });
        }
    }

    function syncPlan() {
        if (!progressData) return;
        if (mountedRefs) {
            updateSimulationInPlace({ preserveEnter: !simulatePlan });
        } else {
            render();
        }
    }

    function clearState() {
        progressData = null;
        simulatePlan = false;
        lastLoadedAt = 0;
        lastDataSig = '';
        mountedRefs = null;
        passedCodeSet = new Set();
        passedNameSet = new Set();
        el('credits-dashboard')?.replaceChildren();
    }

    return {
        reload,
        clearState,
        syncPlan,
        hasData: () => Boolean(progressData),
        getLastLoadedAt: () => lastLoadedAt,
        isCoursePassed,
        render,
    };
}
