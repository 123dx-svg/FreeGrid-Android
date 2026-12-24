import './app.css'
import { mount } from 'svelte'
import { waitForUnlock } from './lib/privacy.svelte'
import { bootRestore, installMirror } from './lib/native-mirror'

// 关键顺序:先从原生镜像补回 localStorage 缺失的键(抗 WebView 存储被清),
// 再 installMirror 打补丁,最后**动态 import** App —— 保证 App 及其 runes 状态模块
// (settings/config 等在 import 时即读 localStorage)在恢复完成后才求值。
async function start() {
  // Avoid reading the ledger or starting network tasks until Android grants access.
  try {
    await waitForUnlock()
  } catch {
    const screen = document.getElementById('launch')!
    screen.textContent = '系统验证不可用，请重新打开自由日记'
    return
  }
  await bootRestore()
  installMirror()
  const App = (await import('./App.svelte')).default
  mount(App, { target: document.getElementById('app')! })
  const screen = document.getElementById('launch')
  if (screen) {
    const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Math.max(0, 850 - performance.now())
    setTimeout(() => {
      screen.classList.add('leaving')
      setTimeout(() => screen.remove(), 230)
    }, delay)
  }
}

void start()
