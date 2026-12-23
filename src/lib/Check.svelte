<script lang="ts">
  import { store } from "./store.svelte";
  import { buildAnnualReport } from "./annual";
  import { unlockedCount } from "./achievements.svelte";
  import { ACHIEVEMENTS } from "./achievements";
  import { FQ_LENGTH, loadFqResult, loadFqProgress } from "./fq-test";
  import FqTest from "./components/FqTest.svelte";
  import BadgeWall from "./components/BadgeWall.svelte";
  import Settings from "./components/Settings.svelte";
  import { isAndroid, updatePreview, showAndroidUpdate, updateLabel, androidUpdateState } from "./android-updater.svelte";
  import Sheet from "./components/Sheet.svelte";

  let { onNavigate }: { onNavigate: (tab: string) => void } = $props();
  let panel = $state<"profile" | "badges" | "test" | null>(null);
  let saved = $state(loadFqResult());
  let progress = $state(loadFqProgress());
  let resume = $state(false);
  const now = new Date();
  const report = $derived(buildAnnualReport(store, now.getFullYear(), now));
  const missing = $derived(store.assets.balanceConfirmed === false ? "设置现金余额"
    : !report.expenseCount ? "记录今年的支出" : !report.incomeCount ? "记录今年的收入" : "");
  const labels = ["储蓄率", "被动覆盖", "应急储备", "自由天数"];
  const colors = ["var(--sky)", "#aa9cf6", "#65c9b0", "#efbb76"];
  const scoreAngle = $derived(report.health.score*1.8+"deg");
  const status = $derived(report.health.score >= 85 ? "充足" : report.health.score >= 70 ? "稳健"
    : report.health.score >= 55 ? "平稳" : "值得关注");

  export function showPanel(value: "profile" | "badges") {
    panel = value;
  }
  function closeTest() {
    panel = null;
    saved = loadFqResult();
    progress = loadFqProgress();
  }
</script>

