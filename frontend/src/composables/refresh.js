export const DATA_FRESH_MS = 60_000;

/** 尚未載入時等待載入完成；資料過舊時先顯示現有內容，再於背景更新。 */
export async function loadOrRefresh({ loaded, loadedAt, load }) {
    if (!loaded) {
        await load();
        return;
    }
    if (Date.now() - loadedAt > DATA_FRESH_MS) void load().catch(() => undefined);
}
