/* Shared ES5-compatible browser Gamepad adapter. Must not assume console ownership. */
(function(root){
  'use strict';
  var n=root.navigator, previous=-1, jumpHeld=false, grabHeld=false;
  var get=n&&(n.getGamepads||n.webkitGetGamepads);
  function find(){
    var pads,i,p;
    if(!get)return null;
    try{pads=get.call(n);}catch(e){return null;}
    for(i=0;pads&&i<pads.length;i++){
      p=pads[i];
      if(p&&p.connected!==false&&p.mapping==='standard'&&p.axes&&p.axes.length>=4&&p.buttons&&p.buttons.length>=8)return p;
    }
    return null;
  }
  function axis(x){
    x=Math.max(-1,Math.min(1,Number(x)||0));
    return Math.abs(x)<=.15?0:(x<0?-1:1)*(Math.abs(x)-.15)/.85;
  }
  function down(button){return typeof button==='number'?button>.43:!!(button&&(button.pressed||button.value>.43));}
  root.SGPad={
    probe:function(){return !!find();},
    available:function(){return !!get;},
    read:function(){
      var p=find(), j,g,out;
      if(!p){previous=-1;jumpHeld=false;grabHeld=false;return null;}
      if(previous!==p.index){jumpHeld=false;grabHeld=false;previous=p.index;}
      j=down(p.buttons[0]);g=down(p.buttons[2]);
      out={x:axis(p.axes[0]),y:-axis(p.axes[1]),lookX:axis(p.axes[2]),lookY:axis(p.axes[3]),
        jump:j&&!jumpHeld,grab:g&&!grabHeld,glide:down(p.buttons[6])||down(p.buttons[7])};
      jumpHeld=j;grabHeld=g;return out;
    }
  };
})(window);
