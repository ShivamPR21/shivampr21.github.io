// Original vector plates for the chapter companion. Geometry is illustrative,
// never a measurement or a replacement for a figure in the source edition.
export type Point = [number, number];
const tau = 2*Math.PI;
const {sin,cos,PI} = Math;
export function isOverview(id: string, page: number) {
  return page<=0 || (id==='cybernetics' && page>=273) || (id==='wiener' && page>=97);
}
const ink = 'currentColor', rust = 'var(--accent)', sea = 'var(--teal)';
const num = (x: number) => x.toFixed(1);
const xy = ([x,y]:Point) => num(x)+' '+num(y);

export function engraving(kind: string, chapter: number, page: number, book: number) {
  const phase = (chapter*Math.SQRT2+book*2.17+page*PI*(3-Math.sqrt(5)))%tau;
  const lean = sin(phase)*.23;
  const out:string[] = [];
  let points:Point[] = [];
  function stroke(d:string, colour=ink, width=.85, opacity=.74) {
    out.push('<path d="'+d+'" stroke="'+colour+'" stroke-width="'+width+'" opacity="'+opacity+'"/>');
  }
  function curve(f:(t:number)=>Point, n=88, colour=ink,width=.85,opacity=.74) {
    let path = 'M'+xy(f(0));
    for (let i=1;i<=n;i++) path+='L'+xy(f(i/n));
    stroke(path,colour,width,opacity);
  }
  function dot([x,y]:Point,r:number,colour=ink,alpha=1) {
    out.push('<circle cx="'+num(x)+'" cy="'+num(y)+'" r="'+r+'" fill="'+colour+'" opacity="'+alpha+'"/>');
  }
  function guide(positions: Point[]) {
    out.push('<g stroke="currentColor" opacity=".35" stroke-dasharray="2 4" stroke-width=".9">');
    for (const [x,y] of positions) out.push('<path d="M'+num(x)+' 223V'+num(y)+'H12"/>');
    out.push('</g>');
  }
  const ellipse = (ang:number,r:number,s:number,rot:number):Point =>
    [210+r*cos(ang)*cos(rot)-s*sin(ang)*sin(rot),120+r*cos(ang)*sin(rot)+s*sin(ang)*cos(rot)];
  switch(kind) {
    case 'wave': {
      // Two ruled surfaces intersect along the signal path.
      const ribbon = (t:number,v:number):Point => {
        const a=t*tau*(1.03+.07*book)+phase*.6;
        return [32+356*t+v*13,120+54*sin(a+.93*v)+v*31*cos(a*1.8)+lean*70*(2*t-1)];
      };
      for (let i=-21;i<=21;i++) curve(t=>ribbon(t,i/21),80,i<0 ? sea : rust, .94,.8);
      for(let j=0;j<=24;j++) curve(t=>ribbon(j/24,t*2-1),20,ink,.53,.32);
      curve(t=>ribbon(t,0),90,ink,1.7,.94);
      points=[.07,.34,.65,.93].map(t=>ribbon(t,0));
      break;
    }
    case 'orbit': {
      for (let i=0;i<36;i++) {
        const r=155-1.62*i, tilt=lean+.014*(i-18);
        curve(t=>ellipse(t*tau,r,37+i,tilt),104,i<12?rust:sea,1,.74);
      }
      points=[.16,1.84,3.3,4.95].map(t=>ellipse(t,135,62,lean));
      dot([210,120],9,rust);dot([210,120],4,'var(--paper)');
      break;
    }
    case 'branch': {
      // A branching fan split into four distinct families.
      points=[[42,119],[149,69+27*lean],[253,165],[373,54+58*lean]];
      for(let k=0;k<4;k++) {
        const offset = (k-1.5)*49;
        for(let i=-7;i<=7;i++) {
          const x=374+18*cos(i*.17+phase);
          const y=120+offset+2.5*i+lean*34;
          const knot=120+Math.sign(offset)*51+27*lean;
          const d='M42 119C96 '+num(119+i*2)+' 111 '+num(knot+i)+' 149 '+num(knot)+'S212 '+num(120+offset*.97+i)+' 256 '+num(120+offset*1.04)+'S333 '+num(y-i*1.6)+' '+num(x)+' '+num(y);
          stroke(d,k%2?sea:rust,1,.66);
          dot([x,y],1,k%2?sea:rust);
        }
      }
      points[2]=[256,145.5]; points[3]=[374+18*cos(phase),46.5+lean*34];
      break;
    }
    case 'loop': {
      const loop=(t:number,v:number):Point=>[210+(150+28*cos(t*3+phase)*v)*sin(t),120+(68+23*v)*sin(2*t+.22*v)+lean*70*sin(t)];
      for(let i=-18;i<=18;i++) curve(t=>loop(t*tau,i/18),130,i<-6?rust:i>6?sea:ink,.92,.75);
      points=[.83,2.36,3.94,5.5].map(t=>loop(t,0));
      break;
    }
    case 'grid': {
      const surface=(u:number,v:number):Point=>[210+105*u+78*v,118+36*v-39*u+32*sin(3.3*u+phase)*cos(2.1*v+phase)*Math.exp(-.45*(u*u+v*v))];
      for(let i=-14;i<=14;i++){
        curve(t=>surface(i/14,t*2-1),40,i%4===0?rust:sea,i%4===0?1.6:.78,.8);
        curve(t=>surface(t*2-1,i/14),40,ink,.74,.75);
      }
      points=[surface(-.83,-.8),surface(.92,-.93),surface(.9,.68),surface(-.95,.85)];
      break;
    }
    case 'signal': {
      const heights=(t:number)=> 44*sin(t*2.4*tau+phase)+22*cos(t*5*tau-phase);
      for(let i=0;i<=56;i++) {
        const t=i/56;
        const x=36+348*t, y=114+heights(t);
        stroke('M'+num(x)+' 184V'+num(y),sea,1.22,.68);
        dot([x,y],1.8,sea);
      }
      for(let j=-6;j<=6;j++) curve(t=>[36+348*t,114+heights(t)+j*3*sin(3*PI*t+lean)],145,j===0?ink:rust,j===0?2:1.1,.86);
      points=[4,19,35,52].map(i=>[36+348*i/56,114+heights(i/56)]);
      break;
    }
    case 'balance': {
      const dy=sin(phase)*39;
      const left:Point=[77,103-dy],right:Point=[343,103+dy];
      stroke('M'+xy(left)+'L'+xy(right),ink,2.4);
      for(let i=-10;i<=10;i++) stroke('M210 103L'+(210+4.8*i)+' 201',ink,.9,.57);
      for(const side of [left,right]) {
        const [x,y]=side;
        const colour=x<210?sea:rust;
        for(let i=0;i<=20;i++){
          const u=i/20;
          stroke('M'+xy(side)+'l'+num(92*u-46)+' '+num(43+19*sin(u*PI)),colour,1,.85);
        }
        for(let i=-9;i<=9;i++)curve(t=>[x+47*cos(t*tau),y+43+18*sin(t*PI)+i*1.1*sin(t*tau)],50,colour,.84,.56);
      }
      points=[left,[210,103],right,[210,201]];
      break;
    }
    case 'network': {
      const terminals:Point[][]=[];
      for(let c=0;c<4;c++) {
        const count=[4,8,7,4][c];
        const row:Point[]=Array.from({length:count},(_,i)=>[47+c*109+sin(i+phase+c)*11,42+i*156/(count-1)]);
        terminals.push(row);
        if(c>0) for (const [i,a] of terminals[c-1].entries()) for (const [j,b] of row.entries()) {
          const on=cos((i+1)*(j+2)+phase)>.65;
          stroke('M'+xy(a)+'C'+num(a[0]+48)+' '+num(a[1])+' '+num(b[0]-48)+' '+num(b[1])+' '+xy(b),on?rust:sea,on?1.5:.88,on?.78:.26);
        }
        points.push(row[Math.floor((.5+.45*cos(c*4+phase))*count)]);
      }
      terminals.flat().forEach(pt=>{ dot(pt,5,'var(--paper)');dot(pt,3,sea); });
      break;
    }
    case 'spiral': {
      const spiral = (t:number,k:number):Point => {
        const angle = 4*tau*t+phase;
        return [210+158*t*cos(angle)+k*12*cos(1.4*angle),120+82*t*sin(angle)+k*14*sin(angle+phase)];
      };
      for(let i=-14;i<=14;i++)curve(t=>spiral(t,i/14),200,i>1?rust:sea,1,.76);
      points=[.21,.55,.84,.97].map(t=>spiral(t,0));
      break;
    }
    default: throw new Error('Missing chapter illustration');
  }
  guide(points);
  const svg='<svg fill="none" viewBox="0 0 420 240" xmlns="http://www.w3.org/2000/svg"><path d="M12 24v-9h9m378 0h9v9M12 216v9h9m378 0h9v-9M12 120H408M210 15V225" stroke="currentColor" stroke-width=".7" opacity=".4"/>'+out.join('')+'</svg>';
  return {svg,points};
}
