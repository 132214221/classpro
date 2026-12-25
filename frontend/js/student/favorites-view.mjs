import { el, formatNumber, meetingText, node, termLabel } from '../core/dom.mjs';
import { courseTitleForLang, courseTypeLabel, getLang, isEn, t } from '../core/i18n.mjs';

export function bindFavoritesView({
    getFavorites,
    onRemoveFavorite,
    onAddToPlan,
    onOpenCourseDetail = null,
    isPlannableSemester = () => true,
    run,
    notice,
}) {
    const listEl = el('favorites-list');
    const emptyEl = el('favorites-empty');
    let lastSig = '';
    const courseById = new Map();

    listEl?.addEventListener('click', event => {
        const detailBtn = event.target.closest('[data-course-detail]');
        if (!detailBtn || !onOpenCourseDetail) return;
        const course = courseById.get(detailBtn.dataset.courseDetail);
        if (course) onOpenCourseDetail(course);
    });

    function render({ force = false } = {}) {
        const items = getFavorites();
        if (!listEl || !emptyEl) return;
        const sig = JSON.stringify({
            lang: getLang(),
            items: items.map(item => [
                item.course_id,
                item.unavailable,
                item.course?.semester ?? '',
                item.course?.teachers ?? '',
                isPlannableSemester(item.course?.semester),
            ]),
        });
        if (!force && sig === lastSig) return;
        lastSig = sig;
        courseById.clear();

        emptyEl.hidden = items.length > 0;
        listEl.hidden = items.length === 0;
        if (!items.length) {
            listEl.replaceChildren();
            return;
        }

        const cards = items.map(item => {
            const removeBtn = node('button', {
                className: 'button small danger-button',
                attrs: { type: 'button' },
                text: t('fav.remove'),
                on: {
                    click: () => void run(async () => {
                        await onRemoveFavorite(item.course_id);
                        render({ force: true });
                        notice(t('fav.removed'));
                    }),
                },
            });

            if (item.unavailable || !item.course) {
                return node('article', { className: 'course-card' },
                    node('h3', { text: t('fav.archived') }),
                    node('p', { className: 'muted', text: item.course_id }),
                    node('div', { className: 'card-actions' }, removeBtn),
                );
            }

            const c = item.course;
            courseById.set(c.id, c);
            const plannable = isPlannableSemester(c.semester);
            const actions = [];
            if (plannable) {
                actions.push(node('button', {
                    className: 'button small primary',
                    attrs: { type: 'button', disabled: c.is_closed },
                    text: c.is_closed ? t('search.closed') : t('search.addPlan'),
                    on: {
                        click: () => void run(async () => {
                            await onAddToPlan(c);
                        }),
                    },
                }));
            }
            actions.push(removeBtn);

            const times = (c.meetings ?? []).map(meetingText).join(isEn() ? '; ' : '；') || t('search.unscheduled');
            const teacher = c.teachers || c.main_teacher || '';
            const metaParts = [`${c.department_code} ${c.department_name}`, c.course_code];
            if (teacher) metaParts.push(teacher);
            if (Number(c.enrollment_total ?? 0) > 0) metaParts.push(t('search.people', { count: c.enrollment_total }));
            metaParts.push(termLabel(c.semester));
            if (!plannable) metaParts.push(t('fav.nonCurrent'));

            const titleNode = onOpenCourseDetail
                ? node('h3', {}, node('button', {
                    className: 'course-name',
                    attrs: { type: 'button' },
                    dataset: { courseDetail: c.id },
                    text: courseTitleForLang(c),
                }))
                : node('h3', { text: courseTitleForLang(c) });

            return node('article', { className: 'course-card' },
                titleNode,
                node('span', { className: 'course-meta', text: metaParts.join(' · ') }),
                node('p', { text: `${formatNumber(c.credits)} ${t('schedule.creditUnit')} · ${courseTypeLabel(c)}` }),
                node('p', { text: times }),
                node('div', { className: 'card-actions' }, ...actions),
            );
        });

        listEl.replaceChildren(...cards);
    }

    return { render };
}
