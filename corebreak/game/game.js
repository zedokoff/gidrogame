"use strict";
const $=id=>document.getElementById(id);
function titleMark(){
 const c=$('logo').getContext('2d');
 const letters={
  C:'M6 0H34V10H13V30H34V40H6L0 34V6Z',
  O:'M6 0H30L36 6V34L30 40H6L0 34V6ZM13 10V30H23V10Z',
  R:'M0 0H30L36 6V21L30 26L37 40H23L16 27H13V40H0ZM13 9V18H23V9Z',
  E:'M0 0H33V10H13V15H30V24H13V30H33V40H0Z',
  B:'M0 0H30L35 5V16L31 20L36 24V35L31 40H0ZM13 9V16H23V9ZM13 24V31H23V24Z',
  A:'M0 40L5 6L11 0H29L34 6L39 40H26L25 32H14L13 40ZM15 23H24L22 10H17Z',
  K:'M0 0H13V15H16L24 0H38L26 19L39 40H24L16 25H13V40H0Z'
 };
 let lines=[['CORE',[0,37,76,115],23,8,1.18],['BREAK',[0,39,78,114,156],13,52,.96]];
 const run=(w,y,fill,outline,shift=0)=>{
  let [word,offset,left,base,stretch]=lines[w];
  c.save();c.transform(stretch,0,-.12,1,left+shift,base+y);
  [...word].forEach((a,i)=>{
   let shape=new Path2D(letters[a]);c.save();c.translate(offset[i],0);
   if(outline){c.strokeStyle=fill;c.lineWidth=outline;c.lineJoin='round';c.stroke(shape)}
   c.fillStyle=fill;c.fill(shape,'evenodd');c.restore()
  });c.restore()
 };
 for(let i=0;i<2;i++){
  for(let j=10;j>=0;j--)run(i,j,'#100d29',9,-j*.3);
  run(i,5,i?'#b32c19':'#4352a3',0,-1);
  run(i,3,i?'#ed6411':'#7392e3',0);
  let g=c.createLinearGradient(0,lines[i][3],0,lines[i][3]+40);
  for(let [k,v] of (i?[[0,'#fff78b'],[.075,'#fff78b'],[.08,'#ffec36'],[.48,'#ffda0a'],[.49,'#ffbc0a'],[.92,'#ff9716'],[1,'#ff7912']]:[[0,'#fff'],[.52,'#fffef3'],[.53,'#d7f4ff'],[.95,'#a6d8ff'],[1,'#7dbaf4']]))g.addColorStop(k,v);
  run(i,0,g,0)
 }
 c.fillStyle='#22ebfb';c.fillRect(82,23,7,10);c.fillStyle='#e3ffff';c.fillRect(82,23,7,3)
}
const az={
 'А':'0e11111f111111','Б':'1f10101e11111e','В':'1e11111e11111e','Г':'1f101010101010',
 'Д':'0e0a0a0a0a1f11','Е':'1f10101e10101f','Ж':'1515150e151515','З':'1e01010e01011e','И':'11111315191111',
 'Й':'0a041113151911','К':'11121418141211','Л':'0f090909091911','М':'111b1515111111',
 'Н':'1111111f111111','О':'0e11111111110e','П':'1f111111111111','Р':'1e11111e101010',
 'С':'0f10101010100f','Т':'1f040404040404','У':'1111110f01011e','Ф':'041f15151f0404',
 'Х':'11110a040a1111','Ц':'12121212121f01','Ч':'1111110f010101','Ш':'1515151515151f',
 'Ы':'11111119151519','Ь':'1010101e11111e','Ю':'1215151d151512','Я':'0f11110f050911',' ':'00000000000000'
};
function pixelWord(t,color){
 const g=frame(t.length*18-3,21);g.fillStyle=color;
 [...t].forEach((ch,n)=>{
  let glyph=az[ch];if(!glyph)return;
  for(let y=0;y<7;y++)for(let x=0;x<5;x++)if(parseInt(glyph.slice(y*2,y*2+2),16)&(16>>x))g.fillRect(n*18+x*3,y*3,3.8,3)
 });
 return g.canvas
}
function button(txt,icon,fn,primary=false,pix=false){
 let b=document.createElement('button');b.className='action'+(primary?' primary':'');
 b.setAttribute('aria-label',txt);if(icon)b.innerHTML='<svg viewBox="0 0 24 24"><use href="#'+icon+'"/></svg>';
 if(pix)b.append(pixelWord(txt.toUpperCase(),primary?'#170f32':'#fff'));
 else b.append(txt);
 b.onclick=()=>{audioOpen();if(!b.disabled)fn()};return b
}
let s=null,view='title',enabled=true,showMap=false,unlocked=0,best=0,done=false,perk='',sum=0,seconds=0;
let points=0,mode=1,arena=false,musicOn=true,rumble=!matchMedia('(prefers-reduced-motion: reduce)').matches,sens=1,records={},recordWave=0;
const music=new Audio('drive.mp3');music.loop=true;music.volume=.24;
function refreshMusic(){if(view==='run'&&musicOn&&enabled)music.play().catch(()=>{});else music.pause()}
let ready=false,pending=false,sceneBefore='',touchActive=matchMedia('(pointer:coarse)').matches;
const locked=()=>document.pointerLockElement===cv;
function read(){
 try{let p=JSON.parse(localStorage.getItem('corebreak2.0'))||{};unlocked=Math.min(9,p.unlocked||0);best=p.best||0;done=!!p.done;enabled=p.sound!==false;perk=p.perk||'';mode=[0,1,2].includes(p.mode)?p.mode:1;records=p.records||{};recordWave=+p.recordWave||0;musicOn=p.musicOn!==false;rumble=p.rumble??rumble;sens=clamp(+p.sens||1,.3,2.4)}catch{}
}
function save(){
 try{localStorage.setItem('corebreak2.0',JSON.stringify({unlocked,best,done,sound:enabled,perk,mode,records,recordWave,musicOn,rumble,sens}))}catch{}
}
let audioCtx,sounds={};
function audioOpen(){
 try{if(!audioCtx){
  audioCtx=new AudioContext();
  for(let k of ['shot','zap','boom','get','hit'])fetch(k+'.wav').then(r=>r.arrayBuffer()).then(buf=>audioCtx.decodeAudioData(buf)).then(b=>sounds[k]=b).catch(()=>{});
 }
 if(audioCtx.state==='suspended')audioCtx.resume().catch(()=>{});
 }catch{}
}
function play(name,v=1,speed=1){
 if(!enabled||!audioCtx||!sounds[name])return;
 let src=audioCtx.createBufferSource(),gain=audioCtx.createGain();
 src.buffer=sounds[name];src.playbackRate.value=speed;gain.gain.value=v*.54;
 src.connect(gain);gain.connect(audioCtx.destination);src.start()
}
function soundIcon(){$('sound').querySelector('use').setAttribute('href',enabled?'#audio':'#mute');$('sound').setAttribute('aria-pressed',String(enabled))}
$('sound').onclick=()=>{audioOpen();enabled=!enabled;refreshMusic();save();soundIcon();play('get',.5)};
$('full').hidden=!document.fullscreenEnabled;
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{$('full').hidden=true}};
document.addEventListener('fullscreenchange',()=>{$('full').querySelector('use').setAttribute('href',document.fullscreenElement?'#shrink':'#expand')});
const pointerX=new Map();const keys=new Set();let held=false,drag=false,moveX=0,moveY=0,lastX=0,joyId=null,lookId=null,fireId=null;
function resetInput(){
 pointerX.clear();keys.clear();held=drag=false;moveX=moveY=0;joyId=lookId=fireId=null;$('pad').firstElementChild.style.transform=''
}
function display(name){
 view=name;refreshMusic();let title=name==='title',active=name==='run';
 $('title').hidden=!title&&!!s;$('title').classList.toggle('dim',!title);$('screen').hidden=title||!s;$('tools').hidden=!title&&!active&&name!=='paused';
 $('stop').hidden=$('mapBtn').hidden=!active;$('touch').hidden=!active||!touchActive;
 $('stage').classList.toggle('ingame',active);
 $('overlay').hidden=active||title;
 if(!active){resetInput();if(locked())document.exitPointerLock()}
}
function home(){
 s=null;display('title');pending=false;
 const actions=$('actions');actions.replaceChildren(
 button(unlocked&&!done?'Продолжить':'Начать игру','play',()=>start(unlocked&&!done?unlocked:0),true,true));
 actions.append(button('Арена','dash',arenaMenu,false,true));
 let row=document.createElement('div');row.className='menuSmall';
 if(unlocked)row.append(button('Секторы','levels',chooseSector));
 row.append(button('Управление','gamepad',()=>help('title')));
 actions.append(row);
}
function modal(name,tag,text,detail,opts=[]){
 display(name);
 const panel=$('dialog');
 panel.innerHTML='<small>'+tag+'</small><h2>'+text+'</h2>'+detail+'<div class="opts"></div>';
 panel.querySelector('.opts').append(...opts);
 panel.scrollTop=0
}
function arenaMenu(){
 modal('arena','Бесконечные волны','Арена',
 '<p>На полярной станции доступны все шесть видов оружия. Сначала растут отряды, затем усиливается броня роботов. Между волнами восстанавливаются здоровье и щит.</p><div class="row">Лучшая волна<b>'+recordWave+'</b></div><div class="row">Сложность<b>'+rules[mode].name+'</b></div>',
 [button('Начать','play',()=>start(5,false,false,true),true),button('Назад','close',home)])
}
function options(){
 const playing=!!s;
 modal('options','COREBREAK','Настройки',
 '<div class="row">Сложность<button id="difficulty">'+rules[mode].name+'</button></div>'+
 '<div class="row">Чувствительность<input id="sensitivity" aria-label="Чувствительность" type="range" min="0.3" max="2.4" value="'+sens+'" step=".1"></div>'+
 '<div class="row">Музыка<button id="track"></button></div><div class="row">Тряска камеры<button id="rumble"></button></div>'+
 '<p class="combo">'+(playing?'Новая сложность применяется с начала следующего сектора или после перезапуска.':'Сложность влияет на здоровье, скорость и урон противников.')+'</p>',[button('Готово','close',playing?pause:home,true)]);
 const update=()=>{$('track').textContent=musicOn?'Вкл':'Выкл';$('rumble').textContent=rumble?'Вкл':'Выкл';$('difficulty').textContent=rules[mode].name;save()};
 $('difficulty').onclick=()=>{mode=(mode+1)%3;update()};$('track').onclick=()=>{musicOn=!musicOn;update()};
 $('rumble').onclick=()=>{rumble=!rumble;if(s)s.rumble=rumble;update()};
 $('sensitivity').oninput=e=>{sens=+e.target.value;save()};update()
}
$('settings').onclick=options;
function help(from){
 sceneBefore=from;
 const data=touchActive?[['Слева','Движение'],['Провести справа','Поворот'],['Красная кнопка','Огонь'],['Шевроны','Рывок'],['Круговая стрелка','Оружие'],['Молния','Форсаж']]:
 [['W A S D','Движение'],['Мышь или ← →','Обзор'],['ЛКМ или F','Огонь'],['1–6 или Q','Оружие'],['R','Форсаж'],['Пробел / Shift','Рывок / Бег'],['M / Esc','Карта / Пауза']];
 modal('help','COREBREAK','Управление',data.map(([a,b])=>'<div class="row">'+a+'<b>'+b+'</b></div>').join('')+'<p>Указатель ведёт к врагам, целям и выходу. Подойдите к узлу, чтобы включить его. Попадания заряжают форсаж. На 5,5 секунды он замедлит врагов и даст бесконечные патроны.</p>',[button('Назад','close',from==='title'?home:pause,true)]);
}
function chooseSector(){
 modal('choose','COREBREAK','Секторы','<p id="sectorName">Выберите открытый сектор</p>',sectors.map(([title],i)=>{
  let b=button(String(i+1).padStart(2,'0'),'',()=>start(i),i===unlocked);b.disabled=i>unlocked;b.title=title;
  b.onfocus=b.onmouseenter=()=>{$('sectorName').textContent=b.disabled?'Сектор закрыт':title+(records[i]?' • '+records[i]+' очк.':'')};return b
 }));
 $('dialog').querySelector('.opts').classList.add('sectors');
 const wrap=document.createElement('div');wrap.className='opts';wrap.append(button('Назад','close',home));$('dialog').append(wrap)
}
function lock(){
 if(touchActive||!cv.requestPointerLock||locked())return;
 try{const req=cv.requestPointerLock();if(req)req.catch(()=>{})}catch{}
}
function resume(){
 display('run');resetInput();lock();last=performance.now();
}
function pause(){
 if(!s||s.state!=='run')return;
 modal('paused',s.arena?'Арена • волна '+s.wave:s.title,'Пауза','<p class="combo">'+s.objective()+'  •  '+clock(s.time)+'</p>',[
  button('Продолжить','play',resume,true),button('Управление','gamepad',()=>help('paused')),
  button('Настройки','levels',options),button('Заново','again',()=>start(s.id,true)),button('В меню','levels',home)
 ])
}
function start(id,retry=false,next=false,survival=false){
 if(!retry)arena=survival;
 if(!ready){pending=[id,retry,next,arena];$('actions').innerHTML='<button class="action primary" disabled>Загрузка…</button>';return}
 if(!retry&&!next){sum=0;seconds=0;points=0}
 showMap=false;s=new Sector(id,id>6?perk:'',play,mode,arena);
 s.rumble=rumble;s.assist=touchActive;
 if(arena)s.title='Арена';
 setupScene(s);resume();paint(s,false);
 if(id===0)s.msg(touchActive?'Двигайтесь или стреляйте':'WASD  •  Движение       ЛКМ  •  Огонь',1.65);
 if(arena)s.msg('Арена   •   Все стволы доступны',2);
 else if(id===3||id===7)s.msg('Включите два узла',2.2);
 else if(id===5)s.msg('Отразите три волны',2.2);
 else if(id===8)s.msg('Рельсотрон пробивает строй',2.2);
 if(id===6)s.msg('Подойдите к механику',2)
}
function clock(t){return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')}
function showResults(){
 const id=s.id;
 if(s.state==='shop'){
  modal('shop','Мастерская','Выберите модуль','<p>Улучшение действует до конца игры.</p>',[
  ...[['power','Урон +32%'],['shield','Двойной щит'],['dash','Рывок каждую секунду']].map(([key,title])=>button(title,'',()=>{
   s.perk=perk=key;if(key==='shield')s.armor=60;s.state='run';s.track();save();resume();play('get',.72);s.msg('Модуль установлен')
  },key==='power'))]);return
 }
 if(s.state==='dead'&&s.arena){recordWave=Math.max(recordWave,s.wave);save();modal('dead','Арена','Волна '+s.wave,'<div class="row">Очки<b>'+s.score+'</b></div><div class="row">Уничтожено<b>'+s.kills+'</b></div><div class="row">Лучшая волна<b>'+recordWave+'</b></div>',[button('Ещё раз','again',()=>start(5,true),true),button('В меню','levels',home)]);return}
 if(s.state==='dead'){
  modal('dead',s.title,'Корпус разрушен','<p>Сектор можно переиграть с полным запасом здоровья.</p>',[button('Ещё раз','again',()=>start(id,true),true),button('В меню','levels',home)]);return
 }
 sum+=s.kills;seconds+=s.time;points+=s.score;
 records[id]=Math.max(records[id]||0,s.score);unlocked=Math.max(unlocked,Math.min(9,id+1));play('get',.8);
 if(s.state==='won'){
  done=true;best=Math.max(best,points);save();
  modal('won','COREBREAK','Реактор отключён','<p>Король реактора повержен!</p><div class="row">Очки<b>'+points+'</b></div><div class="row">Рекорд<b>'+best+'</b></div><div class="row">Роботы за забег<b>'+sum+'</b></div><div class="row">Время<b>'+clock(seconds)+'</b></div>',[button('Снова в бой','play',()=>start(0),true),button('В меню','levels',home)]);return
 }
 save();
 modal('passed','Сектор '+String(id+1).padStart(2,'0')+' пройден',s.title,
 '<div class="row">Роботы<b>'+s.kills+' / '+s.total+'</b></div><div class="row">Время<b>'+clock(s.time)+'</b></div><div class="row">Очки<b>'+s.score+'</b></div><div class="row">Лучшая серия<b>×'+s.maxChain+'</b></div><p>Далее — '+sectors[id+1][0]+'</p>',
 [button('Дальше','play',()=>start(id+1,false,true),true),button('В меню','levels',home)]);
}
$('mapBtn').onclick=()=>showMap=!showMap;$('stop').onclick=pause;
function down(...codes){return +codes.some(c=>keys.has(c))}
function input(){
 return {forward:down('KeyW','ArrowUp')-down('KeyS','ArrowDown')+moveY,side:down('KeyD')-down('KeyA')+moveX,turn:(down('ArrowRight','KeyE')-down('ArrowLeft'))*2.35,firing:held||down('KeyF','ControlLeft'),run:down('ShiftLeft','ShiftRight')}
}
function dash(){let {forward:f,side:a}=input();s.dashNow(f||a?f:1,a)}
window.addEventListener('keydown',e=>{
 const k=e.code;
 if(k==='Escape'||k==='KeyP'){
  if(e.repeat)return;
  if(view==='run')pause();else if(view==='paused')resume();else if(view==='help')sceneBefore==='paused'?pause():home();else if(view==='choose'||view==='arena')home();else if(view==='options')s?pause():home();return
 }
 if(view!=='run'){
  if(k==='Enter'&&!e.repeat&&document.activeElement?.tagName!=='BUTTON'){
   e.preventDefault();document.querySelector(view==='title'?'#actions .primary':'#dialog .primary')?.click()
  }
  return
 }
 if(e.metaKey||e.altKey||e.ctrlKey&&k!=='ControlLeft')return;
 e.preventDefault();keys.add(k);if(e.repeat)return;
 if(k==='KeyR')s.boost();if(k==='KeyQ')s.cycle();if(k==='Space')dash();
 if(k==='KeyM'||k==='Tab')showMap=!showMap;
 if(k.startsWith('Digit'))s.change(+k[5]-1);
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',()=>{if(view==='run')pause()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&view==='run')pause()});
document.addEventListener('pointerlockchange',()=>{if(view==='run'&&!locked())pause()});
cv.addEventListener('contextmenu',e=>e.preventDefault());
cv.addEventListener('pointerdown',e=>{
 if(view!=='run')return;
 if(e.pointerType==='touch'){
  if(!touchActive){touchActive=true;$('touch').hidden=false}
  if(lookId===null){lookId=e.pointerId;pointerX.set(lookId,e.clientX);cv.setPointerCapture(e.pointerId)}
 }else{
  if(e.button===2){dash();return}
  if(e.button!==0)return;
  held=true;drag=true;lastX=e.clientX;lock();s.shoot()
 }
});
document.addEventListener('mousemove',e=>{
 if(view==='run'){
  if(locked()){if(Math.abs(e.movementX)<600)s.a=diff(s.a+e.movementX*.00335*sens)}
  else if(drag){s.a=diff(s.a+(e.clientX-lastX)*.005*sens);lastX=e.clientX}
 }
});
cv.addEventListener('wheel',e=>{if(view==='run'){s.cycle(Math.sign(e.deltaY));e.preventDefault()}},{passive:false});
$('boost').onpointerdown=()=>s.boost();$('dashBtn').onpointerdown=()=>dash();$('swap').onpointerdown=()=>s.cycle();
$('fire').onpointerdown=e=>{fireId=e.pointerId;held=true;s.shoot();pointerX.set(fireId,e.clientX);$('fire').setPointerCapture(e.pointerId)};
function joy(e){
 const r=$('pad').getBoundingClientRect();
 const x=(e.clientX-r.left-r.width/2)/r.width*2,y=(e.clientY-r.top-r.height/2)/r.height*2,len=Math.max(1,Math.hypot(x,y));
 moveX=x/len;moveY=-y/len;$('pad').firstElementChild.style.transform='translate('+moveX*69+'%,'+(-moveY*69)+'%)'
}
$('pad').onpointerdown=e=>{joyId=e.pointerId;$('pad').setPointerCapture(joyId);joy(e)};
window.addEventListener('pointermove',e=>{
 if(view!=='run')return;
 if(e.pointerId===joyId)joy(e);
 if(e.pointerId===lookId||e.pointerId===fireId){
  s.a=diff(s.a+(e.clientX-pointerX.get(e.pointerId))*3.9*sens/innerWidth);pointerX.set(e.pointerId,e.clientX)
 }
});
function release(e){
 if(e.pointerType==='mouse'&&e.button===0){held=drag=false}
 pointerX.delete(e.pointerId);if(e.pointerId===lookId)lookId=null;
 if(e.pointerId===fireId){held=false;fireId=null}
 if(e.pointerId===joyId){joyId=null;moveX=moveY=0;$('pad').firstElementChild.style.transform=''}
}
window.addEventListener('pointerup',release);window.addEventListener('pointercancel',release);
let last=0;
function tick(now){
 let dt=Math.min(.09,Math.max(0,(now-last)/1000));last=now;
 if(view==='run'&&s){
  let ctl=input();if(touchActive)$('boost').classList.toggle('armed',s.energy>=100);
  if(s.arena&&s.wave>recordWave){recordWave=s.wave;save()}
  if(!s.started){
   if(ctl.turn||ctl.forward||ctl.side||ctl.firing||s.shots||s.turbo)s.started=true;
   else dt=0;
  }
  while(dt>0&&s.state==='run'){let part=Math.min(dt,1/90);s.step(part,ctl);dt-=part}
  paint(s,showMap);if(s.state!=='run')showResults();
 }
 requestAnimationFrame(tick)
}
window.addEventListener('resize',()=>{resize();if(s)paint(s,showMap)});
read();titleMark();soundIcon();home();
prepare().then(()=>{ready=true;if(pending)start(...pending)}).catch(()=>{$('actions').replaceChildren(button('Повторить загрузку','again',()=>location.reload(),true))});
requestAnimationFrame(tick);

