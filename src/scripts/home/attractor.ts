// Integrate the Lorenz system once. The two layers let particles move
// along the computed orbit without redrawing the full path every frame.
const base = document.querySelector<HTMLCanvasElement>('#lorenz-base')!;
const light = document.querySelector<HTMLCanvasElement>('#lorenz-light')!;
const stage = base.parentElement!;
const control = stage.parentElement!.querySelector('button')!;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const bg = base.getContext('2d')!;
const fg = light.getContext('2d')!;
const points: number[][] = [];
const xy: [number, number][] = [];
const field = (x:number,y:number,z:number) => [10*(y-x), x*(28-z)-y, x*y-8*z/3];
let x = .1, y = 1, z = 1;
const dt = .008;
for (let n = -850; n < 14100; n++) {
  const a = field(x,y,z);
  const b = field(x+a[0]*dt/2,y+a[1]*dt/2,z+a[2]*dt/2);
  const c = field(x+b[0]*dt/2,y+b[1]*dt/2,z+b[2]*dt/2);
  const d = field(x+c[0]*dt,y+c[1]*dt,z+c[2]*dt);
  x += dt/6*(a[0]+2*b[0]+2*c[0]+d[0]);
  y += dt/6*(a[1]+2*b[1]+2*c[1]+d[1]);
  z += dt/6*(a[2]+2*b[2]+2*c[2]+d[2]);
  if (n >= 0) { points.push([x,y,z-24]); xy.push([0,0]); }
}

let yaw=0, tilt=0;
let distance=0, last=0, frame=0;
let visible = true, paused = reduce.matches;
function paths() {
  bg.clearRect(0,0,660,390);
  const angle = .8+yaw;
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const ink = bg.createLinearGradient(60,300,570,90);
  ink.addColorStop(0,'#ff5624'); ink.addColorStop(.39,'#ff8338');
  ink.addColorStop(.69,'#ffbf47'); ink.addColorStop(1,'#ffe991');
  bg.strokeStyle=ink;
  bg.lineWidth=.84;
  for (let i=0; i<points.length; i++) {
    const [u,v,w] = points[i];
    const q = ca*u+sa*v;
    const r = ct*w+(ca*v-sa*u)*st;
    const px = xy[i][0] = 330 + 9.28*q - 2.2*r;
    const py = xy[i][1] = 191 - 1.48*q - 7.15*r;
    if (i%150===0) {
      bg.beginPath();
      bg.moveTo(...xy[Math.max(0,i-1)]);
      bg.globalAlpha=.31+.35*(i%1759)/1759;
    }
    bg.lineTo(px,py);
    if (i%150===149) bg.stroke();
  }
}
function sparks() {
  fg.clearRect(0,0,660,390);
  for (const offset of [740,4420,8440,11700]) {
    const end = Math.floor(distance+offset) % xy.length;
    const color = end < 7100 ? '#ffaf47' : '#fff9c0';
    fg.strokeStyle=color;
    fg.lineWidth=1.65;
    for (let j=0; j<7; j++) {
      fg.beginPath();
      fg.globalAlpha=(7-j)/7;
      for(let i=end-5*j; i>=Math.max(end-5*j-5,0); i--) fg.lineTo(xy[i][0],xy[i][1]);
      fg.stroke();
    }
    const [px,py] = xy[end];
    fg.globalAlpha=1;
    const glow = fg.createRadialGradient(px,py,1,px,py,16);
    glow.addColorStop(0,color); glow.addColorStop(1,'#ff751000');
    fg.fillStyle=glow; fg.beginPath(); fg.arc(px,py,16,0,Math.PI*2); fg.fill();
    fg.fillStyle='#fffae5'; fg.beginPath(); fg.arc(px,py,3.25,0,Math.PI*2); fg.fill();
  }
}
function animate(t: number) {
  distance += Math.min(60,t-last)*.052;
  last=t;
  sparks();
  frame=requestAnimationFrame(animate);
}
function refresh() {
  cancelAnimationFrame(frame);
  control.setAttribute('aria-pressed',String(paused));
  control.setAttribute('aria-label',paused?'Play attractor':'Pause attractor');
  if (!paused && visible && !document.hidden) {
    last=performance.now();
    frame=requestAnimationFrame(animate);
  }
}
new ResizeObserver(() => {
  const ratio = Math.min(3,devicePixelRatio)*stage.clientWidth/660;
  for (const canvas of [base,light]) {
    canvas.width=Math.round(660*ratio);
    canvas.height=Math.round(390*ratio);
    canvas.getContext('2d')!.scale(ratio,ratio);
  }
  paths(); sparks();
}).observe(stage);
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;refresh();}).observe(stage);
let rotation=0;
function turn(a:number,b:number) {
  if (paused) return;
  yaw=a; tilt=b;
  if (!rotation) rotation=requestAnimationFrame(()=>{paths();sparks();rotation=0;});
}
stage.onpointermove = e => turn((e.offsetX/stage.clientWidth-.5)*.6,(e.offsetY/stage.clientHeight-.5)*.8);
stage.onpointerleave = () => turn(0,0);
control.hidden = false;
control.onclick = () => {paused=!paused;refresh();};
reduce.onchange = () => {paused=reduce.matches;refresh();};
document.addEventListener('visibilitychange',refresh);
refresh();
export {};
