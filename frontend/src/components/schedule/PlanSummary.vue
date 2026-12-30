<script setup>
import { computed } from 'vue';
import { formatNumber } from '../../core/format.js';
import { MAX_SEMESTER_CREDITS, summarizePlanCourses } from '../../core/schedule-logic.mjs';
import { t } from '../../i18n/index.js';
import SvgIcon from '../common/SvgIcon.vue';

const props = defineProps({ plan: { type: Object, required: true } });

const summary = computed(() => summarizePlanCourses(props.plan.courses));
const credits = computed(() => Number(props.plan.total_credits ?? summary.value.credits));
const conflicts = computed(() => props.plan.conflicts?.length ?? summary.value.conflicts.length);
</script>

<template>
    <div class="summary-strip" :aria-label="t('schedule.summaryAria')">
        <div>
            <span>{{ t('schedule.courseCountLabel') }}</span><strong id="summary-count">{{ plan.courses.length }}</strong>
            <span>{{ t('schedule.courseUnit') }}</span>
        </div>
        <div>
            <span>{{ t('schedule.creditsLabel') }}</span><strong id="summary-credits">{{ formatNumber(credits) }}</strong>
            <span>{{ t('schedule.creditUnit') }}</span>
            <span id="summary-overload-tag" class="inline-badge conflict" :hidden="credits <= MAX_SEMESTER_CREDITS">{{ t('schedule.overloadTag') }}</span>
        </div>
        <div>
            <span>{{ t('schedule.conflictsLabel') }}</span>
            <strong id="summary-conflicts" :class="{ 'has-conflicts': conflicts > 0 }">{{ conflicts }}</strong>
            <span>{{ t('schedule.conflictUnit') }}</span>
        </div>
        <p id="saved-status" class="saved-status"><SvgIcon name="check" />{{ t('schedule.synced') }}</p>
    </div>
</template>
