<script lang="ts">
  import { onMount } from "svelte";
  import { drawOrbit } from "../orbit-art";
  import type { GridState } from "../freedom-math";

  let { grid, days, move=0, revision=0 }: { grid: GridState; days: number; move?:number; revision?:number } = $props();
  let scene: HTMLDivElement;
  let offscreen = $state(false);
  let canvas: HTMLCanvasElement;
  let pulse = $state<{ gain: boolean; market?:boolean } | null>(null);
  let previousRevision = -1;
  let lastMove = 0;
  let last: number | undefined;

  $effect(() => drawOrbit(canvas, grid));
  $effect(() => {
    // 用原始天数比较，跨过月/年换档线时不会把格数减少误判为支出。
    const current = days;
    if ((revision !== previousRevision || lastMove === 0) && move !== 0) {
      pulse = {gain:move>0, market:true};
    } else if (last !== undefined && current !== last) pulse = {gain:current>last};
    previousRevision = revision;
    lastMove = move;
    last = current;
  });

  onMount(() => {
    const observer = new IntersectionObserver(([entry]) => {
      offscreen = !entry.isIntersecting;
    });
    observer.observe(scene);
    // Windows 开发预览只重播动画，不创建任何交易。
    const replay = (e: Event) => { pulse = { gain: (e as CustomEvent).detail === "gain" }; };
    if (import.meta.env.DEV) scene.addEventListener("preview-orbit", replay);
    return () => {
      observer.disconnect();
      if (import.meta.env.DEV) scene.removeEventListener("preview-orbit", replay);
    };
  });
</script>

<div class="orbit" class:offscreen aria-hidden="true" bind:this={scene}>
  <canvas bind:this={canvas} width="720" height="720"></canvas>
  <div class="plane"><div class="comet"></div></div>
  <div class="plane inner"><div class="comet"></div></div>
  <div class="sun"></div>
  {#key pulse}
    {#if pulse}
      <div class="echo" class:gain={pulse.gain} class:market={pulse.market}>
        {#if pulse.market}<div class="tracer"></div>{/if}
        <div class="wave"></div>
        <div class="wave after"></div>
      </div>
    {/if}
  {/key}
</div>

<style>
  .orbit {
    pointer-events: none;
    position: absolute;
    width: 240px;
    height: 240px;
    right: -52px;
    top: calc(50% - 9px);
    transform: translateY(-50%) scale(.93);
  }
  canvas { display:block; width:100%; height:100%; }
  .plane, .echo {
    position: absolute;
    inset: 12.5%;
    transform: rotate(-30deg) scaleY(0.5);
  }
  .comet {
    width:100%;
    height:100%;
    border-radius:50%;
    color: #a9eeff;
    background:
      radial-gradient(ellipse 7px 14px at 98.8% 50%, #fff 8%, currentColor 29%, transparent 96%),
      conic-gradient(from 22deg, transparent, currentColor 67deg, transparent 68deg);
    mask-image: radial-gradient(closest-side, transparent 89%, #000 98%, transparent);
    position:relative;
    animation: orbit-turn 16s linear -1.6s infinite;
  }
  .comet::before {
    content:"";
    position:absolute;
    inset:0;
    background: radial-gradient(ellipse 15px 22px at 99% 50%,white 10%,currentColor 28%,transparent);
  }
  .inner {
    inset: 20.8%;
    transform: rotate(-30deg) scaleY(0.32);
  }
  .inner .comet {
    color: #ffcf7c;
    animation: orbit-turn 10.5s linear -3.6s infinite, occult 10.5s linear -3.6s infinite;
  }
  .sun {
    position: absolute;
    left: calc(37.2% - 23px);
    top: calc(39.9% - 23px);
    width: 46px;
    height: 46px;
    background:
      radial-gradient(ellipse 2px 20px, white, transparent),
      radial-gradient(ellipse 23px 1.5px, white, transparent),
      radial-gradient(circle, white 2%, #b7edff 8%, #7aceff66 35%, transparent 71%);
    animation: spark 5.6s ease-in-out infinite alternate;
  }
  .echo { color:var(--asset-blue) }
  .echo.gain { color:var(--income-gold) }
  .market .tracer {
    position:absolute;inset:3%;border-radius:50%;background:conic-gradient(transparent 60%,currentColor 97%,white 99%,transparent);
    mask-image:radial-gradient(closest-side,transparent 93%,black 97%,transparent 100%);
    animation:trace 1.65s ease-out both;
  }
  .market:not(.gain) .tracer {animation-direction:reverse}
  .market .wave {animation-duration:1.55s}
  @keyframes trace {0%{opacity:0;transform:rotate(-90deg)} 22%,60%{opacity:.95}100%{opacity:0;transform:rotate(285deg)}}
  .wave {
    position:absolute;
    inset:0;
    border: 1.5px solid currentColor;
    border-radius:50%;
    box-shadow:0 0 13px currentColor, inset 0 0 5px currentColor;
    animation: contract 1.05s ease-in both;
  }
  .gain .wave { animation-name:expand; animation-timing-function:ease-out; }
  .wave.after { animation-delay:0.18s; }
  @keyframes expand {
    0% {transform:scale(.55);opacity:0}
    30% {opacity:.9}
    100% {transform:scale(1.39);opacity:0}
  }
  @keyframes contract {
    0% {transform:scale(1.22);opacity:0}
    48% {opacity:.7}
    100% {transform:scale(.52);opacity:0}
  }
  @keyframes orbit-turn { to { transform:rotate(360deg) } }
  @keyframes occult {
    0%, 65%, 85%, 100% {opacity:1}
    69%, 81% {opacity:0}
  }
  @keyframes spark {
    from {transform:scale(.68) rotate(4deg);opacity:.55}
    to {transform:scale(1.2) rotate(24deg);opacity:1}
  }
  .offscreen * { animation-play-state:paused !important }
  @media (prefers-reduced-motion: reduce) {
    .comet, .inner .comet, .sun { animation:none }
    .inner .comet {transform:rotate(130deg)}
    .echo {display:none}
  }
</style>
