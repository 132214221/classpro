<script setup>
import { computed } from 'vue';
import { courseTitleForLang, t } from '../../i18n/index.js';
import { openPlanCourseDetail } from '../../composables/plan-course.js';
import SvgIcon from '../common/SvgIcon.vue';

/** 未自訂色塊時依修別上色：1、5 為通識，7 為選修。 */
const TYPE_COLORS = { 1: 'general', 5: 'general', 7: 'elective' };

const props = defineProps({
    course: { type: Object, required: true },
    meeting: { type: Object, required: true },
    conflicting: { type: Boolean, default: false },
});

const colorClass = computed(() => {
    const key = props.course.color_key;
    if (key && key !== 'default') return `color-${key}`;
    return TYPE_COLORS[props.course.course_type_code] ?? '';
});
const note = computed(() => String(props.course.note ?? '').trim());
</script>

<template>
    <button
        type="button" class="event" :class="[colorClass, { conflicting }]" :title="note || undefined"
        :data-course-detail="course.id" @click="openPlanCourseDetail(course)"
    >
        <div class="event-head">
            <strong>{{ courseTitleForLang(course) }}</strong>
            <span v-if="note" class="event-note-badge" :title="note"><SvgIcon name="note" /></span>
        </div>
        <span>{{ course.course_code }} · {{ meeting.classroom || t('schedule.roomUnset') }}</span>
    </button>
</template>
