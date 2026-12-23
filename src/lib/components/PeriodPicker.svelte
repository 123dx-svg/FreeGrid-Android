<script lang="ts">
  import { onDestroy } from "svelte";
  import { popOverlay, pushOverlay } from "../overlay";

  let { title, value, options, choose, hint = "" }: {
    title:string;
    value:string;
    options:{value:string;label:string}[];
    choose:(value:string)=>void;
    hint?:string;
  } = $props();
  let dialog: HTMLDialogElement;
  let trigger: HTMLButtonElement;
  function position() {
    if (!dialog?.open) return;
    const box = trigger.getBoundingClientRect();
    const width = Math.min(hint || options.some(o=>o.value==="all") ? 230 : 184,window.innerWidth-28);
    const below = window.innerHeight-box.bottom-20;
    const above = box.top-20;
    const up = below < 240 && above > below;
    dialog.style.width=width+"px";
    dialog.style.left=Math.max(14,Math.min(window.innerWidth-14-width,box.right-width))+"px";
    dialog.style.maxHeight=Math.max(120,Math.min(360,up ? above : below))+"px";
    dialog.style.top=up?"auto":box.bottom+6+"px";
    dialog.style.bottom=up?window.innerHeight-box.top+6+"px":"auto";
    dialog.style.transformOrigin=up?"bottom right":"top right";
  }
  let opened = $state(false);
  let overlay: number | undefined;
  const current = $derived(options.find(o => o.value === value));

  function close() {
    if (overlay != null) popOverlay(overlay);
    overlay = undefined;
    opened = false;
    window.removeEventListener("resize",position);
    if (dialog?.open) dialog.close();
  }
  function open() {
    if (opened) return;
    opened = true;
    overlay = pushOverlay(close);
    dialog.showModal();
    position();
    window.addEventListener("resize",position);
    const selected = dialog.querySelector<HTMLButtonElement>('[aria-pressed=true]');
    selected?.focus({preventScroll:true});
    if (selected) dialog.scrollTop=Math.max(0,selected.offsetTop-dialog.clientHeight/2+22);
  }
  onDestroy(close);
</script>

<button bind:this={trigger} class="trigger" aria-label={title+"，"+(current?.label ?? "")} aria-haspopup="dialog" aria-expanded={opened} onclick={open}>
  {current?.label ?? title}
  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
</button>
<dialog bind:this={dialog} aria-label={title} oncancel={close} onclick={e => {if (e.target === dialog) close()}}>
  <div class="panel">

    <div class="choices">
      {#each options as option (option.value)}
        <button aria-pressed={value === option.value} onclick={() => { close(); if (value !== option.value) choose(option.value); }}>
          {option.label}
          {#if value === option.value}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m2 8 4 4 8-8"/></svg>{/if}
        </button>
      {/each}
    </div>
    {#if hint}<p>{hint}</p>{/if}
  </div>
</dialog>

<style>
  button {display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--ink);font:inherit}
  button {cursor:pointer;background:none;border:0;min-height:44px}
  .trigger {padding:0 13px 0 16px;border:1px solid var(--hairline);border-radius:24px;color:var(--sky-deep);font:500 14px var(--font-rounded);background:var(--mist)}
  svg {width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
  .trigger[aria-expanded=true] svg {transform:rotate(180deg)}
  dialog {position:fixed;inset:auto;margin:0;padding:0;overflow-y:auto;overscroll-behavior:contain;
    border-radius:19px;border:1px solid var(--hairline);background:var(--mist);
    color:var(--ink);box-shadow:0 12px 42px #0004;font:400 15px var(--font-rounded)}
  dialog::backdrop {background:rgb(4 9 18 / 12%)}
  .panel {padding:6px}
  .choices button {border-radius:15px;padding:0 14px;width:100%;min-height:50px}
  .choices button[aria-pressed=true] {color:var(--sky-deep);background:color-mix(in srgb,var(--sky) 12%,transparent)}
  .choices button:focus-visible {outline:2px solid var(--sky);outline-offset:-2px}
  .choices button:active,.trigger:active {background:var(--mist2)}
  p {font-size:13px;color:var(--ink-muted);margin:12px 14px 4px}
  @media (prefers-reduced-motion:no-preference) {
    dialog[open] {animation:enter .23s cubic-bezier(.2,.8,.2,1)}
    .trigger svg {transition:transform .2s}
  }
  @keyframes enter {from {opacity:0;transform:scale(.94) translateY(-4px)}}
</style>
