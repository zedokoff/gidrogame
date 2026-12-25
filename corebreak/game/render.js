"use strict";
const cv=document.getElementById('screen'),ctx=cv.getContext('2d',{alpha:false});
let W=512,H=288,F=291,H2=144,buffer,mem,depth;
const imageCache={},sprites=[],tiles=[],weapons=[],floors=[];
let skyPixels,ceiling,skyW=1920,outdoors=true,weatherSeed=1;
function random(){weatherSeed=(weatherSeed*16807)%2147483647;return weatherSeed/2147483647}
function frame(w,h){
 let c=document.createElement('canvas');c.width=w;c.height=h;
 let g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingEnabled=false;return g;
}
function pixels(g){return new Uint32Array(g.getImageData(0,0,g.canvas.width,g.canvas.height).data.buffer)}
function resize(){
 let ratio=innerWidth/innerHeight;
 H=288;H2=H/2;W=Math.round(H*clamp(ratio,.53,2.7)/2)*2;F=Math.min(H*1.1,W*.61);if(ratio<1.17)F=W*.7;
 cv.width=W;cv.height=H;ctx.imageSmoothingEnabled=false;
 buffer=ctx.createImageData(W,H);mem=new Uint32Array(buffer.data.buffer);depth=new Float32Array(W);
}
function getPic(name){return new Promise((ok,fail)=>{
 let pic=new Image();pic.onload=()=>{imageCache[name]=pic;ok()};pic.onerror=fail;pic.src=name+'.png';
})}
function knockout(pic){
 const g=frame(1254,1254);
 g.drawImage(pic,0,0,1254,1254);
 const im=g.getImageData(0,0,1254,1254),buf=im.data;
 for(let i=0;i<buf.length;i+=4){
  const r=buf[i],g=buf[i+1],b=buf[i+2];
  if(g>r*1.21&&g>b*1.22&&g>57)buf[i+3]=0;
  else if(g>r&&g>b)buf[i+1]=Math.min(g,Math.max(r,b)+15)
 }
 g.putImageData(im,0,0);return {buf,g};
}
async function prepare(){
 resize();
 await Promise.all(['units','walls','arsenal','panoramas'].map(getPic));
 const {buf,g:src}=knockout(imageCache.units);
 const xs=[0,318,625,919,1254],ys=[0,312,627,916,1254];
 for(let j=0;j<16;j++){
  const col=j%4,row=j>>2;
  let l=1254,r=0,t=1254,b=0;
  for(let y=ys[row];y<ys[row+1];y++)for(let x=xs[col];x<xs[col+1];x++)if(buf[(y*1254+x)*4+3]){
   l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  }
  let g=frame(r-l+1,b-t+1);g.drawImage(src.canvas,-l,-t);
  let white=frame(g.canvas.width,g.canvas.height);white.drawImage(g.canvas,0,0);white.globalCompositeOperation='source-in';white.fillStyle='#fffded';white.fillRect(0,0,400,400);
  sprites.push({art:g.canvas,white:white.canvas,aspect:g.canvas.width/g.canvas.height});
  g=frame(128,128);g.drawImage(imageCache.walls,col*313.5+3,row*313.5+3,307.5,307.5,0,0,128,128);
  tiles.push(pixels(g));
 }
 const arm=knockout(imageCache.arsenal).g;
 for(let [x,y,w,h,axis] of [[99,58,392,333,349],[658,77,442,314,918],[92,437,431,365,350],[649,456,507,346,916],[91,841,468,379,341],[654,839,452,381,914]]){
   let g=frame(w,h);g.drawImage(arm.canvas,-x,-y);
   weapons.push({art:g.canvas,axis:(axis-x)/w,ratio:w/h})
 }
 let node=frame(64,84);
 const block=(c,x,y,w,h)=>{node.fillStyle=c;node.fillRect(x,y,w,h)};
 for(let [x,y,w,h] of [[6,70,52,14],[11,61,42,12],[18,10,28,58],[11,5,42,12],[16,0,32,8]]){
  block('#170e38',x,y,w,h);block('#715990',x+3,y+3,w-6,h-6);block('#fff1df',x+4,y+2,w-9,3)
 }
 block('#1462a0',21,15,22,47);block('#18faee',23,16,18,44);block('#e7ffcf',25,20,5,37);
 block('#ffd715',12,73,40,5);block('#fe9100',17,6,30,6);
 sprites.push({art:node.canvas,aspect:64/84});
}
const palettes=[
 ['#ebae72','#ffe59a','#cc7354','#ffc57a'],['#44477e','#67689d','#252954','#4d5589'],
 ['#eccfa7','#fff8d5','#b58084','#ffe7bd'],['#4a365c','#745371','#241c41','#523f63'],
 ['#207f92','#7ce0d4','#152d54','#479bb1'],['#bbcfee','#f8fffb','#788bd3','#ebf6ff'],
 ['#606189','#9696ae','#282b56','#d18f65'],['#303063','#5c599d','#191436','#463d79'],
 ['#725879','#ae8095','#332345','#856686'],['#afb3d6','#f4f4ed','#7d719d','#dddff2']
];
function tile(colors,type){
 const g=frame(64,64);
 const rect=(color,x,y,w,h)=>{g.fillStyle=color;g.fillRect(x|0,y|0,w|0,h|0)};
 const [base,bright,dark,mid]=colors;
 rect(mid,0,0,64,64);rect(base,0,0,64,10);rect(base,0,0,6,64);
 for(let i=0;i<52;i++)rect(random()>.56?base:mid,random()*64,random()*64,2+random()*11,1+random()*6);
 if(type!=='liquid'){
  rect(dark,0,0,64,1);rect(dark,0,0,1,64);rect(bright,2,1,62,1);rect(bright,1,1,1,63);
  if(type==='metal'||type==='roof'){
   for(let x of [5,58])for(let y of [5,58]){rect(dark,x,y,2,2);rect(bright,x,y+2,2,1)}
  }
  if(type==='roof'){rect(dark,12,22,40,18);rect('#618ccc',14,24,36,14);rect('#b4fdff',16,26,32,10);rect('#f4ffff',16,28,32,6)}
  if(type==='rail')for(let y of [12,25,38,51]){rect(dark,0,y,64,3);rect(bright,0,y+3,64,1)}
 }
 for(let i=0;i<42;i++)rect(random()>.44?base:bright,random()*64,random()*64,1+random()*4,1+random()*2);
 return pixels(g);
}
function setupScene(s){
 weatherSeed=48+s.id;const sky=s.sky;
 outdoors=!['indoor','crypt','garage','forge'].includes(sky);
 floors[0]=tile(palettes[s.id],sky==='rail'?'rail':outdoors?'paving':'metal');
 floors[1]=tile(sky==='forge'?['#ff8111','#fffaa0','#cd1520','#ff4704']:sky==='crypt'?['#81ca11','#faff3b','#337727','#b4ea27']:['#0abcc9','#affff9','#08778c','#0a929d'],'liquid');
 ceiling=tile(sky==='forge'?['#372141','#c84f40','#1b102c','#452449']:['#222247','#4c4772','#100f32','#312f59'],sky==='indoor'||sky==='garage'?'roof':'metal');
 // One seamless mirrored panorama for each outdoor biome.
 const row=sky==='rail'?1:sky==='snow'?2:sky==='rain'?3:0;
 const g=frame(skyW,240);
 const sy=[0,315,629,943][row];
 g.drawImage(imageCache.panoramas,1,sy,1252,310,0,0,skyW/2,240);
 g.translate(skyW,0);g.scale(-1,1);
 g.drawImage(imageCache.panoramas,1,sy,1252,310,0,0,skyW/2,240);
 skyPixels=pixels(g);
 for(const u of s.units)if(u.kind===16)u.size=1.18
}
function shade(c,k){
 return (255<<24)|(((c&255)*k)>>8)|((((c>>>8)&255)*k>>8)<<8)|((((c>>>16)&255)*k>>8)<<16)
}
function paintWorld(s,h){
 const co=Math.cos(s.a),si=Math.sin(s.a),cx=W/2,px=-si/F,py=co/F,inside=!outdoors;
 const eye=s.boss?1.31:.65,high=1.62;
 if(outdoors){
  const shift=s.sky==='snow'?110:s.sky==='rain'?580:s.sky==='rail'?72+s.time*14:650;
  let offset=((s.a/TAU+2.25)*skyW-W/2+shift)|0;
  for(let y=0;y<h;y++){
   let p=y*W,sy=Math.max(0,163+y-h)*skyW,m=offset%skyW;
   for(let x=0;x<W;x++){mem[p++]=skyPixels[sy+m];if(++m===skyW)m=0}
  }
 }
 for(let y=inside?0:h;y<H;y++){
  let up=y<h,dist=F*(up?high-eye:eye)/Math.abs(y-h+.5),xs=dist*px,ys=dist*py;
  let fx=s.x+dist*co-xs*cx,fy=s.y+dist*si-ys*cx;
  const light=clamp(270-dist*8,inside?95:140,256)|0;
  let base=y*W,idx=s.sky==='rail'||s.sky==='boss',shift=(s.time*12)|0;
  for(let x=0;x<W;x++,fx+=xs,fy+=ys){
   let ax=(fx*64)|0,ay=(fy*64)|0,i=(ax&63)+((ay&63)<<6);
   let k=light,c;
   if(up)c=ceiling[i];
   else{
    const ch=s.map[fy|0]?.[fx|0];
    if(idx&&(ch==='O'||ch===undefined||fx<0||fy<0)){
     let off=(((s.a/TAU+2.25)*skyW+x-cx+(s.sky==='rail'?72+s.time*14:650))|0)%skyW;
     c=skyPixels[Math.min(239,163+y-h)*skyW+off];k=256;
    }else if(ch==='~'||ch==='-'){c=floors[1][((ax+shift)&63)+(((ay+shift)&63)<<6)];k=Math.min(256,light+26)}
    else{
     c=floors[0][i];
     if(s.sky==='garage'&&((fx|0)+(fy|0))%2)k=k*.6|0;
     if(s.sky==='rail'&&(fx<2.17||fx>6.83))c=0xff12cdff;
     if(s.sky==='forge'&&(fx<5||fx>12)&&((ay&63)<7))c=0xff1f96ff;
     if(s.sky==='rain'&&((ax+Math.floor(Math.sin(ay)*6))&31)<3&&((ay>>1)&3)!==0)c=(fx|0)%2?0xffbe368c:0xffbb7561;
     if(s.sky==='sun'&&(fx>7.4+Math.sin(fy)*.38||fx<3.6+Math.cos(fy*.72)*1.3)){k=k*.78|0;c=(c&0xff00ffff)|((Math.min(255,((c>>16)&255)+80))<<16)}
    }
   }
   mem[base++]=k===256?c:shade(c,k)
  }
 }
 for(let x=0;x<W;x++){
  const rx=co+px*(x-cx),ry=si+py*(x-cx);
  let gx=s.x|0,gy=s.y|0,incX=rx<0?-1:1,incY=ry<0?-1:1;
  let dx=Math.abs(1/rx),dy=Math.abs(1/ry);
  let tx=(rx<0?s.x-gx:gx+1-s.x)*dx,ty=(ry<0?s.y-gy:gy+1-s.y)*dy;
  let side,id,dist;
  for(let n=0;n<64;n++){
   if(tx<ty){side=0;dist=tx;tx+=dx;gx+=incX}
   else{side=1;dist=ty;ty+=dy;gy+=incY}
   id=s.tiles[gy]?.[gx]??16;if(id>=0)break;
  }
  depth[x]=dist;
  if(id===16)continue;
  const unit=F/dist,wallH=id===0?(gy%3===0?2.52:1.88):s.boss?2.9:high;
  let top=h-unit*(wallH-eye),bot=h+unit*eye;
  let u=side?s.x+dist*rx:s.y+dist*ry;
  let col=(u*128)&127;
  if(side?ry>0:rx<0)col=127-col;
  const tint=clamp((side?267:221)-dist*6.2+(s.recoil>0?Math.max(0,5-dist)*s.recoil*16:0),121,256)|0;
  let texture=tiles[id],step=128/(bot-top);
  let end=Math.min(H,Math.ceil(bot)),start=Math.max(0,Math.floor(top));
  for(let y=start;y<end;y++){
   let v=Math.min(127,Math.max(0,((y-top)*step)|0));
   if(id===5&&v>26&&v<118&&col>32&&col<94)v=26+((v+92-(s.time*60|0)%92-26)%92);
   let color=texture[(v<<7)+col];
   if(id===6&&v>34&&v<94&&((color&255)>230))color=(color&0xffff00ff)|((112+((v+Math.floor(s.time*54))%56))<<8);
   if(id===0&&v<3)color=0xff7dd6ff;
   mem[y*W+x]=tint===256?color:shade(color,tint);
  }
 }
 ctx.putImageData(buffer,0,0)
}
function rect(color,x,y,w,h){ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))}
function poly(color,pts){
 ctx.fillStyle=color;ctx.beginPath();
 for(let i=0;i<pts.length;i+=2)ctx.lineTo(Math.round(pts[i]),Math.round(pts[i+1]));
 ctx.closePath();ctx.fill()
}
function burst(x,y,r,base,col){
 for(let f of [1,.62]){
  const points=[];
  for(let i=0;i<22;i++){
   let a=i*TAU/22,size=r*f*(i%2?.46:.7+Math.random()*.55);
   points.push(x+Math.cos(a)*size,y+Math.sin(a)*size)
  }
  poly(f===1?base:col,points);
 }
}
function drawUnits(s,h){
 const queue=[];
 for(let u of [...s.units,...s.orbs,...s.bits]){
  if(u.dead)continue;
  const [z,w]=s.aim(u);if(z<.13||Math.abs(w)*F>z*W/2+u.size*F)continue;
  queue.push({u,z,x:W/2+w*F/z});
 }
 queue.sort((a,b)=>b.z-a.z);
 for(let {u,z,x} of queue){
  const k=u.kind,scale=F/z,d=Math.ceil(scale*u.size),floor=h+(s.boss?1.31:.65)*scale;
  if(k===undefined){
   if(x<0||x>=W||depth[x|0]<z)continue;
   if(u.dmg){
     let r=d*.55,y=h-2;
     rect(u.color+'66',x-r*1.35,y-r*.88,r*2.7,r*1.76);
     rect(u.color,x-r,y-r*.65,d,r*1.3);rect(u.color,x-r*.68,y-r,r*1.36,d);
     rect('#ffffcd',x-r*.53,y-r*.48,r,r);rect('#fff',x-r*.35,y-r*.68,r*.66,r*1.4)
   }else rect(u.color,x,floor-scale*u.z,d,d);
   continue
  }
  const spr=sprites[k],walk=Math.sin(u.walk),air=k===1||k===3,pick=k>=8&&k<=11;
  let w=Math.round(spr.aspect*d),l=Math.round(x-w/2),top=Math.round(floor-d);
  if(l>W||l+w<0||(k>=8&&k!==14&&z<.38))continue;
  if(air)top-=Math.round(scale*(.58+.105*Math.sin(s.time*4+u.phase)));
  else if(pick)top-=Math.round(scale*(.11+.072*Math.sin(s.time*3.3+u.phase)));
  else if(k<8||k===14)top-=Math.round(d*.042*Math.abs(k===14?Math.sin(s.time*3):walk));
  let start=Math.max(0,l),end=Math.min(W,l+w);
  while(start<end&&depth[start]<z)start++;
  while(end>start&&depth[end-1]<z)end--;
  if(end<=start)continue;
  ctx.save();if(k>=8&&k!==14&&z<.89)ctx.globalAlpha=(z-.38)/.51;ctx.beginPath();ctx.rect(start,0,end-start,H);ctx.clip();
  ctx.fillStyle='#1b0b3e90';ctx.beginPath();ctx.ellipse(x,floor,w*.39,w*.061,0,0,TAU);ctx.fill();
  if(pick){
   let xp=x+Math.sin(s.time*2)*w*.67,yp=top+d*.22;
   rect('#fff18b',xp-1,yp-d*.09,2,d*.18);rect('#ffffc3',xp-d*.075,yp-1,d*.15,2)
  }
  if(k===0||k===5||k===6){
   let shift=Math.round(w*.024*walk);
   ctx.translate(shift,0)
  }
  ctx.drawImage(spr.art,l,top,w,d);
  if(u.flash>0||u.wind>0){
   ctx.globalAlpha=u.flash>0?u.flash*7:.24+Math.sin(s.time*32)*.12;
   ctx.drawImage(spr.white,l,top,w,d);ctx.globalAlpha=1
  }
  if(k<7&&u.hp<u.max&&z<7&&top>12){
   rect('#1a143a',x-11,top-5,22,4);rect('#ff3064',x-10,top-4,20*u.hp/u.max,2)
  }
  if(u.wind>0&&u.range<2)label('!',x,Math.max(32,top-11),18,'#ffb31e');
  if(k===16)label('УЗЕЛ',x,top-8,8,'#93ffff');
  if(u.wind>0&&u.range>2)burst(x+w*(k===7?.31:0),top+d*.53,d*(k===7?.089:.15),'#ff3e86','#fff3b7');
  ctx.restore()
 }
}
function label(t,x,y,size,color='#fff',align='center',max=999){
 ctx.save();ctx.font='900 '+size+'px Arial, sans-serif';ctx.textBaseline='middle';ctx.textAlign=align;
 ctx.lineWidth=2;ctx.strokeStyle='#120b2c';ctx.strokeText(t,x,y,max);ctx.fillStyle=color;ctx.fillText(t,x,y,max);ctx.restore()
}

