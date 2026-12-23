<script lang="ts">
  import ChartComet from "./ChartComet.svelte";
  import { onMount } from "svelte";
  import type { assetAllocation } from "../asset-allocation";

  let {data,onSelect,onAdd}:{
    data:ReturnType<typeof assetAllocation>;
    onSelect:(key:string)=>void;
    onAdd:()=>void;
  }=$props();

  let root:HTMLElement;
  let visible=$state(false);
  let hover=$state("");
  const active=$derived(data.slices.find(s=>s.key===hover));
  const amount=$derived(active?.amount ?? data.total);
  const money=$derived("¥"+amount.toLocaleString("zh-CN",{maximumFractionDigits:2}));
  const uid=$props.id();
  onMount(()=>{
    const observer=new IntersectionObserver(([entry])=>visible=entry.isIntersecting);
    observer.observe(root);
    return ()=>observer.disconnect();
  });

  // 以 12 点为起点，按顺时针方向绘制。透明热区使用完整扇区的角度。
  function arc(start:number,end:number,gap=false) {
    const point=(turn:number)=>{
      const a=turn*Math.PI*2;
      return [84+61*Math.sin(a),84-61*Math.cos(a)].join(" ");
    };
    const span=end-start;
    if(span>=1) return "M84 23 A61 61 0 1 1 84 145 A61 61 0 1 1 84 23";
    const inset=gap ? Math.min(.004,span*.12) : 0;
    return "M"+point(start+inset)+" A61 61 0 "+(span-2*inset>.5?1:0)+" 1 "+point(end-inset);
  }
  function select(key:string) {
    hover="";
    onSelect(key);
  }
</script>

<section class="vault-card allocation" bind:this={root} class:visible aria-label="资产配置">
  <header>资产配置</header>
  {#if data.slices.length}
    <div class="layout">
      <div class="wheel">
        <svg viewBox="0 0 168 168" role="group" aria-label="资产占比">
          <circle cx="84" cy="84" r="80" fill="none" stroke="var(--hairline)" stroke-width=".8"/>
          <circle cx="84" cy="84" r="45" fill="none" stroke="var(--hairline-soft)"/>
          {#each data.slices as slice,i (slice.key)}
            {@const gradient=uid+"-arc-"+i}
            <defs>
              <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1" gradientUnits="userSpaceOnUse" gradientTransform="scale(168)">
                <stop stop-color="white" stop-opacity=".85"/>
                <stop offset=".32" stop-color={slice.color}/>
                <stop offset=".74" stop-color={slice.color} stop-opacity=".8"/>
                <stop offset="1" stop-color={slice.color} stop-opacity=".48"/>
              </linearGradient>
            </defs>
            <g class="piece" class:dim={!!active && active.key!==slice.key} class:focus={active?.key===slice.key} style:--delay={Math.min(i,8)*55+"ms"}>
              <path d={arc(slice.start,slice.end,true)} stroke={"url(#"+gradient+")"} stroke-width="21" fill="none"/>
              <path d={arc(slice.start,slice.end,true)} stroke={slice.color} stroke-width="1.5" transform="translate(-13.44 -13.44) scale(1.16)" fill="none"/>
            </g>
          {/each}
          <ChartComet center={84} radius={80} dual/>
          {#each data.slices as slice (slice.key)}
            <path class="target" d={arc(slice.start,slice.end)} fill="none" stroke="transparent" stroke-width="40"
              role="button" tabindex="0" aria-label={slice.label+" "+slice.pct+" 查看明细"}
              onpointerenter={()=>hover=slice.key} onpointerleave={()=>hover=""}
              onfocus={()=>hover=slice.key} onblur={()=>hover=""}
              onclick={()=>select(slice.key)}
              onkeydown={e=>{if(e.key==="Enter" || e.key===" "){e.preventDefault();select(slice.key)}}}/>
          {/each}
        </svg>
        <div class="center">
          <span>{active?.label ?? "总资产"}</span>
          <strong style:font-size={"min(18px, "+(92/money.length)+"cqw)"}>{money}</strong>
        </div>
      </div>
      <div class="legend">
        {#each data.slices as slice (slice.key)}
          <button class:current={active?.key===slice.key}
            onpointerenter={()=>hover=slice.key} onpointerleave={()=>hover=""}
            onfocus={()=>hover=slice.key} onblur={()=>hover=""}
            onclick={()=>select(slice.key)}>
            <i style:background={slice.color}></i>
            <span>{slice.label}</span>
            <b>{slice.pct}</b>
            <svg width="7" height="12" viewBox="0 0 7 12" aria-hidden="true"><path d="M1 1l5 5-5 5" fill="none" stroke="currentColor" stroke-linecap="round"/></svg>
          </button>
        {/each}
      </div>
    </div>
  {:else}
    <button class="empty" onclick={onAdd}>＋ 添加资产，查看配置占比</button>
  {/if}
</section>

<style>
  .allocation {padding:16px 20px 14px}
  header {font-size:16px;font-weight:500;padding-left:4px}
  .layout {display:grid;grid-template-columns:minmax(0,1.06fr) minmax(0,1fr);align-items:center;gap:16px;margin-top:6px}
  .wheel {container-type:inline-size;position:relative;width:100%;max-width:190px;justify-self:center;background:radial-gradient(circle,color-mix(in srgb,var(--sky) 8%,transparent),transparent 72%)}
  .wheel svg {display:block;width:100%;overflow:visible}
  .piece {transform-origin:84px 84px;pointer-events:none}
  .dim {opacity:.48}
  .focus {transform:scale(1.055)}
  .target {cursor:pointer;outline:none}
  .target:focus-visible {stroke:var(--ink);stroke-opacity:.13}
  .center {position:absolute;inset:0;display:grid;place-content:center;gap:4px;text-align:center;pointer-events:none}
  .center span {font-size:12px;color:var(--ink-muted);max-width:7em;justify-self:center;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  .center strong {font-weight:500;letter-spacing:-.025em;line-height:1.2;font-variant-numeric:tabular-nums}
  .legend {display:grid}
  button {cursor:pointer;border:0;background:none;font:inherit;font-size:14px;padding:0;color:var(--ink);min-height:40px}
  .legend button {display:grid;align-items:center;grid-template-columns:9px 1fr auto 7px;gap:8px;text-align:left;border-radius:8px}
  .legend span {overflow-wrap:anywhere}
  .legend .current {color:var(--sky-deep)}
  .legend i {width:9px;height:9px;border-radius:50%}
  .legend b {font-weight:500;font-variant-numeric:tabular-nums}
  .legend svg {color:var(--ink-faint)}
  .empty {margin-top:8px;color:var(--sky-deep)}
  @media(prefers-reduced-motion:no-preference) {
    .visible .piece {animation:assemble .55s cubic-bezier(.16,.85,.25,1) var(--delay) backwards;transition:transform .2s,opacity .2s}
    @keyframes assemble {from {transform:rotate(-35deg) scale(.76);opacity:0}}
  }
  @media(max-height:880px) {
    .allocation {padding-block:12px}
    .layout {margin-top:2px}
  }
  @media(max-height:770px) {
    .allocation {padding-block:10px}
    .wheel {max-width:145px}
    .legend button {min-height:36px}
  }
  @media(max-width:370px) {
    .allocation {padding-inline:12px}
    .layout {gap:10px}
    .legend button {gap:5px;font-size:13px}
  }
</style>
