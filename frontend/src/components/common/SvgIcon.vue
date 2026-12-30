<script setup>
defineProps({
    name: { type: String, required: true },
    variant: { type: String, default: 'icon' },
});
</script>

<template>
    <svg :class="variant" aria-hidden="true"><use :href="`./assets/icons.svg#${name}`" /></svg>
</template>
