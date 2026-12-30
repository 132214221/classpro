<script setup>
import { noticeState } from '../../composables/notice.js';
</script>

<template>
    <div id="toast" class="toast" role="status" aria-live="polite" :hidden="!noticeState.toast">{{ noticeState.toast }}</div>
</template>
