<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { termLabel } from '../../core/format.js';
import { validatePlanName } from '../../core/schedule-logic.mjs';
import { courseTitleForLang, t } from '../../i18n/index.js';
import { closePlanDialog, plannableSemesters, planner, savePlanName } from '../../stores/planner.js';
import BaseDialog from '../common/BaseDialog.vue';
import SvgIcon from '../common/SvgIcon.vue';

const DEFAULT_SEMESTER = '1152';

const name = ref('');
const semester = ref('');
const error = ref('');
const nameInput = ref(null);

const dialog = computed(() => planner.dialog);
const renaming = computed(() => (dialog.value.rename ? planner.detail : null));
const term = computed(() => renaming.value?.semester
    ?? dialog.value.course?.semester
    ?? plannableSemesters.value[0]
    ?? DEFAULT_SEMESTER);
const choices = computed(() => {
    if (renaming.value) return [renaming.value.semester];
    return plannableSemesters.value.length ? plannableSemesters.value : [term.value];
});
const description = computed(() => (dialog.value.course
    ? t('schedule.planModalDescAdd', { term: termLabel(term.value), course: courseTitleForLang(dialog.value.course) })
    : t('schedule.planModalDescCreate')));

watch(() => dialog.value.open, async open => {
    if (!open) return;
    name.value = renaming.value?.name ?? '';
    semester.value = term.value;
    error.value = '';
    await nextTick();
    nameInput.value?.focus();
});

async function submit() {
    try {
        await savePlanName({ name: validatePlanName(name.value), semester: semester.value });
    } catch (failure) {
        error.value = failure.message;
    }
}
</script>

<template>
    <BaseDialog id="plan-dialog" class="form-dialog" aria-labelledby="plan-dialog-title" :open="dialog.open" @close="closePlanDialog">
        <form id="plan-form" @submit.prevent="submit">
            <div class="dialog-heading">
                <h2 id="plan-dialog-title">{{ t(renaming ? 'schedule.planModalRename' : 'schedule.planModalCreate') }}</h2>
                <button type="button" class="icon-button" data-close-dialog :aria-label="t('common.close')"><SvgIcon name="x" /></button>
            </div>
            <div class="dialog-body">
                <p id="plan-dialog-description" class="muted">{{ description }}</p>
                <label><span>{{ t('schedule.planModalName') }}</span><input id="plan-name" ref="nameInput" v-model="name" required maxlength="60" autocomplete="off"></label>
                <label><span>{{ t('schedule.planModalSemester') }}</span>
                    <select id="plan-semester" v-model="semester" required disabled>
                        <option v-for="value in choices" :key="value" :value="value">{{ termLabel(value) }}</option>
                    </select>
                </label>
                <p id="plan-form-error" class="notice danger" role="alert" :hidden="!error">{{ error }}</p>
            </div>
            <div class="dialog-actions">
                <button type="button" class="button" data-close-dialog>{{ t('common.cancel') }}</button>
                <button id="plan-save" type="submit" class="button primary">{{ t(renaming ? 'schedule.planModalSaveRename' : 'schedule.planModalSaveCreate') }}</button>
            </div>
        </form>
    </BaseDialog>
</template>
