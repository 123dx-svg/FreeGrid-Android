/// <reference types="svelte" />
/// <reference types="vite/client" />

// 构建期由 vite define 注入(来源:src-tauri/tauri.conf.json 的 version)
declare const __APP_VERSION__: string;
declare const __ANDROID_VERSION__: string;
