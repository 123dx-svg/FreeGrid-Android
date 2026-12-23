<script lang="ts" module>
  export type Destination = "assets" | "history" | "check" | "settings" | "expense" | "income" | "data" | "simulate";
  const nodes = [
    { id:"assets", label:"资产", x:26, y:17, path:"M3 7l14-4v4M3 7h18v13H3zM21 11h-6v5h6" },
    { id:"history", label:"流水", x:74, y:17, path:"M5 3h14v18l-3-2-4 2-4-2-3 2zM9 8h6M9 12h4" },
    { id:"check", label:"自检", x:13, y:50, path:"M12 2l9 5-2 10-7 5-7-5L3 7z M8 12l3 3 5-6" },
    { id:"settings", label:"个人中心", x:87, y:50, path:"M4 7h3m5 0h8M4 17h8m5 0h3M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0" },
    { id:"expense", label:"记支出", x:26, y:83, path:"M5 12h14" },
    { id:"income", label:"记收入", x:74, y:83, path:"M5 12h14M12 5v14" },
  ] as const;
</script>

<script lang="ts">
  import { onMount } from "svelte";
  import { pushOverlay, popOverlay } from "../overlay";
  import type { GridState } from "../freedom-math";
  import FreedomOrbit from "./FreedomOrbit.svelte";

  let { grid, days, still, onChoose, onClose }: {
    grid: GridState; days: number; still: boolean;
    onChoose: (target: Destination) => void; onClose: () => void;
  } = $props();
  let dialog: HTMLDialogElement;
  onMount(() => {
    dialog.showModal();
    const id = pushOverlay(onClose);
    return () => {
      popOverlay(id);
      dialog.close();
    };
  });
</script>

<dialog bind:this={dialog} class:still aria-label="星球导航" oncancel={onClose}
  onclick={(e) => { if (e.target === dialog) onClose(); }}>
  <div class="sky">
    <header>
      <h2>星球导航</h2>
      <button class="close" aria-label="关闭导航" onclick={onClose}>✕</button>
    </header>
    <div class="map">
      <svg class="track" viewBox="0 0 360 360" aria-hidden="true">
        <ellipse cx="180" cy="180" rx="134" ry="155" stroke="#89c6fe55" />
        <ellipse cx="180" cy="180" rx="121" ry="142" stroke="#b3dfff88" stroke-dasharray="1 7"/>
        <circle cx="180" cy="180" r="91" stroke="#9ac0fc22"/>
        <path d="M180 19v12m-6-6h12M180 329v12m-6-6h12" stroke="#ffd18b"/>
      </svg>
      <button class="center" aria-label="返回首页" onclick={onClose}>
        <FreedomOrbit {grid} {days} />
        <span>回首页</span>
      </button>
      {#each nodes as node}
        <button class="node" class:income={node.id === "income"} class:expense={node.id === "expense"}
          style:left={node.x+"%"} style:top={node.y+"%"} onclick={() => onChoose(node.id)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={node.path}/></svg>
          {node.label}
        </button>
      {/each}
    </div>
    <footer>
      <button onclick={() => onChoose("simulate")}>模拟中心</button>
      <button onclick={() => onChoose("data")}>备份与导入</button>
    </footer>
  </div>
</dialog>

<style>
  dialog {
    width:min(430px,94vw);
    max-width:none;
    max-height:90dvh;
    padding:0;
    border:1px solid #394f6c;
    border-radius:28px;
    color:#f2f7ff;
    background:#0c1323;
    box-shadow:0 26px 80px #0007;
    overscroll-behavior:contain;
  }
  dialog::backdrop { background:#020712bd; backdrop-filter:blur(7px) }
  .sky {
    padding:16px 10px 22px;
    background:radial-gradient(ellipse at 50% 48%,#264b7a88,transparent 65%),
      radial-gradient(1px 1px at 21% 45%,#c3e1ff99,transparent) 0 0/71px 63px,
      radial-gradient(1px 1px at 80% 22%,#fedaa880,transparent) 0 0/91px 47px;
  }
  header {position:relative;text-align:center}
  h2 {font-size:19px;font-weight:500;line-height:44px;letter-spacing:.12em;margin:0}
  button {font:inherit;color:inherit;cursor:pointer;border:0;background:none;padding:0}
  button:focus-visible {outline:2px solid #99ddff;outline-offset:3px}
  .close {position:absolute;right:4px;top:0;width:44px;height:44px;border-radius:50%;color:#b8cce6}
  .map {position:relative;aspect-ratio:1;container-type:inline-size;isolation:isolate}
  .track {position:absolute;width:100%;inset:0;fill:none}
  .node,.center {
    position:absolute;
    translate:-50% -50%;
    display:flex;
    flex-direction:column;
    justify-content:center;
    align-items:center;
    font-size:15px;
    border-radius:22px;
  }
  .center {left:50%;top:50%;width:47%;height:48%;font-size:13px;color:#c6dcff}
  .center :global(.orbit) {top:48%;right:50%;transform:translate(50%,-50%) scale(.96)}
  .center span {position:absolute;bottom:0}
  .node {width:23%;height:24%;gap:7px;animation:arrive .32s ease-out both}
  .node svg {
    box-sizing:border-box;width:46px;height:46px;padding:11px;border-radius:50%;
    fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round;
    color:#a6dfff;background:linear-gradient(155deg,#284464,#12233b);
    border:1px solid #82c8ff70;box-shadow:0 0 15px #3d98ee20;
  }
  .income svg {color:#ffdb96;background:linear-gradient(150deg,#594330,#282028);border-color:#eeb67399}
  .expense svg {color:#ffb4a5;background:linear-gradient(150deg,#573742,#281e30);border-color:#ffab9688}
  .node:hover svg,.node:active svg {border-color:currentColor;box-shadow:0 0 18px #94cdff44}
  footer {display:flex;justify-content:center;gap:12px;margin:10px 10px 0}
  footer button {flex:1;min-height:46px;background:#17253b;border:1px solid #304560;border-radius:15px;font-size:14px;color:#d5eaff}
  @keyframes arrive {from {opacity:0;transform:scale(.76)}}
  @container (max-width:335px) {
    .center :global(.orbit) {transform:translate(50%,-50%) scale(.75)}
    .node {gap:3px;font-size:14px}
    .node svg {width:40px;height:40px;padding:9px}
  }
  .still :global(.orbit *),.still .node {animation:none}
  @media(prefers-reduced-motion:reduce) {.node {animation:none}}
</style>