<div class="check">
  <header>
    <h1>财务自检</h1>
    <button class="profile" onclick={() => showPanel("profile")}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
      个人中心
    </button>
  </header>

  <section class="health vault-card">
    <div class="spread"><strong>财务健康分</strong><span>{now.getFullYear()} 年至今</span></div>
    <div class="meter" class:waiting={!!missing}>
      <svg viewBox="0 0 238 136" aria-hidden="true">
        <defs>
          <linearGradient id="health-colors" x1="0" y1="0" x2="1" y2="0">
            <stop stop-color="#b597ff"/><stop offset=".35" stop-color="#788fff"/>
            <stop offset=".68" stop-color="#6acefc"/><stop offset="1" stop-color="#73e9bd"/>
          </linearGradient>
          <radialGradient id="health-glow">
            <stop stop-color="white"/><stop offset=".34" stop-color="#80efff" stop-opacity=".8"/>
            <stop offset="1" stop-color="#81beff" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <path class="scale" d="M7 116a112 112 0 0 1 224 0" stroke="var(--ink-muted)" pathLength="100" stroke-dasharray=".01 2" />
        <path d="M19 116a100 100 0 0 1 200 0" stroke="var(--hairline-soft)" />
        {#if !missing && report.health.score > 0}
          <path class="arc aura" d="M19 116a100 100 0 0 1 200 0" stroke="url(#health-colors)" pathLength="100" stroke-dasharray={report.health.score + " 101"}/>
          <path class="arc" d="M19 116a100 100 0 0 1 200 0" stroke="url(#health-colors)" pathLength="100" stroke-dasharray={report.health.score + " 101"}/>
        {/if}
        <path class="ticks" d="M34 116a85 85 0 0 1 170 0" stroke="var(--ink-faint)" pathLength="100" stroke-dasharray=".2 3.8"/>
        {#if !missing}
          <g class="needle" style:--angle={scoreAngle}>
            <circle cx="19" cy="116" r="16" stroke="none" fill="url(#health-glow)" class="halo"/>
            <circle cx="19" cy="116" r="5.6" stroke="white" stroke-width="2" fill="#5986cc"/>
            <circle cx="19" cy="116" r="2.1" fill="white" stroke="none"/>
          </g>
        {/if}
      </svg>
      <div class="value">
        <b class="num">{missing ? "—" : report.health.score}</b>
        <span>{missing ? "待补充" : status}</span>
      </div>
    </div>
    {#if missing}
      <button class="guide" onclick={() => onNavigate(store.assets.balanceConfirmed === false ? "assets" : "dashboard")}>先{missing}，再看评分 ›</button>
    {:else}
      <div class="indicator legend"><span>指标</span><span>得分进度</span><span>实际值</span></div>
      {#each report.health.parts as part,i}
        <div class="indicator" aria-label={labels[i] + " " + part.note + "，得分 " + part.score + "/" + part.max}>
          <span>{labels[i]}</span>
          <span class="bar"><i style:width={100*part.score/part.max+"%"} style:--bar-color={colors[i]} style:--lag={i*70+"ms"}></i></span>
          <span class="num">{part.note}</span>
        </div>
      {/each}
      <details>
        <summary>评分依据</summary>
        <p>按今年收支和当前净值估算。储蓄率 50%、被动覆盖 100%、应急储备 12 个月、自由天数 3,650 天时，对应项目得满分。总分在各项相加后取整。</p>
        {#each report.health.parts as part,i}
          <div class="spread"><span>{labels[i]}</span>{part.score} / {part.max} 分</div>
        {/each}
      </details>
    {/if}
  </section>

  <section class="links vault-card">
    <button onclick={() => {resume = !saved && !!progress; panel = "test"}}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 22 8 12 22 2 8Z M2 8h20M8 8l4 14 4-14-4-6Z"/></svg>
      财商测试 <span>{saved ? "查看结果" : progress ? "继续 "+(progress.current+1)+" / "+progress.questions.length : FQ_LENGTH+" 题"}</span>›
    </button>
    {#if saved && progress}
      <button onclick={() => {resume = true; panel = "test"}}>继续上次重测 <span>{Math.min(progress.current + 1,progress.questions.length)} / {progress.questions.length}</span>›</button>
    {/if}
    <button onclick={() => showPanel("badges")}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="7"/><path d="M8 15 6 22l6-3 6 3-2-7"/></svg>
      徽章墙 <span>已点亮 {unlockedCount()} / {ACHIEVEMENTS.length}</span>›
    </button>
    {#if isAndroid || updatePreview}
      <button class="upgrade" onclick={showAndroidUpdate}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 14v4a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-4"/></svg>
        软件更新 <span class:fresh={androidUpdateState.available}>{updateLabel()}</span>›
      </button>
    {/if}
  </section>
  <FqTest open={panel === "test"} {resume} onClose={closeTest} />
  <Sheet open={panel === "badges"} title="徽章墙" wide onClose={() => (panel = null)}><BadgeWall /></Sheet>
  {#if panel === "profile"}<Settings open onClose={() => (panel = null)} />{/if}
</div>

<style>
  .check {max-width:640px;margin:auto;display:grid;gap:16px}
  header,.spread,.profile,.links button {display:flex;align-items:center;justify-content:space-between}
  h1 {font:200 28px "Alibaba PuHuiTi 2",var(--font-rounded);letter-spacing:.04em;margin:0}
  button {background:none;color:inherit;cursor:pointer;font:inherit;border:0;padding:0}
  .profile {gap:6px;border:1px solid var(--hairline);background:var(--mist);height:44px;border-radius:24px;padding:0 14px;font-size:14px;color:var(--ink-muted)}
  svg {fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round}
  button svg {width:19px;height:19px;stroke-width:1.7}
  .health,.links {padding:18px 20px;border-radius:24px;border-color:var(--hairline-soft)}
  .health {background:radial-gradient(ellipse at 50% 38%,color-mix(in srgb,var(--sky) 10%,transparent),transparent 68%),var(--mist)}
  .spread {font-size:13px;color:var(--ink-muted);line-height:1.8}
  .spread strong {color:var(--ink);font-weight:500;font-size:16px}
  .meter {width:min(240px,100%);margin:15px auto;position:relative}
  .meter svg {display:block;width:100%;stroke-width:13}
  .meter .ticks {stroke-width:2;opacity:.65}
  .meter .scale {stroke-width:1.8;opacity:.5}
  .meter .aura {stroke-width:23;opacity:.13}
  .needle {transform-origin:119px 116px;transform:rotate(var(--angle))}
  .meter svg {overflow:visible}
  .value {position:absolute;bottom:12px;width:100%;display:grid;justify-items:center;color:var(--sky-deep);font-size:14px}
  .value b {font-weight:300;font-size:56px;line-height:1.24;color:var(--ink)}
  .indicator {display:grid;grid-template-columns:70px 1fr minmax(76px,auto);align-items:center;gap:8px;min-height:37px;font-size:14px}
  .legend {font-size:12px;color:var(--ink-muted);min-height:22px}
  .legend span:last-child,.indicator .num {text-align:right}
  .bar {background:var(--hairline);height:7px;border-radius:8px;overflow:hidden}
  .bar i {height:100%;display:block;border-radius:8px;transform-origin:left;background:linear-gradient(90deg,color-mix(in srgb,var(--bar-color) 48%,transparent),var(--bar-color) 88%,color-mix(in srgb,var(--bar-color) 60%,white))}
  .guide {font-size:14px;min-height:44px;width:100%;color:var(--sky-deep)}
  details {border-top:1px solid var(--hairline);margin-top:12px;font-size:13px;color:var(--ink-muted);line-height:1.65}
  summary {padding:15px 0 0;cursor:pointer}
  .links {padding-block:0}
  .links button {width:100%;gap:10px;min-height:62px;font-size:16px}
  .links button+button {border-top:1px solid var(--hairline-soft)}
  .links button svg {color:var(--sky-deep)}
  .links button.upgrade svg,.links span.fresh {color:var(--income-gold)}
  .links span {margin-left:auto;color:var(--ink-muted);font-size:14px}
  :global(:root[data-readable]) h1 {font:500 26px var(--font-rounded)}
  @media(prefers-reduced-motion:no-preference) {
    .arc {animation:draw .92s cubic-bezier(.22,.68,.2,1)}
    .needle {animation:sweep .92s cubic-bezier(.22,.68,.2,1)}
    .halo {animation:breathe 2.8s ease-in-out infinite;transform-origin:19px 116px}
    .bar i {animation:grow .58s ease-out var(--lag) backwards}
    @keyframes sweep {from{transform:rotate(0deg)}}
    @keyframes breathe {50%{opacity:.58;transform:scale(.76)}}
    @keyframes draw {from{stroke-dasharray:0 101}}
    @keyframes grow {from{transform:scaleX(0)}}
  }
</style>
