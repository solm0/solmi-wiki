'use strict';
const $=id=>document.getElementById(id), canvas=$('view'), ctx=canvas.getContext('2d');
const {sin,cos,PI}=Math, tau=2*PI, clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const scratch=document.createElement('canvas'), scan=scratch.getContext('2d',{willReadFrequently:true});
const linear=Array.from({length:256},(_,i)=>i<=10?i/3294.6:((i/255+.055)/1.055)**2.4);
function rgbHsl(r,g,b){
  const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
  const H=d?((hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d)/6+1)%1:0;
  return {H,S:d?d/(255-Math.abs(hi+lo-255)):0,L:(hi+lo)/510};
}
// Seed the five clusters deterministically, then compare their pixel counts.
function largestCluster(data,lab,n){
  const dist=new Float64Array(n).fill(Infinity);
  const centres=[];
  let seed=0;
  for(let k=0;k<Math.min(5,n);k++){
    const c=lab.slice(seed*3,seed*3+3);
    centres.push(c);
    let far=0;
    for(let j=0;j<n;j++){
      const d=(lab[j*3]-c[0])**2+(lab[j*3+1]-c[1])**2+(lab[j*3+2]-c[2])**2;
      dist[j]=Math.min(dist[j],d);
      if(dist[j]>far){far=dist[j];seed=j;}
    }
    if(!far)break;
  }
  let sums;
  for(let pass=0;pass<7;pass++){
    sums=centres.map(()=>[0,0,0,0,0,0,0]);
    for(let j=0;j<n;j++){
      const i=j*3;
      let best=0,min=Infinity;
      for(let k=0;k<centres.length;k++){
        const c=centres[k];
        const d=(lab[i]-c[0])**2+(lab[i+1]-c[1])**2+(lab[i+2]-c[2])**2;
        if(d<min){min=d;best=k;}
      }
      const group=sums[best];
      for(let k=0;k<3;k++){group[k]+=lab[i+k];group[3+k]+=data[i+k];}
      group[6]++;
    }
    sums.forEach((g,j)=>{if(g[6])for(let k=0;k<3;k++)centres[j][k]=g[k]/g[6];});
  }
  const g=sums.reduce((a,b)=>a[6]>=b[6]?a:b);
  return rgbHsl(g[3]/g[6],g[4]/g[6],g[5]/g[6]);
}
function measure(img){
  scratch.width=img.width; scratch.height=img.height;
  scan.drawImage(img,0,0);
  const data=scan.getImageData(0,0,img.width,img.height).data;
  const hist=new Float64Array(36),rgb=new Uint8Array(data.length),lab=new Float32Array(data.length);
  let red=0,green=0,blue=0;
  let x=0,y=0,S=0,L=0,A=0,B=0,K=0,n=0;
  for(let i=0;i<data.length;i+=4){
    if(data[i+3]<128)continue;
    const r=data[i],g=data[i+1],b=data[i+2];
    const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo,light=(hi+lo)/510;
    const s=d?d/(255-Math.abs(hi+lo-255)):0;
    const angle=d?tau/6*(hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d):0;
    hist[(Math.round(angle/tau*36)+36)%36]+=s*d;
    red+=r;green+=g;blue+=b;
    const index=n*3;
    rgb[index]=r;rgb[index+1]=g;rgb[index+2]=b;
    x+=cos(angle)*s*d;y+=sin(angle)*s*d;S+=s;L+=light;n++;
    const R=linear[r],G=linear[g],D=linear[b];
    const l=Math.cbrt(.41222147*R+.53633254*G+.05144599*D);
    const m=Math.cbrt(.2119035*R+.68069955*G+.10739696*D);
    const t=Math.cbrt(.08830246*R+.28171884*G+.6299787*D);
    K+=(lab[index]=.21045426*l+.79361779*m-.00407205*t);
    A+=(lab[index+1]=1.9779985*l-2.4285922*m+.45059371*t);
    B+=(lab[index+2]=.02590404*l+.78277177*m-.80867577*t);
  }
  n=n||1;
  const mean={H:(Math.atan2(y,x)/tau+1)%1,S:S/n,L:L/n};
  const scores=hist.map((v,i)=>2*v+hist[(i+35)%36]+hist[(i+1)%36]);
  const peak=scores.indexOf(Math.max(...scores));
  const base={K:K/n,A:.5+A/n/.22,B:.5+B/n/.22};
  return {
    weighted:{...base,...mean},
    rgb:{...base,...rgbHsl(red/n,green/n,blue/n)},
    peak:{...base,...mean,H:peak/36},
    cluster:{...base,...largestCluster(rgb,lab,n)}
  };
}
const methods={
  weighted:['가중 평균','채도와 RGB 최댓값·최솟값 차이로 색상각에 가중치를 줘요. 채도와 명도는 전체 평균이에요.'],
  rgb:['RGB 평균','전체 픽셀의 R, G, B를 각각 평균한 뒤 HSL로 변환해요. 서로 다른 색이 섞이면 채도가 낮아져요.'],
  peak:['주요 색조','색상각을 10° 단위로 묶고 이웃 구간을 반영해 가중치가 가장 큰 색조를 골라요. 채도와 명도는 전체 평균이에요.'],
  cluster:['최대 색군','OKLab에서 비슷한 색을 최대 다섯 그룹으로 나눠요. 가장 넓은 면적을 차지하는 그룹의 평균 RGB를 사용해요.']
};
const channels={H:'색상각 H',L:'명도 L',S:'채도 S',K:'OKLab L',A:'OKLab a',B:'OKLab b',_: '고정'};
const shapes=[
 ['원기둥 표면','Cylinder shell',['둘레','높이','반지름'],'HL_', '<ellipse cy="-12" rx="16" ry="5"/><path d="M-16 -12V12a16 5 0 0 0 32 0V-12"/><ellipse cy="0" rx="16" ry="5"/>'],
 ['원기둥 내부','Solid cylinder',['둘레','높이','반지름'],'HLS','<ellipse cy="-12" rx="16" ry="5"/><path d="M-16 -12V12a16 5 0 0 0 32 0V-12M0 -12V12M-9 -8V16M9 -8V16"/><ellipse cy="-12" rx="8" ry="2.5"/>'],
 ['구','Sphere',['경도','위도','반지름'],'HLS', '<circle r="17"/><ellipse rx="8" ry="17"/><ellipse rx="17" ry="6"/>'],
 ['원반','Disk',['둘레','반지름','높이'],'HLS','<g transform="rotate(-18)"><ellipse rx="23" ry="10"/><ellipse rx="15" ry="6"/><path d="M-23 0H23M0 -10V10"/></g>'],
 ['토러스','Torus',['큰 원 각도','단면 각도','단면 반경'],'HLS','<ellipse rx="23" ry="13"/><ellipse rx="10" ry="4"/><ellipse cx="16.5" rx="6.5" ry="9"/><ellipse cx="-16.5" rx="6.5" ry="9"/>'],
 ['OKLab','OKLab',['X','Y','Z'],'AKB','<path d="M0 -18L18 -9V9L0 18L-18 9V-9ZM-18 -9L0 0L18 -9M0 0V18M0 -18V0"/>']
];
const views={
  color:{label:'Color',shape:2,axes:'HLS',sphereMode:2,root:3,mode:'world',strength:150,
    fog:80,size:70,spacing:180,method:'weighted',values:p=>p.colors[method]}
};
let currentView=views.color,method=currentView.method,comparison;
let axes,shape,relax,fog,strength,size,bg,photos=[],visible=[];
let width=0,height=0,scale=0,dpr=1,zoom=1,spin=false;
let sphereMode,rootOrder;
function point(u,v,w){
  const a=u*tau, b=(v-.5)*PI;
  let r=w===null?1:w,h=1.9*(v-.5);
  if(shape===2){
    r=sphereMode===0?1:Math.pow(r,1/rootOrder);
    if(sphereMode===2){
      h=2*v-1;
      r*=Math.sqrt(Math.max(0,1-h*h));
    }else{
      h=r*sin(b);r*=cos(b);
    }
  }
  if(shape===3){ h=w===null?0:(w-.5)*.45;r=v; }
  if(shape===4){const tube=.35*r;r=.78+tube*cos(2*b);h=tube*sin(2*b);}
  if(shape===5)return [(u-.5)*2,h,(w-.5)*2];
  return [r*cos(a),h,r*sin(a)];
}
function layout(){
  if(selected)interrupt();
  settleTime=0;
  for(const p of photos){
    p.color=currentView.values(p);
    const args=axes[shape].map(k=>{
      if(k==='_')return null;
      const x=p.color[k];
      if(shape===2)return clamp(x);
      return k==='S'?clamp(x*1.65):k==='L'||k==='K'?clamp(.5+(x-.5)*1.45):clamp(x);
    });
    p.anchor=point(...args); p.goal=p.anchor.slice();
  }
  // Repel close neighbours in world space, retaining a spring to the colour coordinate.
  if(relax==="world" && strength){
    const gap=.20*size/100*strength;
    for(let pass=0;pass<18;pass++){
      for(const [i,p] of photos.entries()){
        const a=p.goal;
        for(let k=0;k<3;k++)a[k]+=(p.anchor[k]-a[k])*.05;
        for(let j=0;j<i;j++){
          const b=photos[j].goal;
          let x=a[0]-b[0],y=a[1]-b[1],z=a[2]-b[2];
          if(x*x+y*y+z*z>=gap*gap) continue;
          if(!(x||y||z)){x=.001*cos(i);y=.001*sin(i);z=.001*sin(j);}
          const f=.32*(gap/Math.hypot(x,y,z)-1);
          a[0]+=x*f;a[1]+=y*f;a[2]+=z*f;b[0]-=x*f;b[1]-=y*f;b[2]-=z*f;
        }
      }
    }
  }
  for(const p of photos)p.pos??=p.goal.slice();
  redraw();
}
// Solve projected rectangles in stable sample order. Keep offsets separate
// from 3D coordinates so projection depth, fog and draw order never change.
let settleTime=0;
function separate(dt,moving,photos){
  const active=relax==='screen' && strength>0;
  if(moving)settleTime=0;
  else settleTime+=dt;
  // Freeze residual motion in dense clusters once the camera is still.
  if(active && settleTime>800){
    for(const p of photos){p.x+=p.ox||0;p.y+=p.oy||0;}
    return false;
  }
  const limit=scale*.29, blend=1-Math.exp(-dt/42);
  let settling=false;
  if(active){
    for(const p of photos){
      p.cx=p.x+p.w/2;
      p.cy=p.y+p.h/2;
      p.sx=p.cx+(p.ox||0);
      p.sy=p.cy+(p.oy||0);
    }
    const spacing=.6+.4*strength;
    for(let pass=0;pass<5;pass++){
      for(let i=0;i<photos.length;i++){
        const a=photos[i];
        a.sx+=(a.cx-a.sx)*.012;
        a.sy+=(a.cy-a.sy)*.012;
        for(let j=0;j<i;j++){
          const b=photos[j],x=a.sx-b.sx;
          const overlapX=(a.w+b.w)*spacing*.5-Math.abs(x);
          if(overlapX<=0)continue;
          const y=a.sy-b.sy,overlapY=(a.h+b.h)*spacing*.5-Math.abs(y);
          if(overlapY<=0)continue;
          const push=.42*Math.min(1,strength*1.25);
          if(overlapX<overlapY){
            const offset=(x<0?-1:1)*overlapX*push;
            a.sx+=offset;b.sx-=offset;
          }else{
            const offset=(y<0?-1:1)*overlapY*push;
            a.sy+=offset;b.sy-=offset;
          }
        }
      }
    }
  }
  for(const p of photos){
    p.ox??=0;p.oy??=0;
    const tx=active&&p!==selected?clamp(p.sx-p.cx,-limit,limit):0;
    const ty=active&&p!==selected?clamp(p.sy-p.cy,-limit,limit):0;
    if(Math.abs(tx-p.ox)+Math.abs(ty-p.oy)>.35)settling=true;
    p.ox+=(tx-p.ox)*blend;p.oy+=(ty-p.oy)*blend;
    if((!active||p===selected)&&Math.abs(p.ox)+Math.abs(p.oy)<.35)p.ox=p.oy=0;
    p.x+=p.ox;p.y+=p.oy;
  }
  return settling;
}
// Critically damped interpolation gives drag and wheel gestures a short
// acceleration and deceleration without overshoot at rest.
const homeDistance=3.6,minZoom=.32,nearClip=.28;
const smooth=t=>clamp(t)**2*(3-2*clamp(t));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
// Post-multiply by rotations in camera space. A horizontal drag turns
// around screen up even when looking straight along the world's Y axis.
function unit(q){
  const length=Math.hypot(...q);
  return q.map(v=>v/length);
}
function multiply([x,y,z,w],[a,b,c,d]){
  return unit([w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,
    w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c]);
}
function localTurn(turn,tilt){
  return multiply([0,sin(turn/2),0,cos(turn/2)],[-sin(tilt/2),0,0,cos(tilt/2)]);
}
function basis([x,y,z,w]){
  return {
    right:[1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)],
    up:[2*(x*y-w*z),1-2*(x*x+z*z),2*(y*z+w*x)],
    back:[2*(x*z+w*y),2*(y*z-w*x),1-2*(x*x+y*y)]
  };
}
const initial=localTurn(-.6,.36),rotation=initial.slice();
const eye=basis(initial).back.map(v=>v*homeDistance);
const target={rotation:initial,zoom,eye:eye.slice(),speed:0}, velocity={};
// Keep input, cursor tilt, and the on-screen mode in sync.
function lookingAround(){return zoom>=1.6;}
function rotateCamera(turn,tilt){
  const old=basis(target.rotation);
  target.rotation=multiply(target.rotation,localTurn(turn,tilt));
  // A close view turns in place. The overview orbits the centre.
  if(!lookingAround()){
    const next=basis(target.rotation);
    const coords=['right','up','back'].map(key=>dot(target.eye,old[key]));
    target.eye=next.back.map((v,i)=>next.right[i]*coords[0]+next.up[i]*coords[1]+v*coords[2]);
  }
}
// Enlarge the space between centres while keeping billboard dimensions
// fixed in world units. The overview keeps its original framing.
let insideScale=1.8;
function lens(position){
  const distance=Math.hypot(...position);
  const inside=smooth((2.6-distance)/1.8);
  const radius=1+(insideScale-1)*inside;
  const focal=Math.max(1,scale*1.34/(1+.42*(radius-1)));
  return {distance,radius,focal};
}
// Signed distance along the viewing ray. Continue through the origin
// instead of asymptotically approaching it as zoom increases.
function travel(z){
  return homeDistance/z-.9*(Math.max(0,Math.log(z))/Math.log(4))**2;
}
function hazeAt(depth,near,far){
  return fog*clamp(2*(depth-near)/(far-near));
}
function pan(x,y){
  const {right,up}=basis(target.rotation);
  const units=Math.max(.65,Math.abs(travel(target.zoom)))/lens(target.eye).focal;
  const weight=clamp((target.zoom-minZoom)/.4);
  target.eye=target.eye.map((v,i)=>v+weight*units*(up[i]*y-right[i]*x));
}
function camera(position,orientation){
  const {right,up,back}=basis(orientation);
  const {focal,radius}=lens(position);
  return function project(point,photo=false){
    const delta=point.map((v,i)=>v*radius-position[i]);
    const depth=-dot(delta,back);
    if(depth<=(photo?0:nearClip))return null;
    const f=focal/Math.max(nearClip,depth);
    return [width/2+dot(delta,right)*f,height/2-dot(delta,up)*f,depth,f];
  };
}
let speed=0;
function ease(key,value,dt,to=target[key]){
  const time=key==='speed'?110:42;
  const delta=value-to,v=velocity[key]||0,k=v+delta/time;
  const decay=Math.exp(-dt/time);
  velocity[key]=(v-k*dt/time)*decay;
  if(Math.abs(delta)+Math.abs(v*time)<.00001){velocity[key]=0;return to;}
  return to+(delta+k*dt)*decay;
}
let frame=0,last=0;
function redraw(){if(!frame)frame=requestAnimationFrame(draw);}
let loading=0;
function upgrade(p,res){
  if(p.pending||loading>=6||p.res>=res||p.failed)return;
  p.pending=true;loading++;
  const img=new Image();
  img.onload=img.onerror=e=>{
    if(e.type==='load'){p.img=img;p.res=res;}else p.failed=true;
    p.pending=false;loading--;redraw();
  };
  img.src='images/'+p.id+'-'+res+'.webp';
}
// Fade over time on crossing a discrete boundary, even if travel stops.
function proximity(photo,inside,dt){
  const end=inside?0:1;
  photo.progress??=end;
  photo.progress+=clamp(end-photo.progress,-dt/160,dt/160);
  photo.opacity=smooth(photo.progress);
  return photo.progress!==end;
}
// The pointer changes only the viewing direction, never the camera path.
let lookX=0,lookY=0,aimX=0,aimY=0,selected=null,flight=null;
function clearLook(){
  aimX=aimY=0;redraw();
}
function interrupt(){
  clearLook();
  if(flight){
    target.eye=eye.slice();target.zoom=zoom;target.rotation=unit(rotation);
    flight=null;
  }
  selected=null;settleTime=0;
}
function zoomAt(distance){
  let lo=minZoom,hi=12;
  for(let i=0;i<30;i++){
    const mid=(lo+hi)/2;
    if(travel(mid)>distance)lo=mid;else hi=mid;
  }
  return distance<=travel(12)?12:(lo+hi)/2;
}
// Solve for the eye position because the point cloud expands on approach.
function focusPosition(point,back,depth){
  let low=1,high=insideScale;
  for(let i=0;i<24;i++){
    const radius=(low+high)/2;
    const position=point.map((v,k)=>v*radius+back[k]*depth);
    if(lens(position).radius>radius)low=radius;else high=radius;
  }
  return point.map((v,k)=>v*low+back[k]*depth);
}
function focusPhoto(p){
  showComparison(p);
  interrupt();
  spin=false;speed=velocity.speed=0;
  $('spin').setAttribute('aria-pressed','false');
  const start=multiply(unit(rotation),localTurn(lookX,lookY));
  lookX=lookY=velocity.lookX=velocity.lookY=0;
  const {radius}=lens(eye),axes=basis(start);
  const offset=eye.map((v,i)=>v-p.pos[i]*radius);
  const distance=Math.hypot(...offset),back=unit(offset);
  const turn=Math.atan2(dot(back,axes.right),dot(back,axes.back));
  const tilt=Math.asin(clamp(dot(back,axes.up),-1,1));
  const end=multiply(start,localTurn(turn,tilt));
  const depth=Math.max(nearClip+.035,Math.min(distance*.78,.00195*size/.44));
  selected=p;
  flight={start,end,elapsed:0,back,from:distance,to:depth,startZoom:zoom,
    endZoom:zoomAt(travel(zoom)-Math.max(0,distance-depth))};
  for(const key of Object.keys(velocity))velocity[key]=0;
  tip.hidden=true;redraw();
}
function advanceFocus(dt){
  const m=flight;
  m.elapsed+=dt;
  const t=smooth(m.elapsed/620);
  target.rotation=unit(m.start.map((v,i)=>v+(m.end[i]-v)*t));
  target.eye=focusPosition(selected.pos,m.back,m.from+(m.to-m.from)*t);
  target.zoom=m.startZoom+(m.endZoom-m.startZoom)*t;
  if(t===1)flight=null;
}
function draw(now){
  frame=0;
  const dt=Math.min(50,now-last);last=now;
  if(flight)advanceFocus(dt);
  zoom=ease('zoom',zoom,dt);
  if(!lookingAround()){
    aimX=aimY=lookX=lookY=velocity.lookX=velocity.lookY=0;
  }
  lookX=ease('lookX',lookX,dt,aimX);lookY=ease('lookY',lookY,dt,aimY);
  const navigating=flight||lookX!==aimX||lookY!==aimY;
  target.speed=spin?1:0;
  speed=ease('speed',speed,dt);
  if(speed)rotateCamera(speed*dt*.00018,0);
  // Opposite quaternion signs describe the same pose. Ease along the short arc.
  if(rotation.reduce((sum,v,i)=>sum+v*target.rotation[i],0)<0){
    target.rotation=target.rotation.map(v=>-v);
  }
  for(let i=0;i<4;i++)rotation[i]=ease('rotation'+i,rotation[i],dt,target.rotation[i]);
  for(let i=0;i<3;i++)eye[i]=ease('eye'+i,eye[i],dt,target.eye[i]);
  $('zoom').value=Math.round(zoom*100)+'%';
  $('motion').textContent=lookingAround()?'둘러보기':'회전';
  $('turn').hidden=!lookingAround();
  let moving=speed!==0||target.speed!==0||rotation.some((v,i)=>v!==target.rotation[i])||
    zoom!==target.zoom||eye.some((v,i)=>v!==target.eye[i]);
  const view=multiply(unit(rotation),localTurn(lookX,lookY));
  const project=camera(eye,view);
  ctx.clearRect(0,0,width,height);
  if($('guide').checked){
    ctx.strokeStyle=getComputedStyle(document.body).getPropertyValue('--hud');
    ctx.globalAlpha=.24;ctx.lineWidth=.8;
    for(let i=0;i<=8;i++){
      for(let axis=0;axis<(shape===5?3:2);axis++){
        ctx.beginPath();let line=false;
        for(let j=0;j<=64;j++){
          const t=j/64,k=i/8;
          const args=shape===5?[[t,k,.5],[k,.5,t],[.5,t,k]][axis]:[axis?k:t,axis?t:k,shape===3?.5:1];
          const q=project(point(...args));
          if(!q){line=false;continue;}
          if(line)ctx.lineTo(q[0],q[1]);else ctx.moveTo(q[0],q[1]);
          line=true;
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha=1;
  }
  const candidates=[];
  // Retain the existing depth range when navigating inside the cloud.
  const {radius}=lens(eye);
  const centreDepth=dot(eye,basis(view).back);
  const internalNear=Math.max(nearClip,centreDepth-radius);
  const internalFar=Math.max(internalNear+.01,centreDepth+radius);
  const blend=smooth((zoom-1)/.25);
  for(const p of photos){
    for(let k=0;k<3;k++){
      const delta=p.goal[k]-p.pos[k];
      if(Math.abs(delta)>.0005){p.pos[k]+=delta*(1-Math.exp(-dt/95));moving=true;}
      else p.pos[k]=p.goal[k];
    }
    const q=project(p.pos,true);
    if(proximity(p,!q||q[2]<=nearClip,dt))moving=true;
    if(!q||!p.opacity||(blend===1&&p!==selected&&hazeAt(q[2],internalNear,internalFar)>=1)){p.ox=p.oy=0;continue;}
    const [x,y,d,f]=q;
    const natural=f*.00195*size;
    const edge=p===selected?natural+Math.max(0,scale*.42-natural)*smooth((flight?.elapsed??620)/620):natural;
    p.w=edge*Math.min(1,p.ratio);p.h=edge*Math.min(1,1/p.ratio);
    p.x=x-p.w/2;p.y=y-p.h/2;p.d=d;p.edge=edge;
    const margin=scale*.3;
    if(p.x<width+margin&&p.y<height+margin&&p.x+p.w>-margin&&p.y+p.h>-margin)candidates.push(p);
    else p.ox=p.oy=0;
  }
  if(separate(dt,moving,candidates))moving=true;
  visible=candidates.filter(p=>p.x<width&&p.y<height&&p.x+p.w>0&&p.y+p.h>0).sort((a,b)=>Number(a===selected)-Number(b===selected)||b.d-a.d);
  // Use the actual frontmost billboard after screen-space separation.
  // Blend back to the interior range across the first zoom step.
  if(visible.length){
    const closest=Math.min(...visible.map(p=>p.d));
    const near=blend===1?internalNear:closest+(internalNear-closest)*blend;
    const far=Math.max(near+.01,centreDepth+radius);
    visible=visible.filter(p=>{
      p.haze=p===selected?0:hazeAt(p.d,near,far);
      return p.haze<1;
    });
  }
  if(photos.length){
    $('load').hidden=visible.length>0;
    $('load').textContent=lookingAround()?'시야에 사진이 없어요 · 뒤돌기 B · 시점 초기화 R':'시야에 사진이 없어요 · 시점 초기화 R';
  }
  ctx.fillStyle=bg;
  for(const p of visible){
    // Preserve background visibility through both layers during the transition.
    const haze=p.haze*p.opacity;
    ctx.globalAlpha=(p.opacity-haze)/(1-haze);
    ctx.drawImage(p.img,p.x,p.y,p.w,p.h);
    ctx.globalAlpha=haze;
    ctx.fillRect(p.x,p.y,p.w,p.h);ctx.globalAlpha=1;
  }
  for(let i=visible.length-1;i>=0&&loading<6;i--){
    const p=visible[i],pixels=p.edge*Math.min(dpr,1.35);
    if(pixels>86)upgrade(p,pixels>244?640:224);
  }
  if(moving||navigating)redraw();
}
const sphereButtons=Array.from($('sphereModes').children);
const roots=Array.from($('roots').children);
function syncSphere(){
  $('sphere').hidden=shape!==2;
  $('distribution').hidden=sphereMode===0;
  $('rootOrder').value=rootOrder;
  $('rootValue').value='1/'+Number(rootOrder.toFixed(2));
  sphereButtons.forEach((button,i)=>{
    button.classList.toggle('active',i===sphereMode);
    button.setAttribute('aria-pressed',String(i===sphereMode));
  });
  roots.forEach((button,i)=>button.classList.toggle('active',rootOrder===i+1));
  $('sphereHint').textContent=[
    '모든 사진을 같은 반지름의 구 표면에 놓아요.',
    '중심에서 멀어질수록 높이와 가로 거리도 함께 커져요.',
    '높이를 유지한 채 각 단면의 중심축에서 바깥으로 펼쳐요.'
  ][sphereMode];
}
sphereButtons.forEach((button,i)=>button.onclick=()=>{sphereMode=i;choose(2);});
function changeRoot(value){
  rootOrder=value;syncSphere();layout();
}
roots.forEach((button,i)=>button.onclick=()=>changeRoot(i+1));
$('rootOrder').oninput=()=>changeRoot(+$('rootOrder').value);
function choose(i){
  interrupt();shape=i;
  $('number').textContent='0'+(i+1)+' / 06   ·   '+shapes[i][1].toUpperCase();
  syncSphere();
  $('title').textContent=shapes[i][0]+(i===2?' · '+sphereButtons[sphereMode].textContent:'');
  Array.from($('shapes').children).forEach((b,j)=>b.classList.toggle('active',j===i));
  $('axes').replaceChildren();
  const surface=i===2&&sphereMode===0;
  const labels=i===2&&sphereMode===2?['둘레','높이','축 거리']:shapes[i][2];
  $('mapping').textContent=axes[i].map((k,j)=>surface&&j===2?'고정':channels[k]).join('  ·  ');
  labels.forEach((label,j)=>{
    if(surface&&j===2)return;
    const row=document.createElement('label');row.className='row';row.textContent=label;
    const select=document.createElement('select');
    for(const [key,name] of Object.entries(channels)){
      if(key!=='_'||j===2&&i!==5&&i!==2)select.add(new Option(name,key));
    }
    select.value=axes[i][j];
    select.onchange=()=>{
      const other=axes[i].indexOf(select.value),old=axes[i][j];
      if(other>=0&&old!=='_')axes[i][other]=old;
      axes[i][j]=select.value;choose(i);
    };
    row.append(select);$('axes').append(row);
  });
  layout();
}
shapes.forEach(([name,,, ,svg],i)=>{
  const btn=document.createElement('button');
  btn.innerHTML='<svg viewBox="-26 -20 52 40">'+svg+'</svg>'+name;
  btn.onclick=()=>choose(i);$('shapes').append(btn);
});
$('mark').innerHTML=Array.from({length:12},(_,i)=>'<rect x="-2.3" y="-15" width="4.6" height="10" rx="1" transform="rotate('+i*30+')" fill="hsl('+i*30+' 82% 72%)"/>').join('');
const colors=['#1b1d1f','#F8F7FB'];
function background(i){
  bg=colors[i];
  const css=document.documentElement.style;
  css.setProperty('--stage',bg);css.setProperty('--hud',i===0?'#eff0ee':'#161819');css.setProperty('--sub',i===0?'#b4b9ba':'#323537');
  Array.from($('swatches').children).forEach((b,j)=>b.classList.toggle('active',i===j));redraw();
}
colors.forEach((c,i)=>{
  const btn=document.createElement('button');btn.style.background=c;
  btn.title=['다크','라이트'][i];btn.onclick=()=>background(i);$('swatches').append(btn);
});
function range(label,min,max,update,container='ranges'){
  const row=document.createElement('label');row.className='row';row.textContent=label;
  const input=document.createElement('input'),out=document.createElement('output');
  input.type='range';input.min=min;input.max=max;input.step=5;
  input.oninput=()=>{out.value=input.value+'%';update(+input.value);if(container==="ranges"&&!applyingView)layout();else redraw();};
  row.append(input,out);$(container).append(row);
  return input;
}
const amount=range('완화 강도',0,150,n=>strength=n/100),sizing=range('사진 크기',35,200,n=>size=n);
const spacingControl=range('내부 간격',100,300,n=>{
  insideScale=n/100;
  settleTime=0;
},'spacing');
const air=range('공기 원근',0,100,n=>fog=n/100,'atmosphere');
function mode(value){
  relax=value;amount.disabled=value==='raw';
  for(const key of ['raw','world','screen']){
    $(key).classList.toggle('active',value===key);
    $(key).setAttribute('aria-pressed',String(value===key));
  }
  if(!applyingView)layout();
}
function spinning(value){interrupt();spin=value;$('spin').setAttribute('aria-pressed',String(spin));redraw();}
function magnify(mult,x=width/2,y=height/2){
  const previous=target.zoom,next=clamp(previous*mult,minZoom,12);
  if(previous===next)return;
  const {right,up,back}=basis(target.rotation);
  const from=travel(previous),to=travel(next);
  const focal=lens(target.eye).focal;
  // Advance on the cursor ray. On retreat, progressively return to the
  // centred orbit so the last zoom step has no residual lateral offset.
  const weight=z=>1-minZoom/z;
  const retain=next<previous?weight(next)/weight(previous):1;
  target.eye=target.eye.map((v,i)=>{
    if(next===minZoom)return back[i]*to;
    if(next<previous)return back[i]*to+(v-back[i]*from)*retain;
    const lateral=((x-width/2)*right[i]+(height/2-y)*up[i])/focal;
    return v+(from-to)*(-back[i])+Math.max(0,Math.min(homeDistance,from)-to)*lateral;
  });
  target.zoom=next;$('tip').hidden=true;redraw();
}
function home(){
  interrupt();
  Object.assign(target,{rotation:initial,zoom:1,speed:0});
  target.eye=basis(target.rotation).back.map(v=>v*homeDistance);
  speed=0;spinning(false);
}
let examples=[],exampleIndex=0;
function hueDifference(p){
  const d=Math.abs(p.colors.weighted.H-p.colors.cluster.H);
  return Math.min(d,1-d)*360;
}
$('nextExample').onclick=()=>{
  if(examples.length)showComparison(examples[exampleIndex++%examples.length]);
};
function showComparison(p){
  if(!p||!p.colors)return;
  comparison=p;
  $('sampleId').value='#'+String(p.id+1).padStart(3,'0')+' · Δ '+Math.round(hueDifference(p))+'°';
  $('comparePhoto').src='data:image/webp;base64,'+thumbs[p.id][1];
  $('comparePhoto').title='Sample #'+(p.id+1);
  $('results').replaceChildren();
  for(const [key,[name]] of Object.entries(methods)){
    const c=p.colors[key],row=document.createElement('div');
    const swatch=document.createElement('i'),values=document.createElement('b');
    swatch.style.background='hsl('+c.H*360+' '+c.S*100+'% '+c.L*100+'%)';
    values.textContent=(c.S<.005?'—':Math.round(c.H*360)+'°')+' '+Math.round(c.S*100)+'% '+Math.round(c.L*100)+'%';
    row.classList.toggle('active',method===key);
    row.append(swatch,name,values);$('results').append(row);
  }
}
function changeMethod(key){
  method=key;
  for(const button of $('methods').children){
    const active=button.value===key;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  }
  $('methodHelp').textContent=methods[key][1];
  showComparison(comparison);
  if(!applyingView)layout();
}
for(const [key,[name]] of Object.entries(methods)){
  const button=document.createElement('button');
  button.value=key;button.textContent=name;
  button.onclick=()=>changeMethod(key);$('methods').append(button);
}
let applyingView=false;
for(const [key,view] of Object.entries(views))$('metadata').add(new Option(view.label,key));
function applyView(key){
  currentView=views[key];
  $('metadata').value=key;
  $('colorPanel').hidden=key!=='color';
  applyingView=true;
  const v=currentView;
  sphereMode=v.sphereMode;rootOrder=v.root;
  axes=shapes.map(s=>s[3].split(''));
  axes[v.shape]=v.axes.split('');
  if(v.method)changeMethod(v.method);
  for(const [control,value] of [[amount,v.strength],[sizing,v.size],[spacingControl,v.spacing],[air,v.fog]]){
    control.value=value;control.oninput();
  }
  // Keep the same photo objects and current positions for the animation.
  mode(v.mode);
  applyingView=false;
  choose(v.shape);
}
$('metadata').onchange=()=>applyView($('metadata').value);
$('viewDefault').onclick=()=>applyView($('metadata').value);
function restore(){
  $('look').checked=true;
  $('guide').checked=false;
  background(0);home();applyView($('metadata').value||'color');
}
$('restore').onclick=restore;
for(const key of ['raw','world','screen'])$(key).onclick=()=>mode(key);
$('guide').onchange=redraw;$('defaults').onclick=()=>{if(shape===2){sphereMode=currentView.sphereMode;rootOrder=currentView.root;}axes[shape]=(shape===currentView.shape?currentView.axes:shapes[shape][3]).split('');choose(shape);};
$('spin').onclick=()=>spinning(!spin);$('reset').onclick=home;
$('full').onclick=()=>document.body.classList.toggle('wide');
$('turn').onclick=()=>{spinning(false);rotateCamera(PI,0);redraw();};
function manualZoom(mult,x,y){
  interrupt();magnify(mult,x,y);
}
$('minus').onclick=()=>manualZoom(.8);$('plus').onclick=()=>manualZoom(1.25);
$('look').onchange=clearLook;
window.onblur=clearLook;
document.onvisibilitychange=clearLook;
window.onkeydown=e=>{
  if(e.metaKey||e.altKey||e.ctrlKey||e.target.matches('input,select'))return;
  if(/^[1-6]$/.test(e.key))choose(Number(e.key)-1);
  if(e.code==='Space'&&!e.target.matches('button')){e.preventDefault();spinning(!spin);}
  if(e.code==='KeyR')home();
  if(e.code==='KeyB'&&lookingAround()&&!e.repeat)$('turn').click();
  if(e.code==='KeyF')$('full').click();
};
const pointers=new Map(),tip=$('tip');
let dragged=false,start,pressedPhoto=null;
const hit=(x,y)=>visible.findLast(p=>p.progress>.5&&x>=p.x&&x<=p.x+p.w&&y>=p.y&&y<=p.y+p.h);
const describe=p=>'#'+String(p.id+1).padStart(3,'0')+' · H '+Math.round(p.color.H*360)+'°  S '+Math.round(p.color.S*100)+'%  L '+Math.round(p.color.L*100)+'%';
canvas.onwheel=e=>{e.preventDefault();manualZoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-150,150)*.0025),e.offsetX,e.offsetY);};
canvas.onpointerdown=e=>{
  if(e.button!==0)return;
  canvas.setPointerCapture(e.pointerId);tip.hidden=true;
  start=[e.offsetX,e.offsetY];pointers.set(e.pointerId,start);dragged=pointers.size>1;
  pressedPhoto=hit(...start);
  canvas.style.cursor='grabbing';
  if(spin)spinning(false);
};
canvas.onpointermove=e=>{
  const x=e.offsetX,y=e.offsetY,prev=pointers.get(e.pointerId);
  if(!prev){
    if(lookingAround()&&e.pointerType==='mouse'&&!pointers.size&&!spin&&!flight&&$('look').checked){
      aimX=-clamp(2*x/width-1,-1,1)*.055;
      aimY=clamp(2*y/height-1,-1,1)*.045;
      redraw();
    }
    const p=hit(x,y);canvas.style.cursor=p?'pointer':'grab';tip.hidden=!p||spin;
    if(p){if(comparison!==p)showComparison(p);tip.textContent=describe(p);tip.style.left=clamp(x+16,0,width-225)+'px';tip.style.top=Math.max(2,y-36)+'px';}
    return;
  }
  const mx=x-prev[0],my=y-prev[1];
  if(!dragged&&Math.hypot(x-start[0],y-start[1])<=4)return;
  if(!dragged||flight||selected)interrupt();
  dragged=true;
  if(pointers.size===2){
    const [a,b]=[...pointers.values()].find(v=>v!==prev);
    magnify(Math.hypot(x-a,y-b)/Math.max(1,Math.hypot(prev[0]-a,prev[1]-b)),(a+prev[0])/2,(b+prev[1])/2);
    pan(mx/2,my/2);
  }else if(e.shiftKey){pan(mx,my);}
  else{
    const rate=lookingAround()?1/lens(target.eye).focal:-.007;
    rotateCamera(mx*rate,-my*rate);
  }
  pointers.set(e.pointerId,[x,y]);redraw();
};
canvas.onpointerleave=()=>{
  tip.hidden=true;
  clearLook();
};
canvas.onpointercancel=e=>pointers.delete(e.pointerId);
canvas.onpointerup=e=>{
  if(!pointers.delete(e.pointerId))return;
  canvas.style.cursor='grab';
  if(!dragged&&pressedPhoto)focusPhoto(pressedPhoto);
  pressedPhoto=null;
};
new ResizeObserver(()=>{
  settleTime=0;
  width=canvas.clientWidth;height=canvas.clientHeight;scale=Math.min(width,height);
  dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);redraw();
}).observe(canvas);
restore();
let count=0;
Promise.all(thumbs.map(async ([ratio,src],id)=>{
  const img=new Image();img.src='data:image/webp;base64,'+src;await img.decode();
  $('count').textContent=String(++count).padStart(3,'0')+' / '+thumbs.length;
  return {id,img,res:64,ratio,colors:measure(img)};
})).then(items=>{
  photos=items;
  examples=photos.filter(p=>hueDifference(p)>45).sort((a,b)=>hueDifference(b)-hueDifference(a));
  $('nextExample').disabled=!examples.length;
  showComparison(photos[0]);$('load').hidden=true;layout();}).catch(err=>{
  $('load').textContent='사진을 불러올 수 없어요. '+err.message;console.error(err);
});
