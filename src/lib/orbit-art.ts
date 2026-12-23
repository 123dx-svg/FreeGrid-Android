// 静态星球只绘制一次。星环光点直接使用 GridState，避免再算一次天数或换算单位。
import type { GridState } from "./freedom-math";

const TAU = 2 * Math.PI;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => x * x * (3 - 2 * x);

function randomSequence() {
  let seed = 712821;
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function textureNoise(random: () => number) {
  const values = Float32Array.from({ length: 256 * 256 }, random);
  const at = (x: number, y: number) => values[(x & 255) + ((y & 255) << 8)];
  return (x: number, y: number) => {
    const a = Math.floor(x), b = Math.floor(y);
    const u = smooth(x - a), v = smooth(y - b);
    return (at(a,b) * (1-u) + at(a+1,b) * u) * (1-v)
      + (at(a,b+1) * (1-u) + at(a+1,b+1) * u) * v;
  };
}

// 依据球面法线绘制晨昏线，边缘大气散射，夜面保留少量暖色灯光。
function paintGlobe(ctx: CanvasRenderingContext2D) {
  const random = randomSequence();
  const noise = textureNoise(random);
  const radius = 120;
  const image = ctx.createImageData(radius * 2, radius * 2);
  for (let j = 0; j < image.height; j++) {
    for (let i = 0; i < image.width; i++) {
      const x = (i + 0.5) / radius - 1, y = (j + 0.5) / radius - 1;
      const r2 = x*x + y*y;
      if (r2 > 1) continue;
      const z = Math.sqrt(1-r2);
      const sun = -0.74*x - 0.59*y - 0.36*z;
      const light = clamp(sun + 0.09);
      const rim = Math.pow(r2, 8);
      const haze = rim * (0.24 + light) + Math.pow(r2, 2) * light * 0.4;
      // 经纬度纹理在地平线处随透视自然压缩。
      const u = 9 + Math.atan2(x,z)*3, v = 17 + Math.asin(y)*4;
      const w = noise(u,v) * 2;
      const terrain = noise(u+w,v) * 0.42 + noise(2*u,2*v+w) * 0.24
        + noise(5*u,5*v) * 0.17 + noise(12*u,12*v) * 0.1 + random()*0.07;
      const cloud = clamp((terrain-0.45)*5.5);
      const city = sun < 0.06 && terrain > 0.54 && random() < 0.065 ? random() ** 2 : 0;
      const specular = Math.pow(clamp(-x*0.77 - y*0.61 + z*0.19), 48);
      const tint = light * (0.3 + cloud * 0.7);
      const p = (j * image.width + i) * 4;
      image.data[p] = 5 + tint*96 + haze*134 + specular*180 + city*245;
      image.data[p+1] = 11 + tint*148 + light*22 + haze*206 + specular*160 + city*169;
      image.data[p+2] = 29 + tint*158 + light*67 + haze*235 + specular*120 + city*69;
      image.data[p+3] = 255*clamp((1-r2)*radius);
    }
  }
  // putImageData 会覆盖矩形区域内的透明像素。先画到小画布，叠放时保留球外星尘和光晕。
  const globe = document.createElement("canvas");
  globe.width = image.width;
  globe.height = image.height;
  globe.getContext("2d")!.putImageData(image, 0, 0);
  ctx.save();
  ctx.resetTransform();
  ctx.drawImage(globe, 240, 240);
  ctx.restore();
}

let backdrop: HTMLCanvasElement | undefined;

function makeBackdrop() {
  const layer = document.createElement("canvas");
  layer.width = layer.height = 720;
  const ctx = layer.getContext("2d")!;
  ctx.setTransform(3,0,0,3,360,360);
  const glow = ctx.createRadialGradient(-17,-18,10,0,0,100);
  glow.addColorStop(0, "#a2e2ffed");
  glow.addColorStop(0.35, "#549dff80");
  glow.addColorStop(0.54, "#3979e62b");
  glow.addColorStop(1, "#305ad900");
  ctx.fillStyle = glow;
  ctx.fillRect(-110,-110,220,220);

  const random = randomSequence();
  for (let i=0; i<460; i++) {
    const a = TAU*random(), d = 44+random()*73, s = random()**4;
    ctx.fillStyle = "rgba(174,209,255," + (0.08 + 0.64*s) * clamp((115-d)/25) + ")";
    ctx.fillRect(Math.cos(a)*d,Math.sin(a)*d,0.35+s*0.7,0.35+s*0.7);
  }

  // 环的远侧先画，近侧再盖过球面。共享轨道倾角与投影比例。
  ctx.rotate(-Math.PI/6);
  for (const front of [false, true]) {
    const start = front ? 0 : Math.PI;
    for (const [r, width, alpha] of [[53,0.4,0.44],[60,2,0.09],[65,6,0.13],[70,1,0.64],
      [73,0.45,0.6],[76,1.4,0.17],[80,0.45,0.44],[93,0.32,0.6],[104,0.35,0.24]]) {
      const g = ctx.createLinearGradient(-r,0,r,0);
      g.addColorStop(0, "#97e4ff");
      g.addColorStop(0.35, "#d4edff");
      g.addColorStop(0.55, "#9cb6ff");
      g.addColorStop(0.85, "#ffc97d");
      g.addColorStop(1, "#fff2ce");
      ctx.beginPath();
      ctx.ellipse(0,0,r,r*0.32,0,start,start+Math.PI);
      ctx.strokeStyle = g;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    for (let i=0; i<1850; i++) {
      const a = start + random()*Math.PI;
      const r = 69 + (random()+random()-1)*20;
      const size = 0.16 + 0.57*random()**3;
      ctx.globalAlpha = 0.07 + random()*0.57;
      ctx.fillStyle = Math.cos(a) > 0.45 ? "#ffe4b4" : "#c8eaff";
      ctx.fillRect(r*Math.cos(a), r*Math.sin(a)*0.32, size*1.7, size);
    }
    ctx.globalAlpha = 1;
    if (!front) paintGlobe(ctx);
  }
  return layer;
}

export function drawOrbit(canvas: HTMLCanvasElement, grid: GridState) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  backdrop ??= makeBackdrop();
  ctx.setTransform(1,0,0,1,0,0);
  ctx.clearRect(0,0,720,720);
  ctx.drawImage(backdrop,0,0);
  ctx.setTransform(3,0,0,3,360,360);
  ctx.rotate(-Math.PI/6);
  // 外圈从左端起顺时针排布，一格一个点，沿用原网格先金后蓝的顺序。
  for (let i=0; i<grid.count; i++) {
    const a = Math.PI + TAU*i/grid.count;
    ctx.fillStyle = i < grid.blueDays ? "#ffbf55" : "#69dcff";
    ctx.beginPath();
    ctx.arc(90*Math.cos(a), 45*Math.sin(a), grid.count <= 100 ? 1.2 : grid.count <= 220 ? 0.94 : 0.55, 0, TAU);
    ctx.fill();
  }
}
