<script setup>
import { run } from '../../composables/notice.js';
import { openPlanCourseDetail } from '../../composables/plan-course.js';
import { formatNumber, meetingText } from '../../core/format.js';
import { courseTitleForLang, courseTypeLabel, isEn, t } from '../../i18n/index.js';
import { removeCourseFromPlan } from '../../stores/planner.js';
import SvgIcon from '../common/SvgIcon.vue';

defineProps({ plan: { type: Object, required: true } });
defineEmits(['customize']);

const times = course => (course.meetings ?? []).map(meetingText).join(isEn() ? '; ' : '；') || t('search.unscheduled');
const remove = courseId => run(() => removeCourseFromPlan(courseId));
</script>

<template>
    <div id="plan-courses" class="plan-courses">
        <article v-for="course in plan.courses" :key="course.id" class="course-card">
            <div class="plan-card-head">
                <span class="plan-color-dot" :class="course.color_key && course.color_key !== 'default' ? `dot-${course.color_key}` : ''" aria-hidden="true" />
                <h3>
                    <button class="course-name" type="button" :data-course-detail="course.id" @click="openPlanCourseDetail(course)">
                        {{ courseTitleForLang(course) }}
                    </button>
                </h3>
            </div>
            <p>{{ course.course_code }} · {{ formatNumber(course.credits) }} {{ t('schedule.creditUnit') }} · {{ courseTypeLabel(course) }}</p>
            <p>{{ times(course) }}</p>
            <div v-if="course.note" class="plan-note-chip"><SvgIcon name="note" /><span>{{ course.note }}</span></div>
            <div class="card-actions">
                <button class="button small" type="button" @click="$emit('customize', course)"><SvgIcon name="palette" />{{ t('schedule.customize') }}</button>
                <button class="button small danger-button" type="button" @click="remove(course.id)">{{ t('schedule.removeCourse') }}</button>
            </div>
        </article>
        <article v-for="courseId in plan.unavailable_course_ids ?? []" :key="courseId" class="course-card">
            <h3>{{ t('fav.archived') }}</h3>
            <p>{{ courseId }}</p>
            <button class="button small danger-button" type="button" @click="remove(courseId)">{{ t('schedule.removeCourse') }}</button>
        </article>
    </div>
</template>
