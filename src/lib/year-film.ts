import type { AnnualReport } from "./annual";

export const duration = 16;

export function featuredYear(today: Date) {
  if (today.getMonth() === 11 && today.getDate() === 31) return today.getFullYear();
  if (today.getMonth() === 0 && today.getDate() <= 7) return today.getFullYear()-1;
  return null;
}

// 只把汇总数字交给绘制层，不读取备注、分类名称或当前资产快照。
export function yearFilm(report: AnnualReport, amounts: boolean) {
  const { scope, monthly, expenseCount, incomeCount, cost, revenue, net, passiveIncomeTotal } = report;
  if (typeof scope !== "number" || !expenseCount && !incomeCount) return null;
  const active = monthly.filter(m => m.income || m.expense);
  const peak = Math.max(1, ...active.flatMap(m => [m.expense,m.income]));
  const saved = active.filter(m => Math.round(m.income*100) > Math.round(m.expense*100)).length;
  const highest = active.slice().sort((a,b) => (b.income-b.expense)-(a.income-a.expense))[0];
  const highlight = saved ? highest.month+" 月的结余最多" : "有记录的月份里，支出都不低于收入";
  const yuan = (v: number) => "¥" + v.toLocaleString("zh-CN",{maximumFractionDigits:2});
  const percent = (v: number) => (v * 100).toFixed(1).replace(/\.0$/, "") + "%";
  const balance = Math.round(net*100);
  return {
    year: scope,
    bars: monthly.map(m => [m.income / peak, m.expense / peak]),
    scenes: [
      [String(scope), "我的年度回看", (expenseCount+incomeCount)+" 笔记录", "这一年，有 "+active.length+" 个月留下了足迹"],
      ["收支的节奏", "蓝色收入   /   橙色支出", saved+" 个月有结余",
        amounts ? "收入 "+yuan(revenue)+"   支出 "+yuan(cost) : "共记录 "+incomeCount+" 笔收入，"+expenseCount+" 笔支出"],
      [balance === 0 ? "收支持平" : balance > 0 ? "留给明天" : "这一年的开销",
        revenue > 0 ? (balance < 0 ? "支出占收入" : "储蓄率") : "已记支出",
        revenue > 0 ? percent(balance < 0 ? cost/revenue : net/revenue) : expenseCount+" 笔",
        amounts ? (balance < 0 ? "支出超出收入 " : "结余 ")+yuan(Math.abs(net)) : highlight],
      [passiveIncomeTotal > 0 ? "被动收入" : "写给明天", passiveIncomeTotal > 0 ? "占已入账收入" : "下一圈旅程",
        passiveIncomeTotal > 0 ? percent(passiveIncomeTotal/revenue) : String(scope+1),
        amounts && passiveIncomeTotal > 0 ? "已到账 "+yuan(passiveIncomeTotal) : "愿新的一年，多一点自由"]
    ]
  };
}
type Film = NonNullable<ReturnType<typeof yearFilm>>;
type Brush = CanvasRenderingContext2D;
const tau = Math.PI*2;
const clamp = (v:number) => Math.max(0,Math.min(1,v));
function orb(c:Brush, x:number, y:number, r:number, fill:string|CanvasGradient) {
  c.beginPath(); c.arc(x,y,r,0,tau); c.fillStyle = fill; c.fill();
}

