import { ref } from 'vue';

/** 對話框表單的共用流程：送出時清除舊錯誤，失敗時把訊息顯示在表單內。 */
export function useFormError() {
    const error = ref('');
    async function attempt(task) {
        error.value = '';
        try {
            await task();
        } catch (failure) {
            error.value = failure.message;
        }
    }
    return { error, attempt };
}
