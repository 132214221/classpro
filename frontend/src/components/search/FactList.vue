<script setup>
defineProps({ facts: { type: Array, required: true } });
</script>

<template>
    <dl class="facts">
        <div v-for="[label, value] in facts" :key="label" class="fact"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
    </dl>
</template>