function planet(c:Brush, t:number) {
  c.save();
  c.translate(180,308); c.rotate(-.32);
  const r = 86 + 4*Math.sin(t*1.5);
  const aura=c.createRadialGradient(0,0,r*.75,0,0,163);
  aura.addColorStop(0,"#3999e680"); aura.addColorStop(1,"#2850e000");
  orb(c,0,0,163,aura);
  const opacity=c.globalAlpha;
  function orbits(front:boolean) {
    for (let i=0;i<2;i++) {
      c.save();
      if (i) c.rotate(.57);
      const rx=i?138:155, ry=i?44:38;
      c.strokeStyle=i?"#fec38866":"#9ceaff66";
      c.lineWidth=.75;
      c.beginPath(); c.ellipse(0,0,rx,ry,0,front?0:Math.PI,front?Math.PI:tau); c.stroke();
      for (let j=44;j>=0;j--) {
        const a=(t*(i?-1.68:1.32) - j*.021*(i?-1:1)) + i*2.7;
        if ((Math.sin(a)>=0)!==front) continue;
        const x=Math.cos(a)*rx,y=Math.sin(a)*ry;
        const color=i?"#ffc180":"#6edbff";
        c.globalAlpha=opacity*(1-j/45)**2;
        if (!j) {
          c.shadowBlur=22; c.shadowColor=color;
          orb(c,x,y,5,color); orb(c,x,y,3.4,"white"); c.shadowBlur=0;
        } else orb(c,x,y,2.7*(1-j/45),color);
      }
      c.restore();
    }
  }
  orbits(false);
  const sphere=c.createRadialGradient(-r*.53,-r*.65,2,0,0,r);
  ["#fff1cf","#7cd4fc","#3769b1","#152759","#0b1230","#477ec4"].forEach((s,i)=>sphere.addColorStop([0,.17,.42,.72,.96,1][i],s));
  orb(c,0,0,r,sphere);
  c.save(); c.clip();
  // 球面经纬采样，背面的星点由球体遮挡。
  for (let i=0;i<360;i++) {
    const lat=Math.asin((i+.5)/180-1), lon=i*2.4+t*.32;
    if (Math.sin(lon)<0) continue;
    orb(c,r*Math.cos(lat)*Math.cos(lon),r*Math.sin(lat),.7,"#c1eaff88");
  }
  c.restore();
  orbits(true); c.restore();
}

export function drawFilm(c:Brush, film:Film, t:number) {
  const scene=Math.min(3,Math.floor(t/4)), u=t-scene*4;
  c.save(); c.scale(c.canvas.width/360,c.canvas.height/640);
  const bg=c.createLinearGradient(0,0,330,640);
  bg.addColorStop(0,"#080f22"); bg.addColorStop(.55,"#132240"); bg.addColorStop(1,"#080c1a");
  c.fillStyle=bg; c.fillRect(0,0,360,640);
  for (let i=1;i<=145;i++) {
    c.globalAlpha=.5+.4*Math.sin(t*1.6+i*23);
    orb(c,(i*137.47+t*(i%5+1))%360,(i*i*15.97+640-t*(i%4+1))%640,i%13?.65:1.35,"#cbeaff");
  }
  c.globalAlpha=1;
  c.textAlign="center"; c.textBaseline="middle";
  function write(text:string,y:number,size:number,color="#f6f5ec",weight=500) {
    c.font=weight+' '+size+'px "Microsoft YaHei", sans-serif'; c.fillStyle=color;
    c.fillText(text,180,y,318);
  }
  write("自 由 日 记    /    "+film.year,50,12,"#b4cde7");
  const bars = scene===1 ? clamp(u*2)*clamp((4-u)*2) : 0;
  if (bars<1) { c.save(); c.globalAlpha=1-bars; planet(c,t); c.restore(); }
  if (bars) {
    c.save(); c.globalAlpha=bars;
    for (const [i,pair] of film.bars.entries()) {
      const x=37+i*26;
      for (const [k,value] of pair.entries()) {
        const h=value*162*(1-(1-clamp((u-.13-i*.058)*1.6))**3);
        c.fillStyle=k?"#ffab73":"#7ddaff";
        c.fillRect(x-8+k*9,386-h,7,h);
      }
      c.fillStyle="#c6d7f4"; c.font="11px sans-serif"; c.fillText(String(i+1),x,403);
    }
    c.restore();
  }
  const fade=(scene===0 ? 1 : clamp(u*3.4))*(scene===3 ? 1 : clamp((4-u)*3.4));
  c.save(); c.globalAlpha=fade; c.translate(0,10*(1-fade));
  const [title,sub,number,caption]=film.scenes[scene];
  write(title,120,scene?30:46,"#fff3d9",600); write(sub,167,16,"#bbd9fb");
  write(number,473,34,"#ffdb9f",600); write(caption,521,15);
  c.restore();
  for (let i=0;i<4;i++) {
    c.fillStyle="#ffffff33"; c.fillRect(62+i*60,590,55,2);
    c.fillStyle="#ffdfae"; c.fillRect(62+i*60,590,55*clamp(t/4-i),2);
  }
  c.restore();
}
