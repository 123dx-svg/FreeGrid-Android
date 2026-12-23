<script lang="ts">
  import ChartComet from "./ChartComet.svelte";
  import type { FlowKind, FlowSlice } from "../flow-summary";

  let { slices, kind, active, onSelect, periodText = "这个月" }: {
    periodText?: string;
    slices: FlowSlice[];
    kind: FlowKind;
    active: FlowSlice | undefined;
    onSelect: (key: string | null) => void;
  } = $props();

  const id=$props.id();
  const palette=$derived(kind==="income" ? ["#60dab2","#74bafd","#ad99ff","#edc880","#839aba"] : ["#79c5ff","#a69bf6","#f3bc82","#6ed4b7","#8491ad"]);
  const ends=$derived(kind==="income" ? ["#43afd0","#7674ed","#dc86c0","#ee8f79","#7882af"] : ["#7e8cf7","#d987df","#ec857e","#42a8bc","#646b91"]);
  const count = $derived(slices.reduce((n, s) => n + s.count, 0));
  const label = $derived(kind === "expense" ? "支出" : "收入");
  const amount = (s: FlowSlice) => "¥" + (s.cents / 100).toLocaleString("zh-CN",{maximumFractionDigits:2});
  const percent = (n: number) => n < .01 ? "<1%" : n > .99 && n < 1 ? ">99%" : Math.round(n*100) + "%";

  function pick(e: MouseEvent) {
    if (e.detail === 0) { onSelect(active ? null : slices[0]?.key ?? null); return; }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - .5;
    const y = (e.clientY - rect.top) / rect.height - .5;
    if (Math.hypot(x,y) < .29) { onSelect(null); return; }
    const pos = (Math.atan2(x,-y)/(Math.PI*2) + 1) % 1;
    const part = slices.find(s => pos >= s.start && pos < s.start + s.fraction);
    if (part) onSelect(part.key);
  }
</script>

<div class="breakdown">
  <button class="ring" onclick={pick} disabled={!count}
    aria-label={active ? "取消分类筛选" : label + "分类占比，点选查看明细金额"}>
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="59" stroke="var(--hairline)" stroke-width=".7"/>
      <circle cx="60" cy="60" r="36" stroke="var(--hairline-soft)" stroke-width=".6"/>
      <circle cx="60" cy="60" r="47" stroke="var(--hairline-soft)" />
      {#each slices as s,i (s.key)}
        {@const gap = slices.length === 1 ? 0 : Math.min(.65, s.fraction * 18)}
        {@const gradient=id+"-arc-"+i}
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1" gradientTransform={"rotate("+(s.start*360 - 45)+" .5 .5)"}>
            <stop stop-color={palette[i]}/>
            <stop offset="1" stop-color={ends[i]}/>
          </linearGradient>
        </defs>
        <circle cx="60" cy="60" r="47" pathLength="100" transform="rotate(-90 60 60)"
          stroke={"url(#"+gradient+")"} stroke-dasharray={s.fraction*100-gap+" 100"}
          stroke-dashoffset={-s.start*100-gap/2}
          class:dim={active && active !== s} class:chosen={active === s}/>
      {/each}
      {#if count}
        <ChartComet center={60} radius={59} head={palette[0]} tail={ends[1]} reverse={kind==="income"}/>
      {/if}
    </svg>
    <span class="core" aria-live="polite">
      <span>{active?.label ?? (kind === "expense" ? "支出去向" : "收入来源")}</span>
      <strong class="num" class:long={active && amount(active).length > 8}>{active ? amount(active) : count+" 笔"}</strong>
    </span>
  </button>
  <div class="legend">
    {#each slices as s,i (s.key)}
      <button class="part" class:dim={active && active !== s} aria-pressed={active === s}
        aria-label={s.label + " " + percent(s.fraction) + " " + amount(s)}
        onclick={() => onSelect(s.key)}>
        <i style:background={palette[i]}></i><span>{s.label}</span><b class="num">{percent(s.fraction)}</b>
      </button>
    {:else}
      <p>{periodText}暂无{label}</p>
    {/each}
  </div>
</div>

<style>
  .breakdown {display:grid;grid-template-columns:1.12fr 1fr;align-items:center;gap:4%;min-height:206px}
  button {font:inherit;cursor:pointer;color:inherit;border:0;background:none;padding:0}
  .ring {display:grid;place-items:center;width:100%;max-width:215px;justify-self:center;position:relative;aspect-ratio:1;border-radius:50%;container-type:inline-size}
  svg {display:block;width:100%;fill:none;stroke-width:15;overflow:visible}
  .ring {background:radial-gradient(closest-side,color-mix(in srgb,var(--sky) 10%,transparent),transparent 85%)}
  circle {transition:opacity .24s,stroke-width .25s}
  .chosen {stroke-width:18}
  circle.dim {opacity:.23}
  .core {position:absolute;display:grid;place-items:center;gap:3px;width:65%;pointer-events:none}
  .core span,.part span {overflow:hidden;text-overflow:ellipsis;max-width:100%;white-space:nowrap}
  .core span,.legend p {color:var(--ink-muted);font-size:13px}
  .core strong {font-weight:500;font-size:clamp(14px,11cqw,23px);overflow-wrap:anywhere;max-width:100%}
  .core strong.long {font-size:clamp(12px,8cqw,16px)}
  .part {display:flex;align-items:center;width:100%;gap:8px;min-height:42px;font-size:14px;text-align:left;transition:opacity .2s}
  .part i {flex:none;width:9px;height:9px;border-radius:50%}
  .part b {margin-left:auto;font-size:13px;color:var(--ink-muted);font-weight:500}
  .part.dim {opacity:.76}
  .part[aria-pressed=true] {background:var(--mist2);border-radius:10px;box-shadow:0 0 0 4px var(--mist2)}
  .part[aria-pressed=true] b,.part:hover b {color:var(--ink)}
  @media(prefers-reduced-motion:no-preference){
    svg {animation:appear .32s cubic-bezier(.2,.75,.3,1)}
    @keyframes appear {from{opacity:.3;transform:scale(.93) rotate(-12deg)}}
  }
  @media(max-width:360px){.breakdown{gap:2%}.part{gap:5px;font-size:13px}}
  :global(:root[data-readable]) .part {font-size:16px;min-height:46px}
  :global(:root[data-readable]) .part b {font-size:15px}
</style>
