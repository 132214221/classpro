<script setup>
import { ref, watch } from 'vue';
import { courseTitleForLang, t } from '../../i18n/index.js';
import { saveCourseMeta } from '../../stores/planner.js';
import BaseDialog from '../common/BaseDialog.vue';
import ColorSwatches from '../common/ColorSwatches.vue';

const props = defineProps({ course: { type: Object, default: null } });
const emit = defineEmits(['close']);

const color = ref('default');
const note = ref('');
const error = ref('');

watch(() => props.course, course => {
    color.value = course?.color_key || 'default';
    note.value = course?.note || '';
    error.value = '';
});

async function submit() {
    try {
        await saveCourseMeta(props.course.id, { color_key: color.value, note: note.value.trim() });
        emit('close');
    } catch (failure) {
        error.value = failure.message;
    }
}
</script>

<template>
    <BaseDialog id="plan-course-dialog" class="form-dialog" aria-labelledby="plan-course-dialog-title" :open="Boolean(course)" @close="emit('close')">
        <form id="plan-course-form" @submit.prevent="submit">
            <div class="dialog-heading">
                <h2 id="plan-course-dialog-title">{{ t('schedule.customize') }}</h2>
                <button type="button" data-close-dialog class="button small">{{ t('common.close') }}</button>
            </div>
            <div class="dialog-body">
                <p id="plan-course-name" class="plan-course-dialog-title">
                    <template v-if="course">{{ courseTitleForLang(course) }} ({{ course.course_code }})</template>
                </p>
                <div class="plan-custom-group">
                    <span class="custom-field-label">{{ t('schedule.colorLabel') }}</span>
                    <ColorSwatches id="plan-course-swatches" v-model="color" />
                </div>
                <label><span>{{ t('schedule.noteLabel') }}</span><textarea id="plan-course-note" v-model="note" rows="3" maxlength="200" /></label>
                <p id="plan-course-error" class="notice danger" role="alert" :hidden="!error">{{ error }}</p>
            </div>
            <div class="dialog-actions">
                <button type="button" class="button" data-close-dialog>{{ t('common.cancel') }}</button>
                <button id="plan-course-save" type="submit" class="button primary">{{ t('schedule.saveCustom') }}</button>
            </div>
        </form>
    </BaseDialog>
</template>
