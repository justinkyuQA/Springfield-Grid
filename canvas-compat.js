/* Springfield Grid: dependency-free Canvas 2D perspective renderer, ES5. */
(function(root,doc){
  'use strict';
  var vp=doc.getElementById('viewport'), status=doc.getElementById('error'), pg=root.SGPhysics;
  var enabled=false, data=null, core=[], physics=[], city=null, index={}, tiles={}, pending={}, wanted={}, current='', mapLines=null;
  var pos={x:-13,y:2.1,z:20}, yaw=-.51,pitch=.025,fov=65, cube=null, saved=null, notice='', expires=0, trigger=false, over=false;
  var canvas,ctx,W,H,F,cy,cz,sn,cs,eyes,raf=0,last=0,dirty=false,k={},mouse=null, activePad=false, hudTime=0;
  var C={
    grid:['#070d09','#264a2a','#355e37','#71df59','#d6ff91','#a1ff74'],
    mono:['#22282b','#535e63','#78898f','#babecd','#fff','#ebf4ff'],
    disco:['#190d24','#49345e','#774b8c','#f364e1','#bfffe5','#fc6be1']
  }, skin='grid';
  var codes={65:'a',68:'d',87:'w',83:'s',81:'q',69:'e',37:'l',39:'r',38:'u',40:'b',16:'fast'};
  var paths={KeyA:'a',KeyW:'w',KeyS:'s',KeyD:'d',KeyQ:'q',KeyE:'e'};
  var size=640,noWebGLReason='';
  var now=function(){return root.performance&&root.performance.now?root.performance.now():Date.now();};
  var request=root.requestAnimationFrame||root.webkitRequestAnimationFrame||function(f){return root.setTimeout(function(){f(now());},20);};
  function id(s){return doc.getElementById(s);}
  function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
  function hypot(x,z){return Math.sqrt(x*x+z*z);}
  function hide(el,off){if(off)el.setAttribute('hidden','');else el.removeAttribute('hidden');}
  function text(el,s){el.textContent=s;}
  function readJSON(url, cb){
    var x=new XMLHttpRequest();
    x.open('GET',url,true);x.timeout=16000;
    x.onload=function(){if(x.status!==200){cb(null);return;}var info=null;try{info=JSON.parse(x.responseText);}catch(e){}cb(info);};
    x.onerror=x.ontimeout=function(){cb(null);};x.send();
  }
  function wake(){dirty=true;if(!raf)raf=request.call(root,frame);}
  function color(i){return C[skin][i];}
  function viewPoint(p){
    var x=p[0]-eyes.x,y=p[1]-eyes.y,z=p[2]-eyes.z;
    var dx=-sn*x-cs*z;return [cs*x-sn*z,y*cz-dx*cy,dx*cz+y*cy];
  }
  function project(p){return p[2]>.22?[W/2+p[0]*F/p[2],H/2-p[1]*F/p[2]]:null;}
  function clipLine(a,b){
    var den,t;
    if(a[2]<=.23&&b[2]<=.23)return;
    if(a[2]<.23){den=b[2]-a[2];t=(.23-a[2])/den;a=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),.23];}
    if(b[2]<.23){den=a[2]-b[2];t=(.23-b[2])/den;b=[b[0]+t*(a[0]-b[0]),b[1]+t*(a[1]-b[1]),.23];}
    a=project(a);b=project(b);
    if(a&&b){ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);}
  }
  function line(a,b){clipLine(viewPoint(a),viewPoint(b));}
  function outline(p,y){
    var a,b,j;
    for(j=0;j<p.length;j++){a=p[j];b=p[(j+1)%p.length];line([a[0],y,a[1]],[b[0],y,b[1]]);}
  }
  function path(p,y){
    var a,b,j;for(j=1;j<p.length;j++){a=p[j-1];b=p[j];line([a[0],y,a[1]],[b[0],y,b[1]]);}
  }
  function shell(building){
    var p=building.polygon,h=building.height,j,a;
    outline(p,0);outline(p,h);
    for(j=0;j<p.length;j++){a=p[j];line([a[0],0,a[1]],[a[0],h,a[1]]);}
    if(h>7&&p.length<16&&hypot(p[0][0]-eyes.x,p[0][1]-eyes.z)<65)outline(p,h*.43);
  }
  function flatTexture(){
    var gx=Math.round(eyes.x/10)*10,gz=Math.round(eyes.z/10)*10,j;
    ctx.beginPath();ctx.strokeStyle=color(1);
    for(j=-150;j<=150;j+=10){line([gx+j,0,gz-160],[gx+j,0,gz+160]);line([gx-160,0,gz+j],[gx+160,0,gz+j]);}
    ctx.stroke();
  }
  function label(name,x,y,z){
    var v=viewPoint([x,y,z]),p=project(v),w;if(!p||v[2]<5||v[2]>95||p[0]<20||p[0]>W-20||p[1]<40||p[1]>H-95)return;
    ctx.font='bold 12px monospace';w=ctx.measureText(name).width;
    ctx.fillStyle=color(0);ctx.fillRect(p[0]-w/2-5,p[1]-12,w+10,17);
    ctx.strokeStyle=color(2);ctx.strokeRect(p[0]-w/2-5,p[1]-12,w+10,17);
    ctx.fillStyle=color(4);ctx.textAlign='center';ctx.fillText(name,p[0],p[1]);
  }
  function area(){return cube||pos;}
  function flyView(){
    var f={x:cube.x,y:cube.y+.9,z:cube.z}, bx=sn*cz,by=-cy,bz=cs*cz,d=6.1,i;
    for(i=.65;i<=d;i+=.25)
      if(pg.blocked(physics,f.x+bx*i,f.y+by*i,f.z+bz*i,.12)){d=Math.max(.55,i-.30);break;}
    return {x:f.x+bx*d,y:f.y+by*d,z:f.z+bz*d};
  }
  function nearData(p){
    var i,j,key,t,b,roads=[],buildings=[],rad=percept(p);
    function keep(a){return Math.abs(a[0]-p.x)<rad&&Math.abs(a[1]-p.z)<rad;}
    function add(b){if(keep(b.polygon[0]))buildings.push(b);}
    for(i=0;i<data.buildings.length;i++)add(data.buildings[i]);
    for(i=0;i<data.ways.length;i++){b=data.ways[i];if(b.path.length>1){for(j=1;j<b.path.length;j++)if(keep(b.path[j-1])||keep(b.path[j]))roads.push({a:b.path[j-1],b:b.path[j],name:b.name});}}
    for(key in wanted){
      t=tiles[key];if(!t)continue;
      for(i=0;i<t.b.length;i++)add(t.b[i]);
      for(i=0;i<t.r.length;i++)if(keep(t.r[i].a)||keep(t.r[i].b))roads.push(t.r[i]);
    }
    buildings.sort(function(a,b){
      return hypot(a.polygon[0][0]-p.x,a.polygon[0][1]-p.z)-hypot(b.polygon[0][0]-p.x,b.polygon[0][1]-p.z);
    });
    return {b:buildings.slice(0,155),r:roads.slice(0,1600)};
  }
  function percept(p){return p.y>35?340:185;}
  function centerDist(a,b,p){
    var dx=b[0]-a[0],dz=b[1]-a[1],q=dx*dx+dz*dz,v=q?clamp(((p.x-a[0])*dx+(p.z-a[1])*dz)/q,0,1):0;
    return hypot(p.x-a[0]-dx*v,p.z-a[1]-dz*v);
  }
  function player(){
    var a=cube.x-.5,b=cube.x+.5,c=cube.z-.5,d=cube.z+.5,y=cube.y,q=[[a,c],[b,c],[b,d],[a,d]],j;
    ctx.strokeStyle=color(5);ctx.lineWidth=2;ctx.beginPath();outline(q,y);outline(q,y+1);
    for(j=0;j<q.length;j++)line([q[j][0],y,q[j][1]],[q[j][0],y+1,q[j][1]]);
    ctx.stroke();ctx.lineWidth=1;
  }
  function render(t){
    sn=Math.sin(yaw);cs=Math.cos(yaw);cy=Math.sin(pitch);cz=Math.cos(pitch);eyes=cube?flyView():pos;
    F=(H/2)/Math.tan(fov*Math.PI/360);
    ctx.fillStyle=color(0);ctx.fillRect(0,0,W,H);
    flatTexture();
    var p=area(),parts=nearData(p),best=null,bestD=Infinity,labels=[],used={},i,a,d,rad;
    ctx.strokeStyle=color(2);ctx.beginPath();
    for(i=0;i<parts.r.length;i++){
      a=parts.r[i];line([a.a[0],.035,a.a[1]],[a.b[0],.035,a.b[1]]);
      if(a.name){d=centerDist(a.a,a.b,p);if(d<bestD){best=a;bestD=d;}if(d<112)labels.push({d:d,r:a});}
    }
    ctx.stroke();ctx.strokeStyle=color(3);ctx.beginPath();
    for(i=0;i<parts.b.length;i++)shell(parts.b[i]);
    if(data.plaza.length&&hypot(p.x,p.z)<180){
      path(data.plaza,.06);rad=2*Math.PI/24;
      var fountain=[];for(i=0;i<24;i++)fountain.push([Math.cos(i*rad)*4.3,Math.sin(i*rad)*4.3]);
      outline(fountain,.16);outline(fountain,.6);
    }
    ctx.stroke();
    labels.sort(function(a,b){return a.d-b.d;});
    var n=0;
    for(i=0;i<labels.length&&n<3;i++){
      a=labels[i].r;if(used[a.name])continue;used[a.name]=1;n++;
      label(a.name,(a.a[0]+a.b[0])*.5,2.7,(a.a[1]+a.b[1])*.5);
    }
    if(cube)player();
    if(!hudTime||t-hudTime>90){
      drawMini(p,parts);text(id('street'),best&&bestD<180?best.name:(hypot(p.x,p.z)<140?'Park Central Square':'Springfield'));
      text(id('position'),Math.round(p.x)+' E / '+Math.round(-p.z)+' N / '+p.y.toFixed(1)+' m');
      drawStatus(t);hudTime=t;
    }
    root.springfieldView={renderer:'canvas2d',x:p.x,y:p.y,z:p.z,yaw:yaw,pitch:pitch,fov:fov,skin:skin,city:city&&{radius:city.radius,active:Object.keys(wanted).filter(function(key){return !!tiles[key];}).length},cube:cube&&{x:cube.x,y:cube.y,z:cube.z,state:cube.state,building:cube.grip?cube.grip.o.id:null}};
  }
  function drawMini(p,parts){
    var c=id('radar'),g=c.getContext('2d'),w=c.width,h=c.height,i,j,b,q,k=.43,x=w/2-p.x*k,z=h/2-p.z*k;
    if(!g)return;g.fillStyle=color(0);g.fillRect(0,0,w,h);g.strokeStyle=color(2);g.beginPath();
    for(i=0;i<parts.r.length;i++){b=parts.r[i];g.moveTo(x+b.a[0]*k,z+b.a[1]*k);g.lineTo(x+b.b[0]*k,z+b.b[1]*k);}
    g.stroke();g.fillStyle=color(3);
    for(i=0;i<parts.b.length;i++){
      b=parts.b[i].polygon;g.beginPath();
      for(j=0;j<b.length;j++){q=b[j];if(j)g.lineTo(x+q[0]*k,z+q[1]*k);else g.moveTo(x+q[0]*k,z+q[1]*k);}
      g.closePath();g.fill();
    }
    g.fillStyle=color(4);g.fillRect(w/2-2,h/2-2,4,4);
    g.strokeStyle=color(4);g.beginPath();g.moveTo(w/2,h/2);g.lineTo(w/2-sn*10,h/2-cs*10);g.stroke();
  }
  function drawStatus(t){
    var p=cube, tip='Tap or hold the arrows to explore.';
    if(!p)return;
    if(p.state==='wall')tip='Forward climbs up. Back climbs down.';
    else if(p.state==='glide')tip='Steer to a wall and press Grab.';
    else if(p.state==='air')tip='Press Glide, or hold L2/R2 if your pad is connected.';
    else if(pg.gripCandidate(p,physics))tip='Press Grab to climb this wall.';
    text(id('cube-state'),p.state==='wall'?'ON WALL':p.state==='glide'?'GLIDING':p.state==='air'?'AIRBORNE':p.y>.2?'ON ROOF':'ON FOOT');
    text(id('cube-tip'),t<expires&&notice?notice:tip);
    id('glide').setAttribute('aria-pressed',p.state==='glide'?'true':'false');
  }
  function resetHud(){hudTime=0;wake();}
  function resize(){
    var w=root.innerWidth||960,h=root.innerHeight||600,factor=Math.min(1,1024/w,768/h);
    W=Math.round(w*factor);H=Math.round(h*factor);
    canvas.width=W;canvas.height=H;resetHud();
  }
  function actions(name){
    if(!cube)return;notice=pg.actCube(cube,name,physics);expires=now()+900;resetHud();
  }
  function startAt(x,z){
    var r,i,a,newX,newZ;
    if(!pg.blocked(physics,x,0,z)){cube=pg.newCube(x,z);return;}
    for(r=2;r<28;r+=3)for(i=0;i<12;i++){
      a=i*Math.PI/6;newX=x+Math.cos(a)*r;newZ=z+Math.sin(a)*r;
      if(!pg.blocked(physics,newX,0,newZ)){cube=pg.newCube(newX,newZ);return;}
    }
    cube=pg.newCube(-5.37,-42.89);
  }
  function switchMode(on){
    if(!on&&cube){cube=null;if(saved){pos=saved.pos;yaw=saved.yaw;pitch=saved.pitch;fov=saved.fov;}}
    if(on&&!cube){saved={pos:pos,yaw:yaw,pitch:pitch,fov:fov};if(hypot(pos.x,pos.z)>155){startAt(pos.x,pos.z);pitch=-.22;}else{startAt(-5.37,-42.89);yaw=-.022;pitch=-.22;}}
    doc.body.setAttribute('data-mode',cube?'play':'view');
    id('play-mode').setAttribute('aria-pressed',cube?'true':'false');text(id('play-mode'),cube?'Free camera':'Play cube');
    hide(id('action-row'),!cube);hide(id('play-status'),!cube);resetHud();
  }
  function reset(){
    if(cube){startAt(-5.37,-42.89);yaw=-.022;pitch=-.22;}
    else{pos={x:-13,y:2.1,z:20};yaw=-.51;pitch=.025;over=false;id('overlook').setAttribute('aria-pressed','false');}
    fov=65;k={};resetHud();
  }
  function fly(f,s,h,dt,fast){
    var scale=(fast&&city?68:7)*dt/Math.max(1,hypot(f,s)),d,lim=city?city.radius-1:154;
    pos.x+=(-Math.sin(yaw)*f+Math.cos(yaw)*s)*scale;pos.z+=(-Math.cos(yaw)*f-Math.sin(yaw)*s)*scale;
    d=hypot(pos.x,pos.z);if(d>lim){pos.x*=lim/d;pos.z*=lim/d;}
    pos.y=clamp(pos.y+h*scale,1.7,110);
  }
  function quick(dir){
    var f=dir==='w'?1:dir==='s'?-1:0,s=dir==='d'?1:dir==='a'?-1:0;
    if(cube){var opts={forward:f,side:s,yaw:yaw,radiusLimit:city?city.radius-1:154};pg.moveCube(cube,physics,opts,.05);pg.moveCube(cube,physics,opts,.05);}
    else fly(f,s,0,.13,false);resetHud();
  }
  function press(v){return k[v]?1:0;}
  function frame(t){
    raf=0;
    if(!data)return;
    var dt=last?clamp((t-last)/1000,0,.05):0, pad=root.SGPad&&root.SGPad.read();
    last=t;activePad=!!pad;
    var f=press('w')-press('s'), side=press('d')-press('a'), v=press('e')-press('q');
    var turn=press('l')-press('r'), tilt=press('u')-press('b');
    if(pad){
      f=clamp(f+pad.y,-1,1);side=clamp(side+pad.x,-1,1);turn=clamp(turn-pad.lookX,-1,1);tilt=clamp(tilt-pad.lookY,-1,1);
      if(cube){if(pad.jump)actions('jump');if(pad.grab)actions('grab');
        if(pad.glide&&cube.state==='air')actions('glide');
        if(trigger&&!pad.glide&&cube.state==='glide')actions('glide');trigger=pad.glide;
      }
    }else if(trigger){if(cube&&cube.state==='glide')actions('glide');trigger=false;}
    var moving=f||side||v||turn||tilt||cube&&(cube.state==='air'||cube.state==='glide');
    if(moving){
      yaw+=turn*1.55*dt;pitch=clamp(pitch+tilt*1.25*dt,cube?-1.22:-1.45,cube ? .18 : 1.45);
      if(cube)pg.moveCube(cube,physics,{forward:f,side:side,yaw:yaw,fast:!!k.fast,radiusLimit:city?city.radius-1:154},dt);
      else fly(f,side,v,dt,!!k.fast);
      dirty=true;
    }
    if(dirty){dirty=false;var p=area();track(p.x,p.z);render(t);}
    if((moving||activePad)&&!raf)raf=request.call(root,frame);else if(!raf)last=0;
  }
  function merge(){
    var key;
    physics=core.slice();
    for(key in wanted)if(tiles[key])physics=physics.concat(tiles[key].p);
    if(cube&&pg.blocked(physics,cube.x,cube.y,cube.z))startAt(cube.x,cube.z);
    resetHud();
  }
  function getTile(key){
    if(tiles[key]||pending[key])return;
    pending[key]=1;readJSON('city-v4/'+key+'.json',function(raw){
      delete pending[key];if(!raw||!wanted[key])return;
      var b=raw.b.map(function(v){return {id:v[0],height:v[1],polygon:v[2]};});
      var roads=raw.r.map(function(v){return {a:[v[2],v[3]],b:[v[4],v[5]],name:v[1]};});
      tiles[key]={b:b,r:roads,p:pg.buildTraversalMap(b)};merge();
    });
  }
  function track(x,z){
    if(!city)return;
    var i=Math.floor(x/size),j=Math.floor(z/size),key=i+'_'+j,di,dj;
    if(key===current)return;current=key;wanted={};
    for(di=-1;di<=1;di++)for(dj=-1;dj<=1;dj++){key=(i+di)+'_'+(j+dj);if(index[key])wanted[key]=1;}
    for(key in tiles)if(!wanted[key])delete tiles[key];
    merge();for(key in wanted)getTile(key);
  }
  function overview(){
    var a=id('city-map'), g=a.getContext('2d'), m=a.width/2,kmap=m*.94/city.radius,n,l,p=area();
    g.fillStyle=color(0);g.fillRect(0,0,2*m,2*m);g.save();g.beginPath();g.arc(m,m,m*.94,0,2*Math.PI);g.clip();
    if(mapLines){g.beginPath();for(n=0;n<mapLines.length;n++){l=mapLines[n];g.moveTo(m+l[0]*kmap,m+l[1]*kmap);g.lineTo(m+l[2]*kmap,m+l[3]*kmap);}g.strokeStyle=color(2);g.stroke();}
    g.restore();g.beginPath();g.arc(m,m,m*.94,0,2*Math.PI);g.strokeStyle=color(3);g.stroke();g.fillStyle=color(4);g.fillRect(m+p.x*kmap-2,m+p.z*kmap-2,5,5);
  }
  function jumpCity(x,z){
    if(!city)return;id('city-dialog').removeAttribute('open');k={};current='';track(x,z);
    if(cube){if(hypot(x,z)<2)reset();else{startAt(x,z);yaw=0;pitch=-.22;}}
    else if(hypot(x,z)<2)reset();
    else{pos={x:x,y:22,z:z};yaw=0;pitch=-.3;}
    resetHud();
  }
  function bind(){
    var list=doc.querySelectorAll('[data-hold]'),i,b, dock=doc.createElement('div'),buttons=[['Look left',.30],['Look right',-.30]];
    dock.className='compat-look';
    for(i=0;i<buttons.length;i++)(function(pair){
      var button=doc.createElement('button');button.type='button';text(button,pair[0]);button.onclick=function(){yaw+=pair[1];resetHud();};dock.appendChild(button);
    })(buttons[i]);
    id('action-row').parentNode.insertBefore(dock,id('action-row'));
    for(i=0;i<list.length;i++)(function(b){
      var key=paths[b.getAttribute('data-hold')], stamp=-1000;
      function start(e){if(e.type==='mousedown'&&now()-stamp<450)return;stamp=now();if(e.cancelable)e.preventDefault();k[key]=true;quick(key);}
      function stop(){delete k[key];wake();}
      b.addEventListener('mousedown',start);b.addEventListener('touchstart',start);
      b.addEventListener('mouseleave',stop);b.addEventListener('touchend',stop);b.addEventListener('touchcancel',stop);
      b.onclick=function(){if(now()-stamp>450)quick(key);};
    })(list[i]);
    root.addEventListener('mouseup',function(){delete k.w;delete k.a;delete k.s;delete k.d;mouse=null;wake();});
    root.addEventListener('blur',function(){k={};mouse=null;});
    canvas.addEventListener('mousedown',function(e){mouse=[e.clientX,e.clientY];});
    root.addEventListener('mousemove',function(e){if(mouse){yaw-=(e.clientX-mouse[0])*.004;pitch=clamp(pitch-(e.clientY-mouse[1])*.004,-1.22,.28);mouse=[e.clientX,e.clientY];resetHud();}});
    canvas.addEventListener('touchstart',function(e){if(e.touches.length===1){e.preventDefault();mouse=[e.touches[0].clientX,e.touches[0].clientY];}});
    canvas.addEventListener('touchmove',function(e){if(mouse&&e.touches.length===1){e.preventDefault();var p=e.touches[0];yaw-=(p.clientX-mouse[0])*.004;pitch=clamp(pitch-(p.clientY-mouse[1])*.004,-1.22,.28);mouse=[p.clientX,p.clientY];resetHud();}});
    canvas.addEventListener('touchend',function(){mouse=null;});canvas.addEventListener('touchcancel',function(){mouse=null;});
    root.addEventListener('keydown',function(e){
      var n=e.which||e.keyCode,key=codes[n],isButton=e.target&&e.target.tagName==='BUTTON';
      if(id('city-dialog').hasAttribute('open')){if(n===27)id('city-dialog').removeAttribute('open');return;}
      if(key){e.preventDefault();k[key]=1;wake();}
      else if(n===82){e.preventDefault();reset();}
      else if(cube&&(n===67||n===71||n===32&&!isButton)&&!e.repeat){e.preventDefault();actions(n===67?'grab':n===71?'glide':'jump');}
    });
    root.addEventListener('keyup',function(e){delete k[codes[e.which||e.keyCode]];});
    for(b in C)(function(name){
      doc.querySelector('[data-skin="'+name+'"]').onclick=function(){skin=name;var a;for(a in C)doc.querySelector('[data-skin="'+a+'"]').setAttribute('aria-pressed',a===skin?'true':'false');resetHud();};
    })(b);
    id('play-mode').onclick=function(){switchMode(!cube);};id('reset').onclick=reset;
    id('overlook').onclick=function(){if(over){reset();return;}over=true;pos.y=85;pitch=-.66;id('overlook').setAttribute('aria-pressed','true');resetHud();};
    id('zoom-in').onclick=function(){fov=clamp(fov-5,55,75);resetHud();};id('zoom-out').onclick=function(){fov=clamp(fov+5,55,75);resetHud();};
    id('grab').onclick=function(){actions('grab');};id('jump').onclick=function(){actions('jump');};id('glide').onclick=function(){actions('glide');};
    id('city-open').onclick=function(){
      if(!city)return;id('city-dialog').setAttribute('open','');k={};overview();
      if(!mapLines)readJSON('city-v4/overview.json',function(d){mapLines=d;if(d)overview();});
    };
    id('city-close').onclick=function(){id('city-dialog').removeAttribute('open');};
    list=doc.querySelectorAll('[data-city]');
    for(i=0;i<list.length;i++)(function(el){el.onclick=function(){var a=el.getAttribute('data-city').split(',');jumpCity(+a[0],+a[1]);};})(list[i]);
    id('city-map').onclick=function(e){var r=this.getBoundingClientRect(),x=((e.clientX-r.left)/r.width-.5)*city.radius/.47,z=((e.clientY-r.top)/r.height-.5)*city.radius/.47;if(hypot(x,z)<city.radius)jumpCity(x,z);};
    var prior=null;
    function padStatus(){
      var ok=root.SGPad&&root.SGPad.probe();
      if(prior!==ok){prior=ok;text(id('compat-indicator'),ok?'CANVAS 2D · GAMEPAD CONNECTED':'CANVAS 2D · ON-SCREEN CONTROLS');}
      if(ok&&!activePad)wake();
    }
    padStatus();if(root.SGPad&&root.SGPad.available())root.setInterval(padStatus,300);
    root.addEventListener('resize',resize);
  }
  function init(d){
    if(!d){text(status,'Map data could not load. Try refreshing this page.');return;}
    data=d;core=pg.buildTraversalMap(d.buildings);physics=core.slice();
    bind();resize();hide(status,true);
    if(doc.body.getAttribute('data-start')==='play'||/[?&]play=1(?:&|$)/.test(root.location.search))switchMode(true);
    if(root.location.protocol!=='file:')readJSON('city-v4/index.json',function(info){
      if(!info)return;city=info;size=info.tileSize;for(var i=0;i<info.tiles.length;i++)index[info.tiles[i]]=1;
      hide(id('city-open'),false);track(area().x,area().z);resetHud();
    });
  }
  root.sgUseCanvas=function(reason){
    if(enabled||root.sgRenderMode==='webgl')return;
    enabled=true;noWebGLReason=reason||'legacy';root.sgRenderMode='canvas2d';
    doc.body.setAttribute('data-renderer','canvas2d');
    canvas=doc.createElement('canvas');ctx=canvas.getContext&&canvas.getContext('2d');
    if(!ctx||!pg){text(status,'This browser could not start the Canvas 2D map.');return;}
    canvas.setAttribute('aria-label','3D Canvas map');vp.innerHTML='';vp.appendChild(canvas);
    text(status,'Loading Canvas 2D map…');hide(status,false);hide(id('compat-indicator'),false);
    if(root.sgEmbeddedDistrict)init(root.sgEmbeddedDistrict);else readJSON('park-central.json',init);
  };
})(window,document);
