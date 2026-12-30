<script setup>
import { ref, watch } from 'vue';
import { noticeState } from '../../composables/notice.js';

const rail = ref(null);
watch(() => noticeState.errorCount, () => rail.value?.focus(), { flush: 'post' });
</script>

<template>
    <div id="operation-error" ref="rail" class="notice danger" tabindex="-1" role="alert" :hidden="!noticeState.error">
        {{ noticeState.error }}
    </div>
</template>
