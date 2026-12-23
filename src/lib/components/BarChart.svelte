<script lang="ts">
  // 纯 SVG 月度柱状图:每月「收入 / 支出」并排双柱。像素空间自适应(bind:clientWidth)。
  import type { MonthlyOps } from "../annual";

  let {
    data,
    height = 156,
    incomeColor = "var(--sky-deep)",
    expenseColor = "var(--flame)",
  }: {
    data: MonthlyOps[];
    height?: number;
    incomeColor?: string;
    expenseColor?: string;
  } = $props();

  let w = $state(600);
  const labelH = 20;
  const topPad = 8;

  const geo = $derived.by(() => {
    const chartH = height - labelH - topPad;
    const max = Math.max(1, ...data.map((d) => Math.max(d.income, d.expense)));
    const groupW = data.length > 0 ? w / data.length : w;
    const barW = Math.max(3, Math.min(14, groupW * 0.28));
    const gap = Math.max(2, groupW * 0.08);
    return data.map((d, i) => {
      const cx = i * groupW + groupW / 2;
      const incH = (d.income / max) * chartH;
      const expH = (d.expense / max) * chartH;
      const baseY = topPad + chartH;
      return {
        month: d.month,
        incX: cx - barW - gap / 2,
        expX: cx + gap / 2,
        barW,
        incY: baseY - incH,
        expY: baseY - expH,
        incH,
        expH,
        baseY,
        labelX: cx,
      };
    });
  });

  let selection = $state.raw<MonthlyOps | null>(null);
  const selected = $derived(data.find(d => d === selection));
  const money = (amount:number) => "¥" + amount.toLocaleString("zh-CN",{maximumFractionDigits:2});
  const hasData = $derived(data.some((d) => d.income > 0 || d.expense > 0));
</script>

<div class="bar-wrap">
  <div class="bar-legend">
    {#if selected}<strong>{selected.month} 月</strong>{/if}
    <span class="bl-item"><span class="bl-dot" style="background:{incomeColor}"></span>收入{selected ? " " + money(selected.income) : ""}</span>
    <span class="bl-item"><span class="bl-dot" style="background:{expenseColor}"></span>支出{selected ? " " + money(selected.expense) : ""}</span>
    {#if !selected && hasData}<span class="help">点按月份查看金额</span>{/if}
  </div>
  <div class="bars" style="height:{height}px" bind:clientWidth={w}>
    {#if hasData}
      <div class="months">
        {#each data as item (item.month)}
          <button aria-pressed={selected === item} aria-label={item.month+" 月收入 "+money(item.income)+"，支出 "+money(item.expense)}
            onclick={() => selection = item === selected ? null : item}></button>
        {/each}
      </div>
    {:else}<p>这段时间没有收支记录</p>{/if}
    <svg width={w} {height} role="img" aria-label="月度收入支出柱状图">
      {#if hasData}
        {#each geo as g (g.month)}
          {#if g.incH > 0}
            <rect x={g.incX} y={g.incY} width={g.barW} height={g.incH} rx="2" fill={incomeColor} />
          {/if}
          {#if g.expH > 0}
            <rect x={g.expX} y={g.expY} width={g.barW} height={g.expH} rx="2" fill={expenseColor} />
          {/if}
          <text x={g.labelX} y={height - 6} text-anchor="middle" class="m-label">{g.month}</text>
        {/each}
      {/if}
    </svg>
  </div>
</div>

<style>
  .bar-wrap {
    display: flex;
    flex-direction: column;
    gap: var(--sp-sm);
  }
  .bar-legend {
    display: flex;
    gap: 8px 13px;
    flex-wrap:wrap;
    align-items:center;
    min-height:24px;
    font-size:13px;
    font-variant-numeric:tabular-nums;
  }
  .bl-item {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    color: var(--ink-muted);
  }
  .bl-dot {
    width: 9px;
    height: 9px;
    border-radius: 3px;
  }
  .bars {
    width: 100%;position:relative;
  }
  .months {position:absolute;inset:0;display:flex}
  .months button {flex:1;min-width:0;border:none;background:transparent;padding:0;border-radius:8px;cursor:pointer}
  .months button[aria-pressed=true] {background:color-mix(in srgb,var(--sky) 13%,transparent)}
  .help,p {color:var(--ink-muted);font-size:12px;margin-left:auto}
  p {position:absolute;inset:40% 0 auto;text-align:center}
  svg {
    position:relative;pointer-events:none;
    display: block;
    overflow: visible;
  }
  .m-label {
    font-family: var(--font-mono);
    font-size: 12px;
    fill: var(--ink-muted);
  }
</style>
