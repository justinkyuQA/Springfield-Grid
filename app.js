import * as T from './three.module.js';
import {buildTraversalMap,newCube,blocked,actCube,moveCube,gripCandidate} from './traversal.mjs?v=4';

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
const mapSigns=[];
const actorButtons=new Map();
const zoomLimits=[55,75];
let streetSegments=[];
let playing=false,cube,map,cubeMesh,cubeEdge,viewerPose=null,note='',noticeUntil=0;
let padPresent=false,padTrigger=false;
let hintsAt=0;
let city=null, cityOverview=null, cityOrigin='', cityWanted=new Set(), overviewPending=false;
let coreMap=[],coreStreets=[],wideGround;
const cityTiles=new Map(), tileRequests=new Map();
let cityErrors=0, cityModeStyle='';
const cityURL='./city-v4/';
const cityWidth={arterial:15,big:10,street:7,service:3.8,path:1.5};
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
    if(n>8){
      for(const hBand of [Math.min(3.5,h*.35),h-.32]){
        edge(xyz(a,hBand),xyz(b,hBand),'dim');
      }
    }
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
function frontage(building){
  const p=building.polygon;
  let best=null;
  const winding=Math.sign(p.reduce((sum,q,i)=>{
    const r=p[(i+1)%p.length];return sum+q[0]*r[1]-q[1]*r[0];
  },0))||1;
  for(let j=0;j<p.length;j++){
    const a=p[j],b=p[(j+1)%p.length],dx=b[0]-a[0],dz=b[1]-a[1],d=Math.hypot(dx,dz);
    const x=(a[0]+b[0])/2,z=(a[1]+b[1])/2;
    const nx=winding*dz/d,nz=-winding*dx/d;
    if(d<8||nx*(-x)+nz*(-z)<=0)continue;
    const score=Math.hypot(x,z)-Math.min(d,32)*.3;
    if(!best||score<best.score)best={x,z,dx:dx/d,dz:dz/d,nx,nz,d,score};
  }
  if(!best)return;
  const {x,z,dx,dz,nx,nz,d}=best;
  const on=(s,y,o=.07)=>[x+dx*s+nx*o,y,z+dz*s+nz*o];
  const w=Math.min(8,d*.65)/2;
  const key=building.id==='839654761'?'accent':'edge';
  const frame=[on(-w,.08),on(-w,3.25),on(w,3.25),on(w,.08)];
  for(let j=0;j<3;j++)edge(frame[j],frame[j+1],key);
  for(const div of [-.5,0,.5])edge(on(w*div,.1),on(w*div,3.25),'dim');
  const a=on(-w,3.3),b=on(w,3.3),c=on(-w,3.15,.65),e=on(w,3.15,.65);
  tri(a,b,c,'wall');tri(b,e,c,'wall');
  edge(a,c,key);edge(c,e,key);edge(e,b,key);
}
function paletteItem(item,tone){
  item.material.color.setHex(tone[item.userData.colorKey]);
}
function makeBatch(parent,buckets,lines){
  for(const [key,verts] of Object.entries(buckets)){
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
    const material=lines?new T.LineBasicMaterial():new T.MeshBasicMaterial({side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
    const item=lines?new T.LineSegments(geo,material):new T.Mesh(geo,material);
    item.userData.colorKey=key;parent.add(item);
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
  for(const b of data.buildings){
    structure(b.polygon,b.height,b.id==='839654761'?'accent':'edge',Math.min(5,b.levels||Math.max(1,Math.round(b.height/4))));
    if(b.name||Math.min(...b.polygon.map(([x,z])=>Math.hypot(x,z)))<42)frontage(b);
  }
  streetSegments=data.ways.filter(w=>w.name&&roadWidth[w.kind]>=4).flatMap(
    w=>w.path.slice(1).map((b,i)=>({a:w.path[i],b,name:w.name})));
  const named=['Park Central East','Park Central North','Park Central South','Park Central West','North Boonville Avenue','East Olive Street','South Patton Avenue'];
  for(const name of named){
    const candidates=streetSegments.filter(s=>s.name===name&&Math.hypot(s.a[0]-s.b[0],s.a[1]-s.b[1])>7)
      .map(s=>({x:(s.a[0]+s.b[0])/2,z:(s.a[1]+s.b[1])/2}));
    candidates.sort((a,b)=>Math.hypot(a.x,a.z)-Math.hypot(b.x,b.z));
    const p=candidates.find(({x,z})=>Math.hypot(x,z)<117&&mapSigns.every(v=>Math.hypot(v.x-x,v.z-z)>13));
    if(!p)continue;
    edge([p.x,0,p.z],[p.x,3.2,p.z],'dim');
    mapSigns.push({...p,name});
  }
  world=new T.Group();
  makeBatch(world,fills,false);makeBatch(world,strokes,true);scene.add(world);fills={};strokes={};
  for(const label of mapSigns){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
    const obj=new T.Sprite(new T.SpriteMaterial({map:texture,transparent:true,depthWrite:false}));
    obj.position.set(label.x,3.25,label.z);
    obj.scale.set(clamp(label.name.length*.34,4.4,8.4),1.18,1);
    scene.add(obj);Object.assign(label,{canvas,texture,obj});
  }
}
function buildCityTile(raw){
  const b=raw.b.map(([id,height,polygon])=>({id,height,polygon}));
  const named=[];
  for(const [kind,name,x,z,x2,z2] of raw.r){
    const a=[x,z],v=[x2,z2], width=cityWidth[kind];
    if(!width)continue;
    ribbon([a,v],width,.002,kind==='path'?'dim':'road');
    if(kind==='big'||kind==='arterial')edge([x,.019,z],[x2,.019,z2],'major');
    if(name)named.push({a,b:v,name});
  }
  for(const building of b)structure(building.polygon,building.height,'dim',0);
  const group=new T.Group();
  makeBatch(group,fills,false);makeBatch(group,strokes,true);fills={};strokes={};
  for(const item of group.children)paletteItem(item,modes[style]);
  group.visible=false;scene.add(group);
  return {group,collision:buildTraversalMap(b),named,last:performance.now()};
}
function syncCity(){
  const more=[],names=[];
  for(const [key,tile] of cityTiles){
    tile.group.visible=cityWanted.has(key);
    if(tile.group.visible){tile.last=performance.now();more.push(...tile.collision);names.push(...tile.named)}
  }
  map=[...coreMap,...more];streetSegments=[...coreStreets,...names];
  if(cityTiles.size>21){
    const inactive=[...cityTiles.entries()].filter(([k])=>!cityWanted.has(k)).sort((a,b)=>a[1].last-b[1].last);
    for(const [key,tile] of inactive.slice(0,cityTiles.size-21)){
      scene.remove(tile.group);for(const o of tile.group.children){o.geometry.dispose();o.material.dispose()}
      cityTiles.delete(key);
    }
  }
  hud=0;hintsAt=0;wake();
}
async function requestTile(key){
  if(tileRequests.has(key)||cityTiles.has(key))return;
  const job=(async()=>{
    try{
      const response=await fetch(cityURL+key+'.json');
      if(!response.ok)throw new Error('Map section unavailable');
      const tile=await response.json();
      if(cityWanted.has(key)){
        cityTiles.set(key,buildCityTile(tile));syncCity();
        if(playing&&blocked(map,cube.x,cube.y,cube.z))placeCube(cube.x,cube.z);
      }
    }catch(err){cityErrors++;console.warn('Could not load map section',key,err);wake();}
  })();
  tileRequests.set(key,job);
  try{await job}finally{tileRequests.delete(key);wake();}
}
function trackCity(x,z){
  if(!city)return;
  const i=Math.floor(x/city.tileSize),j=Math.floor(z/city.tileSize), center=i+'_'+j;
  if(center===cityOrigin)return;
  cityOrigin=center;cityWanted=new Set();
  for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
    const key=(i+dx)+'_'+(j+dz);
    if(city.keys.has(key))cityWanted.add(key);
  }
  syncCity();
  if(cityWanted.has(center))requestTile(center);
  for(const key of cityWanted)requestTile(key);
}
async function initCity(){
  if(location.protocol==='file:')return; // The single-file build remains downtown-only.
  try{
    const response=await fetch(cityURL+'index.json');if(!response.ok)return;
    city=await response.json();city.keys=new Set(city.tiles);
    const mat=new T.MeshBasicMaterial({color:modes[style].ground,side:T.DoubleSide});
    wideGround=new T.Mesh(new T.PlaneGeometry(city.radius*2.1,city.radius*2.1),mat);
    wideGround.rotation.x=-Math.PI/2;wideGround.position.y=-.08;scene.add(wideGround);
    camera.far=1300;camera.updateProjectionMatrix();$('#city-open').hidden=false;
    trackCity(camera.position.x,camera.position.z);wake();
  }catch(err){console.warn('City map is unavailable; keeping downtown.',err);}
}
function viewRadius(){return city?.radius??155}
function placeCube(x,z){
  // Safe placement after a map jump, including cases where a user taps a roof footprint.
  const options=[[x,z]];
  for(const range of [2,5,9,15,25,40])for(let j=0;j<12;j++){
    const a=j*Math.PI/6;options.push([x+range*Math.cos(a),z+range*Math.sin(a)]);
  }
  const p=options.find(([a,b])=>Math.hypot(a,b)<viewRadius()-1&&!blocked(map,a,0,b));
  cube=newCube(...(p??[x,z]));
}
function jumpCity(x,z){
  if(!city)return;
  $('#city-dialog').close();
  const limit=viewRadius()-10, length=Math.hypot(x,z);
  if(length>limit){x*=limit/length;z*=limit/length;}
  cityOrigin='';cityErrors=0;trackCity(x,z);
  if(playing){
    placeCube(x,z);pitch=-.20;yaw=0;hintsAt=0;
  }else{
    if(Math.hypot(x,z)<2){changeView(false);}
    else{camera.position.set(x,Math.max(22,camera.position.y),z);yaw=0;pitch=-.3;over=false;$('#overlook').setAttribute('aria-pressed','false');}
  }
  held.clear();hud=0;wake();
}
function drawOverview(){
  const canvas=$('#city-map'), g=canvas.getContext('2d'), size=canvas.width, center=size/2;
  const scale=center*.94/city.radius,tone=modes[style];
  g.fillStyle=cssHex(tone.bg);g.fillRect(0,0,size,size);
  g.save();g.beginPath();g.arc(center,center,center*.94,0,2*pi);g.clip();
  if(cityOverview){
    g.beginPath();
    for(const [a,b,c,d] of cityOverview){g.moveTo(center+a*scale,center+b*scale);g.lineTo(center+c*scale,center+d*scale)}
    g.strokeStyle=cssHex(tone.dim);g.lineWidth=.85;g.stroke();
  }
  g.restore();g.beginPath();g.arc(center,center,center*.94,0,2*pi);g.strokeStyle=cssHex(tone.edge);g.stroke();
  g.fillStyle=cssHex(tone.accent);g.font='14px ui-monospace,monospace';g.fillText('N ↑',center-12,23);
  const p=playing?cube:camera.position;
  g.beginPath();g.arc(center+p.x*scale,center+p.z*scale,5,0,2*pi);g.fill();
  g.fillStyle=cssHex(tone.edge);g.fillRect(center-2,center-2,4,4);
}
async function showCity(){
  if(!city)return;
  held.clear();$('#city-dialog').showModal();drawOverview();wake();
  if(cityOverview||overviewPending)return;
  overviewPending=true;
  try{const r=await fetch(cityURL+'overview.json');if(r.ok){cityOverview=await r.json();drawOverview();}}
  catch(err){console.warn('City overview roads unavailable',err);}
  finally{overviewPending=false;}
}
function setSkin(name){
  if(!modes[name]||!scene)return;
  style=name;const tone=modes[name];
  scene.background=new T.Color(tone.bg);
  scene.fog=new T.Fog(tone.bg,98,229);
  cubeMesh.material.color.setHex(tone.accent);
  cubeEdge.material.color.setHex(tone.edge);
  for(const item of world.children)paletteItem(item,tone);
  for(const tile of cityTiles.values())for(const item of tile.group.children)paletteItem(item,tone);
  if(wideGround)wideGround.material.color.setHex(tone.ground);
  cityModeStyle='';
  for(const label of mapSigns){
    const c=label.canvas.getContext('2d');
    c.clearRect(0,0,512,96);
    c.fillStyle=cssHex(tone.bg);c.fillRect(3,4,506,88);
    c.strokeStyle=cssHex(tone.edge);c.lineWidth=5;c.strokeRect(4,5,504,86);
    c.fillStyle=cssHex(tone.accent);c.font='700 32px monospace';c.textAlign='center';c.textBaseline='middle';
    c.fillText(label.name.toUpperCase(),256,50,480);
    label.texture.needsUpdate=true;
  }
  for(const b of document.querySelectorAll('[data-skin]'))b.setAttribute('aria-pressed',String(b.dataset.skin===name));
  document.documentElement.style.setProperty('--lime',cssHex(tone.accent));
  hud=0;wake();
}
function setZoom(fov){
  camera.fov=clamp(fov,...zoomLimits);camera.updateProjectionMatrix();
  $('#zoom-in').disabled=camera.fov<=zoomLimits[0];
  $('#zoom-out').disabled=camera.fov>=zoomLimits[1];wake();
}
function setMode(on){
  if(on===playing)return;
  held.clear();for(const b of actorButtons.keys())delete b.dataset.held;actorButtons.clear();
  if(on){
    viewerPose={pos:camera.position.clone(),yaw,pitch,fov:camera.fov,over};
    if(city&&Math.hypot(camera.position.x,camera.position.z)>155){placeCube(camera.position.x,camera.position.z);pitch=-.22;}
    else resetCube();
  }else if(viewerPose){
    camera.position.copy(viewerPose.pos);({yaw,pitch,over}=viewerPose);setZoom(viewerPose.fov);
  }
  playing=on;cubeMesh.visible=on;
  document.body.dataset.mode=on?'play':'view';
  $('#action-row').hidden=!on;$('#play-status').hidden=!on;
  $('#play-mode').textContent=on?'Free camera':'Play cube';
  $('#play-mode').setAttribute('aria-pressed',String(on));
  renderer.domElement.focus({preventScroll:true});hud=0;hintsAt=0;wake();
}
function resetCube(){
  cube=newCube(-5.37,-42.89);yaw=-.022;pitch=-.22;note='';noticeUntil=0;setZoom(65);
}
function moveTap(code){
  const forward=code==='KeyW'?1:code==='KeyS'?-1:0;
  const side=code==='KeyD'?1:code==='KeyA'?-1:0;
  if(playing){
    const input={forward,side,yaw,radiusLimit:typeof viewRadius==='function'?viewRadius()-1:155};
    // A short phone tap still moves even when it ends before the second animation frame.
    moveCube(cube,map,input,.045);moveCube(cube,map,input,.045);
  }else{
    camera.position.x+=(-Math.sin(yaw)*forward+Math.cos(yaw)*side)*.54;
    camera.position.z+=(-Math.cos(yaw)*forward-Math.sin(yaw)*side)*.54;
    const maxRadius=typeof viewRadius==='function'?viewRadius()-1:154;
    const d=Math.hypot(camera.position.x,camera.position.z);
    if(d>maxRadius){camera.position.x*=maxRadius/d;camera.position.z*=maxRadius/d;}
  }
  hintsAt=0;hud=0;wake();
}
function directTouchButton(b,action){
  let lastTouch=-1000;
  b.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch'&&e.pointerType!=='pen')return;
    lastTouch=performance.now();e.preventDefault();action();
  });
  b.addEventListener('click',()=>{if(performance.now()-lastTouch>600)action()});
}
function playerAction(action){
  if(!playing)return;
  note=actCube(cube,action,map);noticeUntil=performance.now()+900;hintsAt=0;wake();
}
function playerCamera(){
  const focus=new T.Vector3(cube.x,cube.y+.9,cube.z);
  const back=new T.Vector3(Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
  const d=6.1;let clear=d;
  for(let i=.65;i<=d;i+=.25){
    if(blocked(map,focus.x+back.x*i,focus.y+back.y*i,focus.z+back.z*i,.12)){
      clear=Math.max(.55,i-.3);break;
    }
  }
  camera.position.copy(focus).addScaledVector(back,clear);
  camera.lookAt(focus);
  cubeMesh.position.set(cube.x,cube.y+.5,cube.z);
}
function drawPlayUI(now){
  if(now-hintsAt<90&&hintsAt!==0)return;
  hintsAt=now;
  const {state,y,grip}=cube;
  const maybe=state==='wall'||!!gripCandidate(cube,map);
  $('#cube-state').textContent=({wall:'ON WALL',air:'AIRBORNE',glide:'GLIDING',ground:y>.2?'ON ROOF':'ON FOOT'})[state];
  const tips={
    wall:y>=grip?.o.h-.18?'Hold ↑ to pull onto the roof.':'Tap or hold ↑ / ↓ to climb.',
    air:maybe?'Grab to catch this wall.':'Press Glide or G to sail forward.',
    glide:maybe?'Press Grab to catch this wall.':'Drag to steer. Approach a wall to grab.',
    ground:y>.2?(maybe?'Grab at the edge to climb down.':'Walk to an edge, or jump and glide.'):(maybe?'Press Grab or C, then hold ↑.':'Tap or hold ↑ to reach a wall.')
  };
  $('#cube-tip').textContent=now<noticeUntil&&note?note:tips[state];
  $('#grab').dataset.ready=String(maybe);
  $('#grab').firstChild.textContent=state==='wall'?'Release ':'Grab ';
  $('#glide').setAttribute('aria-pressed',String(state==='glide'));
}
function changeView(up){
  over=up;
  camera.position.set(...(up?[15,85,95]:[-13,2.1,20]));
  yaw=up?.17:-.51;pitch=up?-.66:.025;
  $('#overlook').setAttribute('aria-pressed',String(up));setZoom(65);
}
function drawMap(){
  const p=playing?cube:camera.position;
  const regional=Math.hypot(p.x,p.z)>160;
  const w=radar.width,h=radar.height,k=regional?.21:.58, ox=w/2-(regional?p.x*k:0),oz=h/2-(regional?p.z*k:0);
  const tone=modes[style];ctx.fillStyle=cssHex(tone.bg);ctx.fillRect(0,0,w,h);
  const path=(p,close)=>{
    ctx.beginPath();p.forEach(([x,z],i)=>ctx[i===0?'moveTo':'lineTo'](ox+x*k,oz+z*k));
    if(close)ctx.closePath();
  };
  ctx.strokeStyle=cssHex(tone.major);ctx.lineWidth=1.4;
  if(regional){
    ctx.beginPath();
    for(const s of streetSegments)if(Math.abs(s.a[0]-p.x)<535&&Math.abs(s.a[1]-p.z)<480){
      ctx.moveTo(ox+s.a[0]*k,oz+s.a[1]*k);ctx.lineTo(ox+s.b[0]*k,oz+s.b[1]*k);
    }
    ctx.stroke();
  }else for(const r of data.ways)if(roadWidth[r.kind]>5){path(r.path,false);ctx.stroke()}
  ctx.fillStyle=cssHex(tone.dim);
  for(const b of data.buildings){path(b.polygon,true);ctx.fill()}
  if(data.plaza.length){ctx.strokeStyle=cssHex(tone.edge);path(data.plaza,true);ctx.stroke()}
  const x=ox+p.x*k,z=oz+p.z*k;
  ctx.beginPath();ctx.arc(x,z,3,0,2*pi);ctx.fillStyle=cssHex(tone.accent);ctx.fill();
  ctx.beginPath();ctx.moveTo(x,z);ctx.lineTo(x-Math.sin(yaw)*12,z-Math.cos(yaw)*12);ctx.strokeStyle=ctx.fillStyle;ctx.stroke();
  let nearest='Park Central Square', dMin=Infinity;
  for(const s of streetSegments){
    const [ax,az]=s.a,[bx,bz]=s.b,dx=bx-ax,dz=bz-az,l=dx*dx+dz*dz;
    const fraction=l?clamp(((p.x-ax)*dx+(p.z-az)*dz)/l,0,1):0;
    const d=(p.x-ax-fraction*dx)**2+(p.z-az-fraction*dz)**2;
    if(d<dMin){dMin=d;nearest=s.name;}
  }
  const here=$('#street');
  if(regional&&dMin>160**2)nearest=tileRequests.size?'Loading district…':'Springfield';
  here.textContent=nearest;here.title='Nearest named street: '+nearest;
  position.textContent=Math.abs(Math.round(p.x))+(p.x<0?' W':' E')+' / '+Math.abs(Math.round(p.z))+(p.z>0?' S':' N')+' / '+p.y.toFixed(1)+' m';
}
function wake(){dirty=true;if(!raf)raf=requestAnimationFrame(frame)}
function active(){return [...held].some(c=>movement.has(c))}
const movement=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
function frame(now){
  raf=0;const dt=last?Math.min(.05,(now-last)/1000):0;last=now;
  const down=c=>held.has(c)?1:0;
  const pad=window.SGPad?.read();
  padPresent=!!pad;
  const a=clamp(down('ArrowLeft')-down('ArrowRight')-(pad?.lookX||0),-1,1);
  const b=clamp(down('ArrowUp')-down('ArrowDown')-(pad?.lookY||0),-1,1);
  const f=clamp(down('KeyW')-down('KeyS')+(pad?.y||0),-1,1);
  const r=clamp(down('KeyD')-down('KeyA')+(pad?.x||0),-1,1),up=down('KeyE')-down('KeyQ');
  if(playing&&pad){
    if(pad.jump)playerAction('jump');
    if(pad.grab)playerAction('grab');
    if(pad.glide&&cube.state==='air')playerAction('glide');
    if(padTrigger&&!pad.glide&&cube.state==='glide')playerAction('glide');
    padTrigger=pad.glide;
  }else if(padTrigger){
    if(playing&&cube.state==='glide')playerAction('glide');
    padTrigger=false;
  }
  const scale=(held.has('ShiftLeft')||held.has('ShiftRight')?(city&&!playing?68:16):7)*dt/(Math.hypot(f,r,up)||1);
  if(playing){
    yaw+=a*1.55*dt;pitch=clamp(pitch+b*1.25*dt,-1.22,.18);
    const inMotion=cube.state==='air'||cube.state==='glide';
    if(a||b||f||r||inMotion){
      moveCube(cube,map,{forward:f,side:r,yaw,fast:held.has('ShiftLeft')||held.has('ShiftRight'),radiusLimit:viewRadius()-1},dt);
      dirty=true;
    }
  }else if(a||b||f||r||up){
    yaw+=a*1.55*dt;pitch=clamp(pitch+b*1.25*dt,-1.45,1.45);
    camera.position.x+=(-Math.sin(yaw)*f+Math.cos(yaw)*r)*scale;
    camera.position.z+=(-Math.cos(yaw)*f-Math.sin(yaw)*r)*scale;
    const d=Math.hypot(camera.position.x,camera.position.z);
    if(d>viewRadius()-1){camera.position.x*=(viewRadius()-1)/d;camera.position.z*=(viewRadius()-1)/d;}
    camera.position.y=clamp(camera.position.y+up*scale,1.7,110);
    dirty=true;
  }
  if(playing&&noticeUntil&&now>=noticeUntil){noticeUntil=0;hintsAt=0;dirty=true;}
  if(dirty){
    dirty=false;
    if(playing){playerCamera();drawPlayUI(now);}else camera.rotation.set(pitch,yaw,0,'YXZ');
    const p=playing?cube:camera.position;
    trackCity(p.x,p.z);
    const lighting=city&&Math.hypot(p.x,p.z)>150?'wide':'center';
    if(lighting!==cityModeStyle){
      cityModeStyle=lighting;const c=modes[style];
      scene.fog=new T.Fog(c.bg,...(lighting==='wide'?[265,690]:[98,229]));
    }
    renderer.render(scene,camera);
    if(now-hud>70||!active()){drawMap();hud=now}
    window.springfieldView={x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw,pitch,fov:camera.fov,skin:style,cube:playing?{x:cube.x,y:cube.y,z:cube.z,state:cube.state,building:cube.grip?.o.id??null}:null,city:city?{radius:city.radius,active:[...cityWanted].filter(k=>cityTiles.has(k)).length,total:city.tiles.length,errors:cityErrors}:null,draws:renderer.info.render.calls,buildings:data.buildings.length};
  }
  if(padPresent||active()||playing&&(cube.state==='air'||cube.state==='glide'||now<noticeUntil)){
    if(!raf)raf=requestAnimationFrame(frame);
  }else last=0;
}
function bind(){
  addEventListener('keydown',e=>{
    if(cd.open||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,textarea,[contenteditable]'))return;
    if(e.code==='KeyR'){e.preventDefault();playing?resetCube():changeView(false);return;}
    if(playing&&['KeyC','KeyG','Space'].includes(e.code)&&!(e.code==='Space'&&e.target.closest('button'))){
      e.preventDefault();if(!e.repeat)playerAction({KeyC:'grab',KeyG:'glide',Space:'jump'}[e.code]);return;
    }
    if(['Equal','NumpadAdd','Minus','NumpadSubtract'].includes(e.code)){
      e.preventDefault();if(!e.repeat)setZoom(camera.fov+(['Minus','NumpadSubtract'].includes(e.code)?5:-5));return;
    }
    if(!movement.has(e.code)&&!e.code.startsWith('Shift'))return;
    e.preventDefault();held.add(e.code);wake();
  });
  addEventListener('keyup',e=>{held.delete(e.code);});
  const release=()=>{held.clear();drag=null;for(const b of actorButtons.keys())delete b.dataset.held;actorButtons.clear();wake()};
  addEventListener('blur',release);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release()});
  const cd=$('#city-dialog');
  $('#city-open').addEventListener('click',showCity);$('#city-close').addEventListener('click',()=>cd.close());
  for(const b of document.querySelectorAll('[data-city]'))b.addEventListener('click',()=>jumpCity(...b.dataset.city.split(',').map(Number)));
  $('#city-map').addEventListener('click',e=>{
    const box=e.currentTarget.getBoundingClientRect();
    const x=((e.clientX-box.left)/box.width-.5)*city.radius/.47;
    const z=((e.clientY-box.top)/box.height-.5)*city.radius/.47;
    if(Math.hypot(x,z)<=city.radius)jumpCity(x,z);
  });
  const cv=renderer.domElement;cv.tabIndex=0;cv.setAttribute('aria-label','3D map view');
  cv.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag=[e.clientX,e.clientY,e.pointerId];cv.setPointerCapture(e.pointerId)});
  cv.addEventListener('pointermove',e=>{if(!drag||drag[2]!==e.pointerId)return;yaw-=(e.clientX-drag[0])*.004;pitch=clamp(pitch-(e.clientY-drag[1])*.004,playing?-1.22:-1.45,playing?.18:1.45);drag=[e.clientX,e.clientY,e.pointerId];wake()});
  cv.addEventListener('lostpointercapture',()=>{drag=null});
  for(const b of document.querySelectorAll('[data-skin]'))b.addEventListener('click',()=>setSkin(b.dataset.skin));
  for(const b of document.querySelectorAll('[data-hold]')){
    let lastPointer=-1000;
    b.addEventListener('pointerdown',e=>{
      if(e.pointerType==='mouse'&&e.button!==0)return;
      lastPointer=performance.now();
      e.preventDefault();
      actorButtons.set(b,e.pointerId);b.dataset.held='true';held.add(b.dataset.hold);
      try{b.setPointerCapture(e.pointerId)}catch{}
      moveTap(b.dataset.hold);
    });
    const stop=e=>{
      if(actorButtons.get(b)!==e.pointerId)return;
      actorButtons.delete(b);delete b.dataset.held;held.delete(b.dataset.hold);wake();
    };
    for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,stop);
    b.addEventListener('pointerleave',e=>{if(!b.hasPointerCapture(e.pointerId))stop(e);});
    // Keyboard activation and in-app browsers that synthesize only a click.
    b.addEventListener('click',()=>{if(performance.now()-lastPointer>600)moveTap(b.dataset.hold);});
  }
  $('#zoom-in').addEventListener('click',()=>setZoom(camera.fov-5));
  $('#zoom-out').addEventListener('click',()=>setZoom(camera.fov+5));
  $('#reset').addEventListener('click',()=>{if(playing){resetCube();cv.focus({preventScroll:true});}else changeView(false);});
  $('#play-mode').addEventListener('click',()=>setMode(!playing));
  for(const k of ['grab','jump','glide'])directTouchButton($('#'+k),()=>playerAction(k));
  $('#overlook').addEventListener('click',()=>changeView(!over));
  const fit=()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight,false);wake()};
  addEventListener('resize',fit);fit();
}
async function start(){
  if(window.sgRenderMode==='canvas2d')return;
  const resp=await fetch('./park-central.json');if(!resp.ok)throw new Error('Map data missing');
  data=await resp.json();if(window.sgRenderMode==='canvas2d')return;scene=new T.Scene();
  camera=new T.PerspectiveCamera(65,1,.18,410);
  renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.35));
  renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();status.hidden=false;status.textContent='Graphics context lost. Reload this tab to restart the map.';cancelAnimationFrame(raf);raf=0});
  $('#viewport').append(renderer.domElement);geometry();
  map=coreMap=buildTraversalMap(data.buildings);coreStreets=streetSegments;
  const shape=new T.BoxGeometry(1,1,1);
  cubeMesh=new T.Mesh(shape,new T.MeshBasicMaterial({color:0xbef4a5,transparent:true,opacity:.8}));
  cubeEdge=new T.LineSegments(new T.EdgesGeometry(shape),new T.LineBasicMaterial({color:0x75e965}));
  cubeMesh.add(cubeEdge);scene.add(cubeMesh);cubeMesh.visible=false;
  changeView(false);setSkin('grid');bind();
  if(document.body.dataset.start==='play'||new URLSearchParams(location.search).get('play')==='1')setMode(true);
  window.sgRenderMode='webgl';status.hidden=true;initCity();
  if(window.SGPad?.available())setInterval(()=>{if(window.SGPad.probe()&&!padPresent)wake();},300);
}
start().catch(err=>{console.error(err);if(window.sgUseCanvas)window.sgUseCanvas('WebGL renderer failed');else status.textContent='The map could not start.';});
