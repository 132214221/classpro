<script setup>
import { meetingText } from '../../core/format.js';
import { t } from '../../i18n/index.js';

defineProps({ meetings: { type: Array, default: () => [] } });
</script>

<template>
    <template v-if="!meetings?.length">{{ t('search.unscheduled') }}</template>
    <template v-else>
        <template v-for="(meeting, index) in meetings" :key="index">
            <br v-if="index">{{ meetingText(meeting) }}
        </template>
    </template>
</template>
