/**
 * 篩選表單的事件處理：文字欄位在 input 時查詢（可延遲），
 * 下拉選單在 change 時查詢（此時 v-model 才更新完成）。
 */
export function filterFormHandlers(search) {
    return {
        input: event => {
            if (event.target.tagName !== 'SELECT') search({ debounce: true });
        },
        change: event => {
            if (event.target.tagName === 'SELECT') search({ debounce: false });
        },
    };
}
