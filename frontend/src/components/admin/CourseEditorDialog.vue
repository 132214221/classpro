<script setup>
import { nextTick, reactive, ref, watch } from 'vue';
import { courseToForm, createSlot, formToPayload } from '../../composables/course-form.js';
import { t } from '../../i18n/index.js';
import { adminCreateCourse, adminUpdateCourse } from '../../services/admin-service.mjs';
import { departments, semesters } from '../../stores/catalog.js';
import BaseDialog from '../common/BaseDialog.vue';
import CourseFields from './CourseFields.vue';
import MeetingSlots from './MeetingSlots.vue';

const props = defineProps({
    open: { type: Boolean, required: true },
    course: { type: Object, default: null },
});
const emit = defineEmits(['close', 'saved']);

const form = reactive(courseToForm(null));
const error = ref('');
const formVersion = ref(0);

watch(() => props.open, open => {
    if (!open) return;
    Object.assign(form, courseToForm(props.course, semesters.value[0]));
    error.value = '';
    formVersion.value += 1; // 重建表單，收合舊碼欄位區塊
});

async function submit() {
    try {
        const payload = formToPayload(form, departments.value);
        if (props.course) {
            await adminUpdateCourse(props.course.id, { ...payload, version: props.course.version });
        } else {
            await adminCreateCourse({
                ...payload,
                semester: String(form.semester).trim(),
                full_code: form.fullCode.trim().toUpperCase(),
            });
        }
        emit('saved');
    } catch (failure) {
        error.value = failure.message;
        await nextTick();
        document.getElementById('catalog-editor-error')?.focus();
    }
}
</script>

<template>
    <BaseDialog id="catalog-editor" class="detail-dialog" aria-labelledby="catalog-editor-title" :open="open" @close="emit('close')">
        <form id="catalog-editor-form" :key="formVersion" autocomplete="off" @submit.prevent="submit">
            <div class="dialog-heading">
                <h2 id="catalog-editor-title">{{ t(course ? 'admin.editorEdit' : 'admin.editorCreate') }}</h2>
                <button type="button" data-close-dialog class="button small">{{ t('common.close') }}</button>
            </div>
            <div class="dialog-body">
                <CourseFields :form="form" :editing="Boolean(course)" />
                <h3>{{ t('admin.fieldMeetings') }}</h3>
                <MeetingSlots :slots="form.slots" @add="form.slots.push(createSlot())" @remove="form.slots.splice($event, 1)" />
                <p id="catalog-editor-error" class="notice danger" role="alert" tabindex="-1" :hidden="!error">{{ error }}</p>
            </div>
            <div class="dialog-actions">
                <button type="button" class="button" data-close-dialog>{{ t('common.cancel') }}</button>
                <button type="submit" class="button primary">{{ t('common.save') }}</button>
            </div>
        </form>
    </BaseDialog>
</template>
