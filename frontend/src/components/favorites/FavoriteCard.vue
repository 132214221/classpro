<script setup>
import { computed } from 'vue';
import { notify, run } from '../../composables/notice.js';
import { formatNumber, meetingText, termLabel } from '../../core/format.js';
import { courseTitleForLang, courseTypeLabel, isEn, t } from '../../i18n/index.js';
import { openCourseDetail } from '../../stores/course-detail.js';
import { removeFavoriteCourse } from '../../stores/favorites.js';
import { addCourseToPlan, isPlannableSemester } from '../../stores/planner.js';

const props = defineProps({ item: { type: Object, required: true } });

/** 已下架的收藏沒有課程內容，只能移除。 */
const course = computed(() => (props.item.unavailable ? null : props.item.course ?? null));
const plannable = computed(() => Boolean(course.value) && isPlannableSemester(course.value.semester));

const meta = computed(() => {
    const value = course.value;
    const parts = [`${value.department_code} ${value.department_name}`, value.course_code];
    const teacher = value.teachers || value.main_teacher;
    if (teacher) parts.push(teacher);
    if (Number(value.enrollment_total ?? 0) > 0) parts.push(t('search.people', { count: value.enrollment_total }));
    parts.push(termLabel(value.semester));
    if (!plannable.value) parts.push(t('fav.nonCurrent'));
    return parts.join(' · ');
});

const times = computed(() => (course.value.meetings ?? []).map(meetingText).join(isEn() ? '; ' : '；')
    || t('search.unscheduled'));

const addToPlan = () => run(() => addCourseToPlan(course.value));

const remove = () => run(async () => {
    await removeFavoriteCourse(props.item.course_id);
    notify(t('fav.removed'));
});
</script>

<template>
    <article class="course-card">
        <template v-if="course">
            <h3>
                <button class="course-name" type="button" :data-course-detail="course.id" @click="openCourseDetail(course)">
                    {{ courseTitleForLang(course) }}
                </button>
            </h3>
            <span class="course-meta">{{ meta }}</span>
            <p>{{ formatNumber(course.credits) }} {{ t('schedule.creditUnit') }} · {{ courseTypeLabel(course) }}</p>
            <p>{{ times }}</p>
        </template>
        <template v-else>
            <h3>{{ t('fav.archived') }}</h3>
            <p class="muted">{{ item.course_id }}</p>
        </template>
        <div class="card-actions">
            <button v-if="plannable" class="button small primary" type="button" :disabled="course.is_closed" @click="addToPlan">
                {{ t(course.is_closed ? 'search.closed' : 'search.addPlan') }}
            </button>
            <button class="button small danger-button" type="button" @click="remove">{{ t('fav.remove') }}</button>
        </div>
    </article>
</template>