const digits=['111101101101111','010110010010111','111001111100111','111001111001111','101101111001001','111100111001111','111100111101111','111001001001001','111101111101111','111101111001111'];
function number(n,x,y){
 if(!isFinite(n)){label('∞',x+8,y+7,22);return}
 for(let ch of String(n)){
  [...digits[ch]].forEach((v,i)=>{if(v==='1')rect('#fffcef',x+(i%3)*3,y+Math.floor(i/3)*3,3,3)});
  x+=12
 }
}
function mapView(s){
 let f=Math.max(3,Math.floor(Math.min(98/s.width,91/s.height))),w=f*s.width,h=f*s.height,l=W-w-9,b=34;
 rect('#130c34dd',l-4,b-4,w+8,h+8);
 for(let y=0;y<s.height;y++)for(let x=0;x<s.width;x++){
   let t=s.tiles[y][x];
   if(t!==16)rect(t===3?'#1eebce':t===15?'#ffcd16':t>=0?'#645999':'#302750',l+x*f,b+y*f,f,f)
 }
 for(let u of s.units)if(!u.dead&&(u.kind<8||u.kind===10||u.kind===14||u.kind===16))rect(u.kind===10?'#ffcc2c':u.kind>=14?'#3aefff':'#ff3967',l+u.x*f-1.6,b+u.y*f-1.6,3.5,3.5);
 ctx.save();ctx.translate(l+s.x*f,b+s.y*f);ctx.rotate(s.a);poly('#fff',[6,0,-3,-3,-2,0,-3,3]);ctx.restore()
}
function hud(s,map){
 const x=W/2,compact=W<390;
 if(s.drive>0){
   const g=ctx.createRadialGradient(x,144,82,x,144,Math.max(x,144));g.addColorStop(0,'#2bfaff00');g.addColorStop(1,'#00e7f650');rect(g,0,0,W,H)
 }
 if(s.hurt>0&&s.attackAngle!==null){
   ctx.save();ctx.translate(x,H2);ctx.rotate(diff(s.attackAngle-s.a));
   poly('#fb3d46',[-12,-35,0,-43,12,-35,0,-38]);ctx.restore()
 }
 if(s.hurt>0){
  const g=ctx.createRadialGradient(x,144,65,x,144,Math.max(x,144));
  g.addColorStop(0,'#ff314500');g.addColorStop(1,'#ff1627');ctx.globalAlpha=s.hurt*1.4;rect(g,0,0,W,H);ctx.globalAlpha=1
 }
 if(s.pickFlash>0)rect('rgba(10,255,255,'+s.pickFlash*.44+')',0,0,W,H);
 const color=s.killFlash>0?'#ff3058':s.hit>0?'#ffdf31':'#ffffff';
 for(let a of [0,Math.PI*.5,Math.PI,Math.PI*1.5]){
  let xx=x+Math.round(Math.cos(a)*5),yy=H2+Math.round(Math.sin(a)*5);rect('#201431',xx-2,yy-2,4,4);rect(color,xx-1,yy-1,2,2);
  if(s.hit>0)rect(color,xx+Math.round(Math.sin(a)*6)-1,yy-Math.round(Math.cos(a)*6)-1,3,3);
 }
 const ink='#140c2c',line='#6862ad';
 for(let side of [0,1]){
  ctx.save();if(side){ctx.translate(W,0);ctx.scale(-1,1)}
  poly(ink,[3,260,9,254,64,254,73,264,73,275,64,284,9,284,3,278]);
  poly(line,[5,261,10,256,63,256,71,265,71,274,63,282,10,282,5,277]);
  poly('#201237',[6,262,11,257,62,257,70,266,70,273,62,281,11,281,6,276]);ctx.restore()
 }
 const heart=['0110110','1111111','1111111','0111110','0011100','0001000'];
 heart.forEach((v,i)=>[...v].forEach((q,j)=>{if(+q)rect('#ff2849',11+j*2,260+i*2,2,2)}));
 number(s.hp,29,259);
 for(let i=0;i<4;i++){let p=12+i*13;poly(i<Math.ceil(s.armor/15)?'#22f5f1':'#514266',[p,276,p+11,276,p+10,280,p-1,280])}
 rect('#ffc712',W-59,264,7,10);rect('#ffe200',W-57,260,3,4);rect('#ff9f15',W-59,275,7,2);
 number(s.drive>0?Infinity:s.ammo[s.weapon],W-39,262);
 if(W>285){
  rect('#180e32ed',6,6,Math.min(149,W*.49),28);
  label(String(s.id+1).padStart(2,'0')+'  '+s.title.toUpperCase(),11,14,9,'#ffdf4a','left',Math.min(137,W*.46));
  label(s.objective(),11,26,9,'#fff','left');
  if(s.key)ctx.drawImage(sprites[10].art,Math.min(126,W*.41),18,17,14);
  label((s.weapon+1)+'   '+guns[s.weapon].title,W-9,247,9,guns[s.weapon].color,'right');
  label(String(s.score).padStart(6,'0')+(s.chain>1?'    ×'+s.chain:''),9,42,10,s.chain>1?'#ffcd16':'#fff','left');
  if(s.chain>1)rect('#ffbb1d',8,49,60*s.chainClock/3.3,1);
 }
 if(W<=285){
  const w=Math.min(W*.54,133);
  rect('#180e32ed',3,4,w,26);
  label(s.title.toUpperCase(),6,11,8,'#ffde47','left',w-6);
  label(s.objective(),6,22,8,'#fff','left',w-6);
  label(guns[s.weapon].title,W-6,247,8,guns[s.weapon].color,'right',W*.4)
 }
 if(s.boss&&!s.boss.dead){
  let y=compact?43:13,bw=compact?120:Math.min(W-318,173);
  rect(ink,x-bw/2-3,y-3,bw+6,12);rect('#52354e',x-bw/2,y,bw,6);
  rect('#fe3557',x-bw/2,y,bw*s.boss.hp/s.boss.max,6);
  for(let t=1;t<12;t++)rect(ink,x-bw/2+bw*t/12,y,2,6)
 }else if(s.guide){
  let [z,w]=s.aim(s.guide),a=Math.atan2(w,z),xx=x+clamp(a,-1,1)*Math.min(64,W*.12),y=compact?46:17;
  let col=s.open?'#30fff0':s.goal.kind===10||s.goal.kind===16||s.mechanic?'#ffda12':'#ff4a71';
  ctx.save();ctx.translate(Math.round(xx),y);ctx.rotate(a);
  poly(ink,[0,-9,8,7,0,4,-8,7]);poly(col,[0,-5,5,4,0,2,-5,4]);ctx.restore();
 }
 if(s.tipTime>0&&(!compact||!s.boss)){
  let length=Math.min(W-8,s.tip.length*6+19);
  let y=compact?62:39;rect('#1b103cef',x-length/2,y,length,17);label(s.tip,x,y+9,10,'#fff2a1','center',length-8)
 }
 if(W>250){
  const p=x-29;rect('#100e29',p,278,58,6);rect('#403255',p+2,280,54,2);
  rect(s.dash>0?'#ffcc21':'#25f6fa',p+2,280,54*(1-s.dash/(s.perk==='dash'?1:1.75)),2)
 }
 if(W>144){
  rect('#100f2a',7,238,66,14);
  let charge=s.drive>0?s.drive/5.5:s.energy*.01;
  rect('#362343',9,248,62,2);rect(s.drive>0?'#29f7ff':'#ff3488',9,248,62*charge,2);
  label(s.drive>0?'ФОРСАЖ':s.energy>=100?(s.assist?'ФОРСАЖ!':'ФОРСАЖ [R]'):('ЗАРЯД '+Math.floor(s.energy)+'%'),40,243,7,s.energy>=100?'#ffeb37':'#fff')
 }
 if(map)mapView(s);
 // A marker on the ground can be outside the camera when it is underfoot.
 const threat=s.danger.filter(a=>dst(a,s)<a.r).sort((a,b)=>a.time-b.time)[0];
 if(threat){
   const y=H2+25,t=clamp(threat.time/.94,0,1),c=t<.36?'#fe1b42':'#e11251';
   rect('#190831',x-45,y-1,90,19);rect(c,x-43,y+1,86,13);
   label('УЙДИТЕ ИЗ ЗОНЫ',x,y+8,8,'#fff');
   rect('#ffdb30',x-42,y+15,84*t,2);
   for(let dir of [-1,1])for(let n=0;n<2;n++){
    let a=x+dir*(47+7*n+Math.sin(s.time*15)*2);
    poly('#ff3453',[a,y+1,a+dir*6,y+8,a,y+15,a+dir*4,y+15,a+dir*10,y+8,a+dir*4,y+1])
   }
 }
}
function paint(s,map){
 let h=Math.round(H2+(s.rumble?Math.sin(s.steps*2)*s.walk*1.15+s.shake*(Math.random()-.5):0));
 paintWorld(s,h);telegraphs(s,h);drawUnits(s,h);combatFx(s,h);
 if(s.sky==='rain'||s.sky==='snow'){
  for(let j=0;j<90;j++){
   let x=(j*439+Math.sin(s.time+j)*6)%W,y=(j*345.34+s.time*(s.sky==='rain'?241:29))%H;
   rect('#b1dafbab',x,y,1,s.sky==='rain'?6:1);
  }
 }
 if(s.turbo>0)for(let i=0;i<28;i++){
  let xp=Math.random()*W* .17;rect('#bbffffa8',Math.random()<.5?xp:W-xp,Math.random()*H,10+Math.random()*20,1)
 }
 let gun=weapons[s.weapon],gh=(s.weapon===2?104:96)*(W<300?.76:1);
 let center=W*.5+Math.round(Math.cos(s.steps)*s.walk*4),offset=4+s.walk*Math.sin(s.steps*2)*2+s.recoil*9+Math.sin(s.swap/.23*Math.PI)*46;
 let top=H-gh+offset,gw=gun.ratio*gh;
 if(s.recoil>.52)burst(center,top+(s.weapon===2?20:2),s.weapon===1?41:s.weapon===5?36:20,guns[s.weapon].color,'#fffec3');
 ctx.drawImage(gun.art,Math.round(center-gw*gun.axis),Math.round(top),Math.round(gw),Math.round(gh));
 if(s.shell>0&&s.shell<.4&&s.weapon===1){
  const t=(.4-s.shell)/.4;
  ctx.save();ctx.translate(center-34-111*t,H-68-65*Math.sin(t*3.14)+t*102);ctx.rotate(-.8+6*t);
  rect('#2f1134',-9,-5,18,10);rect('#fc3831',-5,-3,12,6);rect('#fcb32c',-8,-4,4,8);rect('#fff091',-5,-2,12,1);ctx.restore()
 }
 hud(s,map)
}

