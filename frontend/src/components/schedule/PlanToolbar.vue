<script setup>
import { askConfirm } from '../../composables/confirm.js';
import { run } from '../../composables/notice.js';
import { termLabel } from '../../core/format.js';
import { t } from '../../i18n/index.js';
import { deleteCurrentPlan, openPlanDialog, planner, selectPlan } from '../../stores/planner.js';

const onSelect = event => run(() => selectPlan(event.target.value));

const onDelete = () => run(async () => {
    const confirmed = await askConfirm(
        t('schedule.confirmDeleteTitle'),
        t('schedule.confirmDeleteMsg', { name: planner.detail.name }),
        t('schedule.confirmDeleteBtn'),
    );
    if (confirmed) await deleteCurrentPlan();
});
</script>

<template>
    <div class="plan-toolbar">
        <label class="plan-selector"><span>{{ t('schedule.selector') }}</span>
            <select id="plan-select" :value="planner.selectedId" aria-label="切換預排課表" @change="onSelect">
                <option v-for="plan in planner.plans" :key="plan.id" :value="plan.id">{{ plan.name }} · {{ termLabel(plan.semester) }}</option>
            </select>
        </label>
        <div class="plan-management">
            <button id="rename-plan" class="button small" type="button" @click="openPlanDialog({ rename: true })">{{ t('schedule.rename') }}</button>
            <button id="delete-plan" class="button small danger-button" type="button" @click="onDelete">{{ t('schedule.delete') }}</button>
        </div>
    </div>
</template>
