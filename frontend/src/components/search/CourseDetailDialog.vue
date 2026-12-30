<script setup>
import { computed, ref, watch } from 'vue';
import { run } from '../../composables/notice.js';
import { t } from '../../i18n/index.js';
import { closeCourseDetail, courseDetail } from '../../stores/course-detail.js';
import { saveCourseMeta } from '../../stores/planner.js';
import { isStudent } from '../../stores/session.js';
import BaseDialog from '../common/BaseDialog.vue';
import ColorSwatches from '../common/ColorSwatches.vue';
import SvgIcon from '../common/SvgIcon.vue';
import CourseActions from './CourseActions.vue';
import CourseDetailBody from './CourseDetailBody.vue';

const color = ref('default');
const note = ref('');
const course = computed(() => courseDetail.course);
const showActions = computed(() => Boolean(course.value) && isStudent.value && !courseDetail.planContext);

watch(() => courseDetail.planContext, context => {
    color.value = context?.colorKey || 'default';
    note.value = context?.note || '';
});

const save = () => run(() => saveCourseMeta(course.value.id, { color_key: color.value, note: note.value.trim() }));
</script>

<template>
    <BaseDialog id="detail-dialog" class="detail-dialog" aria-labelledby="detail-title" :open="courseDetail.open" @close="closeCourseDetail">
        <div class="dialog-heading">
            <button type="button" class="button small" data-close-dialog><SvgIcon name="back" /><span>{{ t('common.back') }}</span></button>
        </div>
        <div id="detail-plan-custom" class="detail-plan-custom" :hidden="!courseDetail.planContext">
            <div class="detail-plan-custom-row">
                <span class="custom-field-label">{{ t('schedule.colorLabel') }}</span>
                <ColorSwatches id="detail-plan-swatches" v-model="color" />
            </div>
            <div class="detail-plan-note-row">
                <label><span>{{ t('schedule.noteLabel') }}</span><input id="detail-plan-note" v-model="note" type="text" maxlength="200"></label>
                <button id="detail-plan-save" type="button" class="button primary small" @click="save">{{ t('schedule.saveCustom') }}</button>
            </div>
        </div>
        <div id="detail-content" class="dialog-body">
            <CourseDetailBody v-if="course" :course="course" />
            <h2 v-else id="detail-title">{{ t('search.detailTitle') }}</h2>
        </div>
        <p id="detail-error" class="notice danger" role="alert" :hidden="!courseDetail.error">{{ courseDetail.error }}</p>
        <div id="detail-actions" class="dialog-actions" :hidden="!showActions">
            <CourseActions v-if="showActions" :key="course.id" :course="course" />
        </div>
    </BaseDialog>
</template>
