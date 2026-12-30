<script setup>
import { onMounted, ref, watch } from 'vue';

defineOptions({ inheritAttrs: false });
const props = defineProps({ open: { type: Boolean, default: false } });
const emit = defineEmits(['close']);
const dialog = ref(null);

function sync() {
    const element = dialog.value;
    if (!element) return;
    if (props.open && !element.open) element.showModal();
    else if (!props.open && element.open) element.close();
}

function onClick(event) {
    if (event.target.closest('[data-close-dialog]')) dialog.value.close();
}

function onClose() {
    // close 事件為非同步；若視窗已重新開啟則忽略前一次的事件
    if (!dialog.value.open) emit('close');
}

watch(() => props.open, sync, { flush: 'post' });
onMounted(sync);
</script>

<template>
    <Teleport to="body">
        <dialog ref="dialog" v-bind="$attrs" @click="onClick" @close="onClose">
            <slot />
        </dialog>
    </Teleport>
</template>