function project(s,p,h,level=.65){
 const [z,w]=s.aim(p);
 if(z<.1)return null;
 const x=W/2+w*F/z;
 return x<-15||x>W+15||depth[clamp(x|0,0,W-1)]+.11<z?null:[x,h+F*((s.boss?1.31:.65)-level)/z,F/z];
}
function telegraphs(s,h){
 for(let a of s.danger){
  for(let i=0;i<80;i++){
   const t=i*TAU/80;
   let p=project(s,{x:a.x+Math.cos(t)*a.r,y:a.y+Math.sin(t)*a.r},h,0);
   if(p)rect(i%4||a.time<.37?'#ff204e':'#ffbb36',p[0],p[1],Math.max(3,.13*p[2]),3);
  }
  let p=project(s,a,h,.15);if(p)label('!',p[0],p[1],16,'#ff3047')
 }
}
function combatFx(s,h){
 for(let b of s.beams){
  const to=project(s,b.end,h,s.boss?1.4:.7),from=b.start?project(s,b.start,h):[W/2,H-83];
  if(!to||!from)continue;
  ctx.globalAlpha=Math.min(1,b.life*9);
  ctx.strokeStyle=b.color;ctx.lineWidth=b.wide+2;ctx.beginPath();ctx.moveTo(from[0],from[1]);ctx.lineTo(to[0],to[1]);ctx.stroke();
  ctx.strokeStyle='#fffdeb';ctx.lineWidth=b.wide*.53;ctx.stroke();ctx.globalAlpha=1;
 }
 for(let b of s.blasts){
  let p=project(s,b,h,b.r*.48);
  if(p){
   let r=Math.min(88,b.r*p[2]*(1.09-b.life*2.7));
   ctx.globalAlpha=Math.min(1,b.life*7);burst(p[0],p[1],r,'#fa3a19','#fff397');ctx.globalAlpha=1;
  }
 }
 for(let b of s.labels){
  let p=project(s,b,h,Math.min(1.6,b.sz*.95));
  if(p){
   ctx.globalAlpha=Math.min(1,b.life*6);label(b.n+(b.crit?'!':''),p[0]+12,Math.max(35,p[1]-26+44*b.life),b.crit?14:10,b.crit?'#ffce17':'#fff');ctx.globalAlpha=1
  }
 }
}

