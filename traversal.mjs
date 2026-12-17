// Browser-independent cube movement in local map metres. y is the base of the cube.
const radius=.48, catchRange=1.35, wallOffset=.58;
const limit=(v,a,b)=>Math.max(a,Math.min(b,v));
const roofTolerance=.035;
export function buildTraversalMap(list){
  return list.map(({id,polygon:p,height:h})=>{
    const winding=Math.sign(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-b[0]*a[1]},0))||1;
    const edges=[];
    for(let i=0;i<p.length;i++){
      const a=p[i],b=p[(i+1)%p.length],dx=b[0]-a[0],dz=b[1]-a[1],d=Math.sqrt(dx*dx+dz*dz);
      if(d>.01)edges.push({a,dx,dz,d,nx:dz*winding/d,nz:-dx*winding/d});
    }
    return {id,p,h,edges,x0:Math.min(...p.map(a=>a[0])),x1:Math.max(...p.map(a=>a[0])),z0:Math.min(...p.map(a=>a[1])),z1:Math.max(...p.map(a=>a[1]))};
  });
}
export function newCube(x=-13,z=20){
  return {x,y:0,z,vy:0,kickX:0,kickZ:0,kick:0,state:'ground',grip:null};
}
function inside(o,x,z){
  let hit=false;
  for(let i=0,j=o.p.length-1;i<o.p.length;j=i++){
    const [a,c]=o.p[i],[b,d]=o.p[j];
    if((c>z)!==(d>z)&&x<(b-a)*(z-c)/(d-c)+a)hit=!hit;
  }
  return hit;
}
function within(o,x,z,pad=0){return x>=o.x0-pad&&x<=o.x1+pad&&z>=o.z0-pad&&z<=o.z1+pad}
function project(e,x,z){
  const u=limit(((x-e.a[0])*e.dx+(z-e.a[1])*e.dz)/(e.d**2),0,1);
  const px=e.a[0]+e.dx*u,pz=e.a[1]+e.dz*u;
  return {u,px,pz,d2:(px-x)**2+(pz-z)**2};
}
export function blocked(map,x,y,z,r=radius){
  for(const o of map){
    if(y>=o.h-roofTolerance||!within(o,x,z,r))continue;
    if(inside(o,x,z)||o.edges.some(e=>project(e,x,z).d2<r*r))return true;
  }
  return false;
}
export function gripCandidate(c,map){
  if(c.state==='wall')return c.grip;
  let best=null;
  for(const o of map){
    if(c.y>o.h+.14||!within(o,c.x,c.z,catchRange))continue;
    for(const e of o.edges){
      const {u,d2}=project(e,c.x,c.z);
      if(d2>catchRange**2||best&&d2>=best.d2||e.d<.7)continue;
      const t=limit(u,.27/e.d,1-.27/e.d);
      const px=e.a[0]+e.dx*t,pz=e.a[1]+e.dz*t;
      const x=px+e.nx*wallOffset,z=pz+e.nz*wallOffset,y=limit(c.y,0,o.h-.05);
      if(blocked(map,x,y,z))continue;
      best={o,e,px,pz,x,z,y,d2};
    }
  }
  return best;
}
function support(map,x,z,y){
  let h=0;
  for(const o of map)if(o.h<=y+roofTolerance&&o.h>h&&within(o,x,z)&&inside(o,x,z))h=o.h;
  return h;
}
export function actCube(c,action,map){
  if(action==='grab'){
    if(c.state==='wall'){c.state='air';c.grip=null;c.vy=0;return 'Released wall';}
    const g=gripCandidate(c,map);if(!g)return 'Move closer to a wall';
    c.x=g.x;c.y=g.y;c.z=g.z;c.grip=g;c.state='wall';c.vy=0;c.kick=0;
    return 'Wall caught';
  }
  if(action==='jump'){
    if(c.state!=='ground'&&c.state!=='wall')return '';
    if(c.grip){c.kick=.28;c.kickX=c.grip.e.nx*7;c.kickZ=c.grip.e.nz*7;}
    c.grip=null;c.state='air';c.vy=5.8;
    return 'Jump';
  }
  if(action==='glide'){
    if(c.state==='glide'){c.state='air';return 'Glide off';}
    if(c.state!=='air')return 'Jump or step off a roof first';
    c.state='glide';c.vy=limit(c.vy,-1.75,2);
    return 'Gliding';
  }
  return '';
}
export function moveCube(c,map,{forward=0,side=0,yaw=0,fast=false,radiusLimit=Infinity}={},frame=1/60){
  const n=Math.max(1,Math.ceil(frame/(1/90)));const dt=Math.min(.05,frame)/n;
  for(let i=0;i<n;i++)step(c,map,forward,side,yaw,fast,dt,radiusLimit);
}
function step(c,map,f,s,yaw,fast,dt,radiusLimit){
  if(c.state==='wall'){
    const g=c.grip;c.y=limit(c.y+f*2.35*dt,0,g.o.h);
    if(f>0&&c.y>=g.o.h){
      // Move in across the ledge only where the baked roof exists.
      for(const across of [1.02,.68,.34]){
        const x=g.px-g.e.nx*across,z=g.pz-g.e.nz*across;
        if(inside(g.o,x,z)&&!blocked(map,x,g.o.h,z)){c.x=x;c.z=z;c.y=g.o.h;c.grip=null;c.state='ground';return;}
      }
      c.y=g.o.h-.01;return;
    }
    if(f<0&&c.y===0){c.grip=null;c.state='ground';}
    return;
  }
  const gl=c.state==='glide';
  if(gl&&f===0)f=.9;
  const speed=gl?8.6:c.state==='ground'?(fast?8.3:5.5):4.5;
  const k=speed/Math.max(1,Math.sqrt(f*f+s*s));
  let vx=(-Math.sin(yaw)*f+Math.cos(yaw)*s)*k;
  let vz=(-Math.cos(yaw)*f-Math.sin(yaw)*s)*k;
  if(c.kick>0){vx+=c.kickX;vz+=c.kickZ;c.kick=Math.max(0,c.kick-dt);}
  let x=c.x+vx*dt,z=c.z+vz*dt;
  const dist=Math.sqrt(x*x+z*z);
  if(dist>radiusLimit){x*=radiusLimit/dist;z*=radiusLimit/dist;}
  if(!blocked(map,x,c.y,c.z))c.x=x;
  if(!blocked(map,c.x,c.y,z))c.z=z;
  const floor=support(map,c.x,c.z,c.y);
  if(c.state==='ground'){
    if(c.y-floor<=roofTolerance){c.y=floor;return;}
    c.state='air';
  }
  c.vy=gl?Math.max(-1.75,c.vy-dt*6):Math.max(-21,c.vy-14*dt);
  const y=c.y+c.vy*dt;
  if(c.vy<=0&&y<=floor){c.y=floor;c.vy=0;c.state='ground';c.kick=0;}
  else c.y=Math.max(0,y);
}
