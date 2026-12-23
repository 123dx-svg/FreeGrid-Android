import { percent, type Review, type Chapter } from "./year-review";

export const secondsPerPage = 4;
type Brush = CanvasRenderingContext2D;
const tau = Math.PI*2;
const clamp = (v:number) => Math.max(0,Math.min(1,v));
function orb(c:Brush, x:number, y:number, r:number, fill:string|CanvasGradient) {
  c.beginPath(); c.arc(x,y,r,0,tau); c.fillStyle = fill; c.fill();
}

function planet(c:Brush, t:number) {
  c.save();
  c.translate(180,336); c.rotate(-.32);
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


const gold="#ffce8b", sky="#82d9ff", coral="#ff9d7d", mint="#7be3c8", lavender="#bca7ff";
const palette:Record<Chapter["graphic"]["kind"],[string,string,string]>={
  clock:["#c9c3ff","#0e102b","#453e92"],
  frequent:["#f7bc91","#241622","#894f48"],
  calendar:[mint,"#0b2025","#1b675c"],
  positions:[sky,"#0a1c32","#34578a"],
  letter:["#ffe2a3","#151426","#795263"],
  planet:[gold,"#101c39","#38619d"],
  months:[sky,"#091b30","#195b80"],
  categories:[lavender,"#19152f","#533e91"],
  dots:[coral,"#221420","#88463f"],
  passive:[mint,"#071e29","#126962"],
  comparison:[gold,"#251b25","#825333"],
  horizon:[gold,"#131733","#945a76"],
};

// 预览、单页图片和整段分享共用同一画布。t 是当前页的入场时间，不负责翻页。
export function drawPage(c:Brush, review:Review, index:number, t:number) {
  const page=review.pages[index];
  const g=page.graphic;
  const [accent,base,glow]=palette[g.kind];
  const p=1-Math.pow(1-clamp(t/.82),3);
  const white="#f8f9ff", muted="#c6cee3";
  c.save();
  c.scale(c.canvas.width/360,c.canvas.height/640);
  const bg=c.createLinearGradient(0,0,340,640);
  bg.addColorStop(0,base); bg.addColorStop(.56,base); bg.addColorStop(1,"#070b18");
  c.fillStyle=bg; c.fillRect(0,0,360,640);
  const light=c.createRadialGradient(287,268,0,287,268,324);
  light.addColorStop(0,glow+"98");light.addColorStop(1,glow+"00");
  c.fillStyle=light;c.fillRect(0,0,360,640);
  function text(s:string,x:number,y:number,size:number,color=white,weight=500,align:CanvasTextAlign="center",max=310) {
    c.textAlign=align; c.textBaseline="middle"; c.fillStyle=color;
    c.font=weight+' '+size+'px "PingFang SC","Microsoft YaHei",sans-serif';
    c.fillText(s,x,y,max);
  }
  function line(x:number,y:number,x2:number,y2:number,color:string,width=1) {
    c.beginPath(); c.moveTo(x,y);c.lineTo(x2,y2);
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  function star(x:number,y:number,r:number,color:string) {
    c.beginPath();
    for (let i=0;i<8;i++) {
      const a=tau*i/8, radius=i%2?r*.22:r;
      c.lineTo(x+Math.sin(a)*radius,y+Math.cos(a)*radius);
    }
    c.closePath(); c.fillStyle=color; c.fill();
  }
  for(let i=1;i<145;i++) {
    const x=(i*137.47+index*79)%360, y=(i*i*15.97+index*37)%640;
    c.globalAlpha=(.32+.21*Math.sin(t*1.6+i*23))*(g.kind==="planet"?1:.58);
    if(i%17===0)star(x,y,4,white);
    else orb(c,x,y,i%6?.63:1.05,white);
  }
  c.globalAlpha=1;
  function label(x:number,y:number,color:string,s:string) {
    orb(c,x,y,3.6,color);text(s,x+10,y,12,muted,500,"left");
  }
  if (g.kind==="planet") planet(c,t+.5);
  if (g.kind==="clock") {
    const cx=180,cy=331;
    const moon=c.createLinearGradient(130,250,205,390);
    moon.addColorStop(0,"#eeeaff"); moon.addColorStop(1,"#7770da");
    orb(c,cx,cy,110,"#ffffff0c");
    orb(c,cx,cy,93,"#191a42");
    orb(c,198,287,20,moon);orb(c,206,280,18,"#191a42");
    for(let i=0;i<60;i++) {
      const a=tau*i/60;
      const r=i%5?99:94;
      line(cx+r*Math.sin(a),cy-r*Math.cos(a),cx+103*Math.sin(a),cy-103*Math.cos(a),i%5?"#ffffff50":accent,i%5?1:2);
    }
    for(const [v,r,w] of [[g.minute/720,51,5],[g.minute/60,78,2]]) {
      const a=tau*(v-.25*(1-p));
      line(cx,cy,cx+r*Math.sin(a),cy-r*Math.cos(a),white,w);
    }
    orb(c,cx,cy,5,gold);
    star(64,264,8,gold);star(285,414,5,white);
  }
  if(g.kind==="frequent") {
    g.rows.forEach((row,i)=>{
      const y=324+(i-(g.rows.length-1)/2)*77;
      text(row.name,33,y-14,16,white,600,"left");
      text(row.count+" 笔",327,y-14,14,accent,500,"right");
      c.lineCap="round";
      line(38,y+14,322,y+14,"#ffffff14",12);
      line(38,y+14,38+284*p*row.count/g.rows[0].count,y+14,[coral,gold,lavender][i],12);
      c.lineCap="butt";
    });
  }
  if(g.kind==="calendar") {
    const habit=g.trail;
    g.months.forEach((active,i)=>{
      const x=habit?42+i*25:66+i%4*76, y=habit?358-95*i/11:248+Math.floor(i/4)*76;
      const lit=active && p>i/13;
      if (habit && i) line(x-25,y+95/11,x,y,lit && g.months[i-1]?mint:"#ffffff3d",2);
      if(lit) {
        c.shadowBlur=20;c.shadowColor=mint;
        orb(c,x,y,habit?6:22,mint);c.shadowBlur=0;
      } else orb(c,x,y,habit?4:22,"#345058");
      if (lit && habit) star(x,y-20,6,gold);
      text(String(i+1),x,habit?y+25:y,habit?12:15,lit&&!habit?"#0b2025":muted,600);
    });
    text(g.caption,180,457,13,muted);
  }
  if (g.kind==="positions") {
    const bands=[g.up,g.flat,g.total-g.up];
    const colors=[mint,lavender,coral];
    let x=32;
    for(const [i,n] of bands.entries()) {
      const w=296*n/g.total;
      c.fillStyle=colors[i];c.fillRect(x,312,Math.max(0,w*p-1),22);
      x+=w;
      text(["浮盈","持平","浮亏"][i],80+100*i,385,14,muted);
      text(n+" 项",80+100*i,417,21,colors[i],600);
    }
    const trend=g.up===g.total?1:g.up===0?-1:0;
    c.save();
    c.translate(180,251);
    c.rotate((1-trend)*Math.PI/2);
    for(let i=0;i<3;i++) {
      c.beginPath();
      c.moveTo(0,-34+i*24);c.lineTo(35,-6+i*24);c.lineTo(0,-19+i*24);c.lineTo(-35,-6+i*24);
      c.closePath();c.fillStyle=sky;c.globalAlpha=p*(.95-.26*i);c.fill();c.globalAlpha=1;
    }
    c.restore();
  }
  if(g.kind==="letter") {
    line(35,225,155,225,"#ffdaa178");line(205,225,325,225,"#ffdaa178");star(180,225,10,accent);
    g.lines.forEach((s,i)=>{
      const q=clamp(t*2.6-i*.26);
      c.globalAlpha=q;
      text(s,180,332+(i-(g.lines.length-1)/2)*38+10*(1-q),17,white);
    });
    c.globalAlpha=1;
    const y=449;
    line(155,y-14,205,y-14,accent);line(155,y+14,205,y+14,accent);
    for(const x of [155,205]) {line(x,y-14,x,y+14,accent);line(x,y-14,180,y+2,accent);}
    star(180,y+2,5,gold);
  }
  if (g.kind==="months" || g.kind==="comparison") {
    const compare=g.kind==="comparison";
    const bars=compare ? g.bars : g.pairs.map(([a,b],i)=>[i+1,a,b]);
    const colors=compare ? ["#b3b4d4",gold] : [sky,coral];
    label(113,228,colors[0],compare?String(g.years[0])+" 年":"收入");
    label(201,228,colors[1],compare?String(g.years[1])+" 年":"支出");
    for(let j=0;j<=4;j++)line(24,418-j*39,336,418-j*39,j?"#ffffff1a":"#ffffff48");
    const step=312/bars.length, width=Math.min(18,step*.29);
    if (compare) {
      for (const k of [1,2]) {
        const color=colors[k-1];
        c.beginPath();
        for (const [i,row] of bars.entries()) {
          c.lineTo(24+(i+.5)*step,418-row[k]*156*p);
        }
        c.strokeStyle=color;
        c.lineWidth=k===1?1.8:2.6;
        c.setLineDash(k===1?[4,4]:[]);
        c.stroke();
        c.setLineDash([]);
        for (const [i,row] of bars.entries()) {
          orb(c,24+(i+.5)*step,418-row[k]*156*p,3.6,color);
        }
      }
    }
    bars.forEach(([m,a,b],i)=>{
      const x=24+(i+.5)*step;
      const isBest=g.kind==="months" && m===g.best+1;
      if(isBest) {
        c.fillStyle="#ffffff12";c.fillRect(x-step/2+1,253,step-2,199);
        star(x,250,6,gold);
      }
      if (!compare) [a,b].forEach((v,k)=>{
        if(!v)return;
        const top=418-Math.max(2,v*156*p);
        const fill=c.createLinearGradient(0,top,0,435);
        fill.addColorStop(0,colors[k]); fill.addColorStop(1,colors[k]+"60");
        c.fillStyle=fill;c.fillRect(x+(k ? 1:-width-1),top,width,418-top);
      });
      text(String(m),x,438,12,isBest?gold:muted,isBest?700:400);
    });
  }
  if(g.kind==="categories") {
    const colors=[lavender,sky,gold,"#aaa4bd"];
    const cx=180,cy=302;
    let start=-Math.PI/2;
    g.parts.forEach(({share,label},i)=>{
      const size=tau*share, gap=g.parts.length===1?0:Math.min(size*.12,.021);
      c.beginPath();c.arc(cx,cy,79,start+gap,start+gap+(size-2*gap)*p);
      c.strokeStyle=colors[i];c.lineWidth=24;c.stroke();
      start+=size;
      const x=i%2?193:32,y=428+Math.floor(i/2)*28;
      orb(c,x,y,4,colors[i]);text(label,x+11,y,13,white,500,"left",75);
      text(percent(share),x+133,y,13,colors[i],600,"right");
    });
    text(g.parts[0].label,cx,cy-11,21,white,600);
    text("支出第一",cx,cy+16,12,muted);
  }
  if (g.kind==="dots") {
    for (const [i,fraction] of [g.fraction,g.spent].entries()) {
      const color=i?coral:gold;
      const x=97+i*166;
      const n=Math.round(fraction*100);
      text(i?"金额占比":"笔数占比",x,239,14,muted);
      for(let j=0;j<100;j++) {
        const selected=j<n || (j===0 && n===0);
        orb(c,x-63+(j%10)*14,269+Math.floor(j/10)*14,(selected?(n===0?2.5:5):3.5)*clamp(p*2-j/100),selected?color:"#ffffff36");
      }
      text(percent(fraction),x,439,25,color,600);
    }
    line(172,330,187,330,white,1.5);
    line(182,325,187,330,white,1.5);
    line(182,335,187,330,white,1.5);
  }
  if(g.kind==="passive") {
    // 把入账占比画成月相，用圆弓形面积对应比例。
    const cx=180,cy=322,r=103;
    const halo=c.createRadialGradient(cx,cy,r*.6,cx,cy,154);
    halo.addColorStop(0,mint+"50");halo.addColorStop(1,mint+"00");
    orb(c,cx,cy,154,halo);orb(c,cx,cy,r,"#0b2630");
    c.save();c.clip();
    let low=-1,high=1;
    for(let n=0;n<16;n++){
      const y=(low+high)/2;
      const area=(Math.acos(y)-y*Math.sqrt(1-y*y))/Math.PI;
      if(area>g.ratio*p) low=y; else high=y;
    }
    const y=cy+r*high;
    const fill=c.createLinearGradient(0,y,0,cy+r+1);
    fill.addColorStop(0,mint);fill.addColorStop(1,"#1777a6");
    c.fillStyle=fill;c.fillRect(cx-r,y,r*2,cy+r-y);line(cx-r,y,cx+r,y,white,1.6);
    c.restore();
    for (let i=0;i<12;i++) {
      const a=tau*i/12-Math.PI/2;
      const active=g.months.includes(i);
      c.beginPath();
      c.arc(cx,cy,111,a-.222,a+.222);
      c.lineWidth=4;
      c.strokeStyle=active?mint:"#ffffff3b";
      c.stroke();
      text(String(i+1),cx+129*Math.cos(a),cy+129*Math.sin(a),12,active?mint:muted);
    }
    c.shadowBlur=6;
    c.shadowColor="#0b2630";
    text(g.months.length+" 个月",cx,cy-10,27,white,600);
    text("有被动收入",cx,cy+20,13,white);
    c.shadowBlur=0;
  }
  if (g.kind==="horizon") {
    const sunrise=c.createRadialGradient(180,363,12,180,363,200);
    sunrise.addColorStop(0,"#ffbd80"); sunrise.addColorStop(.44,"#fb918795");sunrise.addColorStop(1,"#ff858500");
    c.fillStyle=sunrise;c.fillRect(0,170,360,280);
    const sun=c.createLinearGradient(0,250,0,390);
    sun.addColorStop(0,"#fffbd7");sun.addColorStop(1,"#ffae73");
    orb(c,180,366-51*p,58,sun);
    for(let k=0;k<4;k++) {
      c.beginPath();c.moveTo(0,476);
      for(let x=0;x<=360;x++) {
        const y=342+27*k+Math.sin(x*.026+k*2)*16+Math.sin(x*.069+k)*4-Math.abs(180-x)*.31;
        c.lineTo(x,y+(1-p)*12*k);
      }
      c.lineTo(360,476);c.closePath();
      const hill=c.createLinearGradient(0,320+k*22,0,476);
      hill.addColorStop(0,["#a8616c","#674366","#372e54","#161932"][k]);hill.addColorStop(1,"#0c1023");
      c.fillStyle=hill;c.fill();
    }
    const haze=c.createLinearGradient(0,420,0,480);
    haze.addColorStop(0,"#0c102300"); haze.addColorStop(1,"#0c1023");
    c.fillStyle=haze; c.fillRect(0,420,360,60); c.fillStyle="#0c1023"; c.fillRect(0,480,360,160);
  }

  star(29,38,8,accent);
  text(review.year+"   /   年度回看",46,38,13,muted,500,"left");
  text(page.label,334,38,13,accent,600,"right");
  line(26,66,334,66,"#ffffff28");
  c.save(); c.translate(0,(1-p)*9);
  text(page.title,180,109,21,white,500);
  text(page.value,180,163,46,accent,700);
  c.restore();
  text(page.subtitle,180,509,17,white,600);
  text(page.detail,180,543,14,muted);
  line(26,581,334,581,"#ffffff28");
  text("自 由 日 记",26,607,12,muted,500,"left");
  const pageNo=(n:number)=>String(n).padStart(2,"0");
  text(pageNo(index+1)+"   /   "+pageNo(review.pages.length),334,607,12,muted,500,"right");
  c.restore();
}
