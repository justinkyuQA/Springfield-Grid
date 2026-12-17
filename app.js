import * as T from './three.module.js';

const modes={
  grid:{bg:0x070d09, ground:0x0a130c,major:0x244b2c,minor:0x14251a,road:0x101c14,walk:0x1b3623,plaza:0x142b1a,wall:0x102117,edge:0x75e965,dim:0x357e48,accent:0xd6ff91,water:0x102d20},
  mono:{bg:0x24282b, ground:0x45494a,major:0x696d6c,minor:0x505454,road:0x282c31,walk:0x747b7e,plaza:0x686e6b,wall:0x55595c,edge:0xd9e6e5,dim:0x9ba8aa,accent:0xffffff,water:0x5c797f},
  disco:{bg:0x160d26,ground:0x21172f,major:0x483367,minor:0x342749,road:0x22142c,walk:0x462459,plaza:0x33234c,wall:0x302040,edge:0xff65dc,dim:0x716fed,accent:0x8dffe8,water:0x36184f}
};
const $=s=>document.querySelector(s);
const held=new Set(), status=$('#error'), position=$('#position');
const pi=Math.PI;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
let scene,camera,renderer,data,world,style='grid',yaw=0,pitch=0,dirty=true,over=false,drag=null;
let fills={}, strokes={}, raf=0, last=0, hud=0;
const ctx=$('#radar').getContext('2d'), radar=$('#radar');
const roadWidth={primary:14,secondary:13,tertiary:11,residential:8,unclassified:8,service:4,pedestrian:5,footway:1.7,path:1.5,steps:2,living_street:6,primary_link:8,secondary_link:7};
const cssHex=n=>'#'+n.toString(16).padStart(6,'0');
const edge=(a,b,key)=>{(strokes[key]??=[]).push(...a,...b)};
const tri=(a,b,c,key)=>{(fills[key]??=[]).push(...a,...b,...c)};
const xyz=(p,y)=>[p[0],y,p[1]];
const ring=(ps,y,key)=>{for(let j=0;j<ps.length;j++)edge(xyz(ps[j],y),xyz(ps[(j+1)%ps.length],y),key)};
function flat(ps,y,key){
  const shape=ps.map(p=>new T.Vector2(...p));
  for(const [a,b,c] of T.ShapeUtils.triangulateShape(shape,[]))tri(xyz(ps[a],y),xyz(ps[b],y),xyz(ps[c],y),key);
}
function ribbon(ps,w,y,key){
  for(let j=1;j<ps.length;j++){
    const a=ps[j-1],b=ps[j], dx=b[0]-a[0], dz=b[1]-a[1], l=Math.hypot(dx,dz);
    if(l<0.01)continue;
    const ox=dz/l*w/2,oz=-dx/l*w/2;
    const A=[a[0]+ox,y,a[1]+oz],B=[a[0]-ox,y,a[1]-oz],C=[b[0]+ox,y,b[1]+oz],D=[b[0]-ox,y,b[1]-oz];
    tri(A,B,C,key);tri(C,B,D,key);
  }
}
function disk(x,z,r,count=36){
  return Array.from({length:count},(_,i)=>[x+r*Math.cos(i/count*2*pi),z+r*Math.sin(i/count*2*pi)]);
}
function structure(ps,h,key='edge',floors=0){
  flat(ps,h,'wall');ring(ps,h+.025,key);
  for(let i=0;i<ps.length;i++){
    const a=ps[i],b=ps[(i+1)%ps.length];const n=Math.hypot(a[0]-b[0],a[1]-b[1]);
    const aa=xyz(a,0),bb=xyz(b,0),at=xyz(a,h),bt=xyz(b,h);
    tri(aa,at,bb,'wall');tri(bb,at,bt,'wall');edge(aa,at,key);
    if(n<4||!floors)continue;
    const count=Math.min(9,Math.floor(n/3.6));
    const mix=(t,y)=>[a[0]+(b[0]-a[0])*t,y,a[1]+(b[1]-a[1])*t];
    // Pull the edge marks off whichever side the face is visible from.
    const nx=(b[1]-a[1])/n*.025,nz=(a[0]-b[0])/n*.025;
    for(let floor=0;floor<floors;floor++){
      const base=(floor+.44)*h/floors, top=base+Math.min(1.45,h/floors*.31);
      for(let k=0;k<count;k++){
        const t=(k+.5)/count, wt=.24/count;
        const quad=[mix(t-wt,base),mix(t+wt,base),mix(t+wt,top),mix(t-wt,top)];
        for(const sign of [-1,1]){
          const p=quad.map(([x,y,z])=>[x+nx*sign,y,z+nz*sign]);
          for(let m=0;m<4;m++)edge(p[m],p[(m+1)%4],'dim');
        }
      }
    }
  }
}
function geometry(){
  flat([[-141,-136],[141,-136],[141,136],[-141,136]],-.04,'ground');
  for(let u=-140;u<=140;u+=5){const c=u%20===0?'major':'minor';edge([-141,-.02,u],[141,-.02,u],c);edge([u,-.02,-136],[u,-.02,136],c)}
  const sorted=[...data.ways].sort((a,b)=>roadWidth[b.kind]-roadWidth[a.kind]);
  for(const r of sorted){
    const w=roadWidth[r.kind], major=w>=6;
    ribbon(r.path,w+(major?2.4:0),.002,major?'walk':'dim');
    if(major)ribbon(r.path,w,.013,'road');
  }
  if(data.plaza.length>3){flat(data.plaza.slice(0,-1),.03,'plaza');ring(data.plaza.slice(0,-1),.045,'edge')}
  // The fountain is a stylized marker at the mapped fountain node.
  flat(disk(0,0,4.2),.10,'water');ring(disk(0,0,4.3),.13,'accent');
  ring(disk(0,0,3.15),.18,'edge');ring(disk(0,0,1.25),.22,'dim');
  for(let i=0;i<8;i++){const a=i*pi/4;edge([Math.cos(a)*1.3,.3,Math.sin(a)*1.3],[0,2.6,0],'dim')}
  for(const b of data.buildings)structure(b.polygon,b.height,b.id==='839654761'?'accent':'edge',Math.min(5,b.levels||Math.max(1,Math.round(b.height/4))));
  world=new T.Group();
  function batch(buckets,lines){
    for(const [key,verts] of Object.entries(buckets)){
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
      const material=lines?new T.LineBasicMaterial():new T.MeshBasicMaterial({side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
      const item=lines?new T.LineSegments(geo,material):new T.Mesh(geo,material);
      item.userData.colorKey=key;world.add(item);
    }
  }
  batch(fills,false);batch(strokes,true);scene.add(world);fills={};strokes={};
}
function setSkin(name){
  if(!modes[name]||!scene)return;
  style=name;const tone=modes[name];
  scene.background=new T.Color(tone.bg);
  scene.fog=new T.Fog(tone.bg,98,229);
  for(const item of world.children)item.material.color.setHex(tone[item.userData.colorKey]);
  for(const b of document.querySelectorAll('[data-skin]'))b.setAttribute('aria-pressed',String(b.dataset.skin===name));
  document.documentElement.style.setProperty('--lime',cssHex(tone.accent));
  hud=0;wake();
}
function changeView(up){
  over=up;
  camera.position.set(...(up?[15,85,95]:[-13,2.1,20]));
  yaw=up?.17:-.51;pitch=up?-.66:.025;
  $('#overlook').setAttribute('aria-pressed',String(up));wake();
}
function drawMap(){
  const w=radar.width,h=radar.height,k=.58, ox=w/2,oz=h/2;
  const tone=modes[style];ctx.fillStyle=cssHex(tone.bg);ctx.fillRect(0,0,w,h);
  const path=(p,close)=>{
    ctx.beginPath();p.forEach(([x,z],i)=>ctx[i===0?'moveTo':'lineTo'](ox+x*k,oz+z*k));
    if(close)ctx.closePath();
  };
  ctx.strokeStyle=cssHex(tone.major);ctx.lineWidth=1.4;
  for(const r of data.ways)if(roadWidth[r.kind]>5){path(r.path,false);ctx.stroke()}
  ctx.fillStyle=cssHex(tone.dim);
  for(const b of data.buildings){path(b.polygon,true);ctx.fill()}
  if(data.plaza.length){ctx.strokeStyle=cssHex(tone.edge);path(data.plaza,true);ctx.stroke()}
  const p=camera.position, x=ox+p.x*k,z=oz+p.z*k;
  ctx.beginPath();ctx.arc(x,z,3,0,2*pi);ctx.fillStyle=cssHex(tone.accent);ctx.fill();
  ctx.beginPath();ctx.moveTo(x,z);ctx.lineTo(x-Math.sin(yaw)*12,z-Math.cos(yaw)*12);ctx.strokeStyle=ctx.fillStyle;ctx.stroke();
  position.textContent=Math.round(p.x)+' E / '+Math.round(-p.z)+' N / '+p.y.toFixed(1)+' m';
}
function wake(){dirty=true;if(!raf)raf=requestAnimationFrame(frame)}
function active(){return [...held].some(c=>movement.has(c))}
const movement=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
function frame(now){
  raf=0;const dt=last?Math.min(.05,(now-last)/1000):0;last=now;
  const down=c=>held.has(c)?1:0;
  const a=down('ArrowLeft')-down('ArrowRight'), b=down('ArrowUp')-down('ArrowDown');
  const f=down('KeyW')-down('KeyS'), r=down('KeyD')-down('KeyA'), up=down('KeyE')-down('KeyQ');
  const scale=(held.has('ShiftLeft')||held.has('ShiftRight')?16:7)*dt/(Math.hypot(f,r,up)||1);
  if(a||b||f||r||up){
    yaw+=a*1.55*dt;pitch=clamp(pitch+b*1.25*dt,-1.45,1.45);
    camera.position.x=clamp(camera.position.x+(-Math.sin(yaw)*f+Math.cos(yaw)*r)*scale,-126,126);
    camera.position.z=clamp(camera.position.z+(-Math.cos(yaw)*f-Math.sin(yaw)*r)*scale,-119,119);
    camera.position.y=clamp(camera.position.y+up*scale,1.7,110);
    dirty=true;
  }
  if(dirty){
    dirty=false;camera.rotation.set(pitch,yaw,0,'YXZ');renderer.render(scene,camera);
    if(now-hud>70||!active()){drawMap();hud=now}
    window.springfieldView={x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw,pitch,skin:style,draws:renderer.info.render.calls,buildings:data.buildings.length};
  }
  if(active())raf=requestAnimationFrame(frame);else last=0;
}
function bind(){
  addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,textarea,[contenteditable]'))return;
    if(e.code==='KeyR'){e.preventDefault();changeView(false);return;}
    if(!movement.has(e.code)&&!e.code.startsWith('Shift'))return;
    e.preventDefault();held.add(e.code);wake();
  });
  addEventListener('keyup',e=>{held.delete(e.code);});
  const release=()=>{held.clear();drag=null;wake()};
  addEventListener('blur',release);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release()});
  const cv=renderer.domElement;
  cv.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag=[e.clientX,e.clientY,e.pointerId];cv.setPointerCapture(e.pointerId)});
  cv.addEventListener('pointermove',e=>{if(!drag||drag[2]!==e.pointerId)return;yaw-=(e.clientX-drag[0])*.004;pitch=clamp(pitch-(e.clientY-drag[1])*.004,-1.45,1.45);drag=[e.clientX,e.clientY,e.pointerId];wake()});
  cv.addEventListener('lostpointercapture',()=>{drag=null});
  for(const b of document.querySelectorAll('[data-skin]'))b.addEventListener('click',()=>setSkin(b.dataset.skin));
  for(const b of document.querySelectorAll('[data-hold]')){
    b.addEventListener('pointerdown',e=>{b.setPointerCapture(e.pointerId);held.add(b.dataset.hold);wake()});
    b.addEventListener('lostpointercapture',()=>held.delete(b.dataset.hold));
  }
  $('#reset').addEventListener('click',()=>changeView(false));
  $('#overlook').addEventListener('click',()=>changeView(!over));
  const fit=()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight,false);wake()};
  addEventListener('resize',fit);fit();
}
async function start(){
  const resp=await fetch('./park-central.json');if(!resp.ok)throw new Error('Map data missing');
  data=await resp.json();scene=new T.Scene();
  camera=new T.PerspectiveCamera(65,1,.18,410);
  renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.35));
  renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();status.hidden=false;status.textContent='Graphics context lost. Reload this tab to restart the map.';cancelAnimationFrame(raf);raf=0});
  $('#viewport').append(renderer.domElement);geometry();changeView(false);setSkin('grid');bind();status.hidden=true;
}
start().catch(err=>{console.error(err);status.textContent='The map could not start. Try a WebGL 2 browser with graphics acceleration enabled.'});
