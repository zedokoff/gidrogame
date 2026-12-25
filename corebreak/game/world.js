"use strict";
const TAU=Math.PI*2, clamp=(n,min,max)=>Math.min(max,Math.max(min,n)), diff=a=>Math.atan2(Math.sin(a),Math.cos(a));
const dst=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const sectors=[
 ["Ворота каньона",0,2,"sun",`
######X######
#Y....2...AS#
##..%%.%%...#
##..0...0#..#
#...#..B.#..#
#Y..#....#.Y#
#..#..1.....#
#..###..#...#
#C..#...##..#
##.##...###.#
#...%...G%..#
###.#.....#.#
##Y..0..1..##
##........###
#..C......Y.#
#.....P...A.#
#############`],
 ["Стальной коридор",2,11,"indoor",`
%%%%!%%%%%%%%%%
%...2...%A.0..%
%.%%.%%.%..%..%
%H%..6..%%.%..%
%.%.%%..B..#..%
%...%.%.%#.#..%
%%#0%.#.%..%..%
%.....#...6#..%
%.%#%..%##.%..%
%..#..0...#...%
%..%#..%..%.#.%
%..A...0.##6%.%
%#%#%0.%###.%.%
%..%...2....%.%
%H......%.#..K%
%..%...##...%%%
%#%%.P.%%%%%%%%
%%%%%%%%%%%%%%%`],
 ["Затопленная оранжерея",4,5,"garden",`
####%%##!########
#..~~...2....0..#
#K.~~..###.##..S#
#...1..#...##...#
#..###..~~....%.#
#...#...~~.##...#
##..##.%%%..0.###
#..1.#.....~~.3.#
##...#..0..~~...#
#H....~~~.....#.#
#...C.....#...%.#
#..##.....##1...#
#S....0......#..#
##..~~..~~..A..##
#..~~~..~~~.C...#
#..#...P....#...#
#################`],
 ["Литейный цех",2,6,"forge",`
###%%###X###%%###
%....3..2....3..%
#T.##.......##.T#
#..##.##.##.##..#
%..B..1...1..B..%
%..--...6...--..%
#...--%...%--...#
%.---.......---.%
#..-..3...3..-..#
%..%....B....%..%
#..%---------%.H#
%----.......----%
#---...0.0...---#
%----.......----%
#---...C.....---#
#S......P......A#
######%%%%%######`],
 ["Экспресс на закате",8,2,"rail",`
OO%%X%%OO
OO..4..OO
OO..B..OO
OO0...0OO
OO##...OO
OO..1..OO
OO...A.OO
OO...##OO
OO2...HOO
OO.....OO
OO..3..OO
OO....1OO
OO..B..OO
OO##...OO
OO.6...OO
OO.....OO
OO...3.OO
OO.....OO
OO.0...OO
OO....1OO
OO.....OO
OO.....OO
OOH.P.SOO
OOOOOOOOO`],
 ["Полярная станция",9,2,"snow",`
##OO#%#X#%#OO##
#S....6....C..#
O..##.....##..O
O..##..4..##..O
#.....B.......#
%.1..%...%....%
#..A.%...%.H..#
O.............O
#..C.......C..#
%.#..0....1.#.%
#.#.........#.#
O..A...P...S..O
#OO#%%###%%#OO#`],
 ["Мастерская",7,8,"garage",`
%%%%#X#%%%%
%...#.#...%
#C.......C#
#..AHMSA..#
%.........%
%....P....%
##%%%%%%%##`],
 ["Неоновый переулок",11,10,"rain",`
####OO#####X#####
%T..6...%....4..%
#.##.##...##....#
#....##.5.#...#O#
#..B.....##B..#O#
##.%.%%.....3.#.#
%.....#..%%.....%
%.6##.#..###.##.#
#..##...C....#..#
#...###...#.5..T#
#..#....1.#..%..#
#..#S.%##..%...##
%..A..5..0..#A..%
O.##.........##.O
#.....C.....%...#
#..H...P....6...#
####OO#######OO##`],
 ["Токсичные катакомбы",12,13,"crypt",`
###%###%!%###%###
#K....6...2....A#
#..##..~~~..##..#
#..%...~~~...%..#
#..#..#####..#6.#
#..~..6...6..~..#
#..~..#...#..~..#
#..#..#...#..#..#
#..%....B....%.H#
#..##..6.6..##..#
#.2............3#
#~~...#...#...~~#
%.S..A.....C..6.%
#..%..#####..%..#
#..0..~~.~~..0..#
#..~~.......~~..#
#A......P.....S.#
#################`],
 ["Король реактора",14,2,"boss",`
%OOO#OOO#OOO#OOO%
O...A.......S...O
O...............O
O..#....7....#..O
#...............#
O...............O
O.C...........C.O
O...............O
#...............#
O..#.........#..O
O.......P.......O
O.H...........A.O
%OOO#OOO#OOO#OOO%`]
];
const guns=[
 {title:'РЕВОЛЬВЕР',rate:.265,power:33,ammo:Infinity,color:'#ff823a'},
 {title:'ДРОБОВИК',rate:.59,power:81,ammo:19,color:'#ffa02f'},
 {title:'ПЛАЗМА',rate:.155,power:25,ammo:64,color:'#28fbff'},
 {title:'РАКЕТНИЦА',rate:.82,power:143,ammo:7,color:'#ff502d'},
 {title:'АВТОМАТ',rate:.083,power:15,ammo:100,color:'#ffdc36'},
 {title:'РЕЛЬСОТРОН',rate:.7,power:133,ammo:12,color:'#fc32cd'}
];
const unlock=[1,1,1,2,2,3,3,4,5,5];
const rules=[
 {name:'Разведка',hp:.8,dmg:.54,pace:.85},
 {name:'Штурм',hp:1,dmg:1,pace:1},
 {name:'Кошмар',hp:1.28,dmg:1.3,pace:1.2}
];
const specs=[
 [51,.99,1.15,1.3,.96,12],[39,.68,1.18,7.1,1.95,9],
 [140,1.26,1.31,1.48,1.28,21],[70,.76,1.4,8.2,2.38,11],
 [208,1.21,.69,9,2.48,20],[93,1.19,1.75,1.43,1.04,18],
 [88,1.1,.95,6.6,1.66,13],[2850,3.38,.55,13,1.45,17]
];
class Sector{
 constructor(id,perk='',play=()=>{},mode=1,arena=false){
  this.rule=rules[mode];this.mode=mode;this.arena=arena;
  this.wave=1;this.waveMax=arena?Infinity:id===5?3:1;
  this.score=0;this.chain=0;this.chainClock=0;this.maxChain=0;
  this.energy=arena?50:30;this.drive=0;this.slomo=0;this.beams=[];this.labels=[];this.attackAngle=0;
  this.phase=1;this.shots=0;this.hits=0;this.danger=[];this.blasts=[];
  this.rumble=true;this.assist=false;this.look=0;this.camera=0;
  this.id=id;this.perk=perk;this.play=play;
  let [title,main,alt,sky,map]=sectors[id];
  this.title=title;this.sky=sky;this.map=map.trim().split('\n');this.height=this.map.length;this.width=this.map[0].length;
  this.units=[];this.orbs=[];this.bits=[];this.time=0;this.kills=0;this.key=false;this.open=false;this.tip='';this.tipTime=0;
  this.cool=0;this.dash=0;this.recoil=0;this.shell=0;this.steps=0;this.hurt=0;this.hit=0;this.killFlash=0;this.pickFlash=0;this.shake=0;this.swap=0;this.state='run';this.navig=0;
  this.maxGun=arena?5:unlock[id];this.weapon=arena?4:(id===9?2:this.maxGun);
  this.ammo=guns.map(g=>g.ammo);this.armor=perk==='shield'?60:30;
  this.hp=100;this.a=-Math.PI*.5;this.walk=0;
  this.tiles=this.map.map((row,y)=>[...row].map((c,x)=>{
    let pos={x:x+.5,y:y+.5};
    if(c==='P')Object.assign(this,pos);
    if(c==='!'||c==='X'){this.exit=pos;this.lock=c==='!';return 15}
    if(c==='O')return 16;
    if(c==='#')return main;
    if(c==='%')return alt;
    if(c==='G')return 1;
    let kind='01234567HAKSCYMBT'.indexOf(c);
    if(kind!==-1){
     let u={...pos,kind,phase:Math.random()*TAU,flash:0,walk:0,wake:false,dead:false,cd:1+Math.random(),size:[.47,.5,.5,.55,.81,.81,1.08,.88,.84][kind-8]};
     if(kind<8){
      [u.hp,u.size,u.speed,u.range,u.period,u.power]=specs[kind];this.tune(u);
      if(kind===7)this.boss=u;
     }
     if(id===0&&y>=12){
      if(kind===0){u.x+=.1;u.y+=.21}
      if(kind===1){u.x-=.33;u.y-=.53}
      if(kind===12){u.x+=.98;u.y-=1.1}
      if(kind===13&&x===2){u.x+=1.2;u.y+=.14}
     }
     if(id===1&&kind===2)u.x-=.48;
     if(kind===14)this.mechanic=u;
     this.units.push(u);
    }
    return -1
  }));
  this.total=this.enemies().length;this.nodes=this.units.filter(u=>u.kind===16);this.spawns=this.enemies().map(({x,y})=>({x,y}));
  this.spawnPoints=this.units.filter(u=>u.kind===9).map(({x,y})=>({x,y}));
  this.remaining=this.nodes.length;
  this.track();
 }
 tune(u){
  u.hp=Math.round(u.hp*this.rule.hp);u.max=u.hp;
  u.power=Math.ceil(u.power*this.rule.dmg);u.speed*=this.rule.pace;u.period/=this.rule.pace;u.sequence=0;u.charge=0;
 }
 nextWave(){
  this.wave++;this.rest=0;
  this.units=this.units.filter(u=>!u.dead);
  const amount=Math.min(13,3+this.wave*2);
  const locs=this.spawns.filter(p=>dst(p,this)>3);
  // Distribute additional robots across free tiles instead of stacking them.
  const spaces=[];
  for(let y=.5;y<this.height;y++)for(let x=.5;x<this.width;x++){
   const p={x,y};
   if(this.wall(x,y)<0&&dst(p,this)>3&&!this.units.some(v=>dst(v,p)<.65))spaces.push(p)
  }
  while(locs.length<amount&&spaces.length){
   const p=spaces.splice(Math.floor(Math.random()*spaces.length),1)[0];
   if(locs.every(q=>dst(p,q)>1.5))locs.push(p);
  }
  if(!locs.length)locs.push(...this.spawns);
  for(let i=0;i<amount;i++){
   let p=locs[i%locs.length],kind=[0,3,4,6,2,1,5,0,6,1,5,2,3][(i+this.wave*2)%13];
   let u={...p,kind,phase:Math.random()*TAU,flash:0,walk:0,wake:true,dead:false,cd:1+Math.random()+i*.14};
   [u.hp,u.size,u.speed,u.range,u.period,u.power]=specs[kind];
   this.tune(u);u.hp=u.max=Math.round(u.hp*(1+Math.max(0,this.wave-3)*.10));
   this.total++;this.units.push(u);this.spray(u,10,['#56fdff','#faf9cf']);
  }
  for(const p of this.spawnPoints)if(!this.units.some(v=>!v.dead&&dst(p,v)<.2))this.units.push({...p,kind:9,size:.5,phase:1,flash:0});
  this.hp=Math.min(100,this.hp+22);this.armor=Math.min(60,this.armor+15);
  this.track();this.play('get',.5,.75);this.msg('Волна '+this.wave+'   •   '+amount+' врагов');
 }
 boost(){
  if(this.energy<100||this.drive>0||this.state!=='run')return;
  this.play('get',.75,.72);this.energy=0;this.drive=5.5;
  this.armor=Math.min(60,this.armor+20);this.msg('Форсаж  •  время замедлено',1.25)
 }
 objective(){
  if(this.rest>0)return 'Волна '+(this.wave+1)+' через '+Math.ceil(this.rest)+' с';
  if(this.open)return 'Выход открыт';
  if(this.mechanic)return 'Выберите модуль';
  if(this.boss)return 'Фаза '+this.phase+' / 3';
  if(this.waveMax>1)return 'Волна '+this.wave+'   •   Враги '+this.left;
  if(this.remaining)return 'Узлы '+(this.nodes.length-this.remaining)+' / '+this.nodes.length+'   •   Враги '+this.left;
  if(this.lock&&!this.key&&!this.left)return 'Найдите ключ';
  return 'Враги '+this.left+' / '+this.total+(this.key?'   •   Ключ':'')
 }
 enemies(){return this.units.filter(u=>u.kind<8&&!u.dead)}
 msg(t,d=1.6){this.tip=t;this.tipTime=d}
 wall(x,y){return this.tiles[y|0]?.[x|0]??16}
 clear(x,y,r=.19){
  return x>0&&y>0&&this.wall(x-r,y-r)<0&&this.wall(x+r,y+r)<0&&this.wall(x-r,y+r)<0&&this.wall(x+r,y-r)<0;
 }
 move(o,dx,dy,r=.19){
  if(this.clear(o.x+dx,o.y,r))o.x+=dx;
  if(this.clear(o.x,o.y+dy,r))o.y+=dy;
 }
 sees(a,b){
  const n=Math.ceil(dst(a,b)*12);
  for(let i=1;i<n;i++)if(this.wall(a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n)>=0)return false;
  return true;
 }
 // Flood-fill from the player for pursuit and shortest-route guidance.
 track(){
  let root={x:Math.floor(this.x)+.5,y:Math.floor(this.y)+.5,depth:0},queue=[root],at=(x,y)=>(y|0)*this.width+(x|0),paths=[];
  paths[at(this.x,this.y)]=root;
  for(let j=0;j<queue.length;j++){
    let p=queue[j];
    for(let [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0]]){
     let x=p.x+dx,y=p.y+dy,i=at(x,y);
     if(this.wall(x,y)>=0||paths[i])continue;
     let item={x,y,from:p,depth:p.depth+1};paths[i]=item;queue.push(item);
    }
  }
  for(const u of this.units)if(!u.dead)u.nav=paths[at(u.x,u.y)];
  const alive=this.enemies();this.left=alive.length;
  this.remaining=this.nodes.filter(u=>!u.dead).length;
  if(!this.left&&this.wave<this.waveMax&&!this.rest){this.rest=3;this.orbs.length=0;this.danger.length=0}
  this.open=!this.left&&!this.remaining&&this.wave===this.waveMax&&(!this.lock||this.key)&&(!this.mechanic||!!this.perk);
  if(this.exit)this.tiles[this.exit.y|0][this.exit.x|0]=this.open?3:15;
  if(this.boss&&this.boss.dead){this.state='won';return}
  let choice=this.open?this.exit:this.mechanic||alive.sort((a,b)=>(a.nav?.depth??99)-(b.nav?.depth??99))[0]||this.nodes.find(n=>!n.dead)||this.units.find(u=>u.kind===10&&!u.dead);
  if(!choice){this.guide=null;return}
  let p=this.open?queue.find(p=>dst(p,choice)<1.02):choice.nav;
  this.goal=choice;
  this.guide=choice;
  if(p&&(this.open||!this.sees(this,choice))){
   while(p.from&&(!this.sees(this,p)||p.depth>3))p=p.from;
   if(p.depth>0)this.guide=p;
  }
 }
 change(n){
  if(!Number.isInteger(n)||n<0||n>this.maxGun||n===this.weapon)return;
  if(!this.ammo[n]&&!this.drive)return this.msg('Нет боезапаса');
  this.swap=.23;this.weapon=n;this.cool=Math.max(.15,this.cool);this.msg(guns[n].title,.8)
 }
 cycle(dir=1){
  for(let i=1;i<=this.maxGun;i++){
   let n=(this.weapon+dir*i+this.maxGun+1)%(this.maxGun+1);if(this.ammo[n]||this.drive)return this.change(n)
  }
 }
 dashNow(f=1,s=0){
  if(this.dash>0||this.state!=='run')return;
  this.dash=this.perk==='dash'?1.0:1.75;this.inv=.31;this.play('zap',.28,.8);this.turbo=.14;
  let a=this.a+Math.atan2(s,f);
  this.vx=Math.cos(a);this.vy=Math.sin(a);
 }
 hurtMe(n,source){
  if(this.hurt>.19||this.inv>0||this.state!=='run')return;
  this.attackAngle=source?Math.atan2(source.y-this.y,source.x-this.x):null;this.chainClock=0;this.chain=0;
  this.hurt=.43;this.shake=3;
  let absorb=Math.min(n,this.armor);this.armor-=absorb;this.hp=Math.max(0,this.hp-n+absorb);
  this.play('hit',.62,.72);
  if(this.hp===0)this.state='dead';
 }
 spray(u,n,colors,z=.55){
  for(let i=0;i<n;i++){
   let a=Math.random()*TAU,v=.7+Math.random()*2.9;
   this.bits.push({x:u.x,y:u.y,z,dx:Math.cos(a)*v,dy:Math.sin(a)*v,dz:Math.random()*3.5,life:.17+Math.random()*.38,color:colors[i%colors.length],size:.025+Math.random()*.065});
  }
 }
 damage(u,n,crit=false){
  if(u.dead)return;
  u.flash=.125;u.wake=true;u.hp-=n;
  this.labels.push({x:u.x,y:u.y,sz:u.size,n:Math.round(n),crit,life:.48});
  if(!this.drive)this.energy=Math.min(100,this.energy+Math.min(11,n*.1));
  this.spray(u,6,['#fffccc','#ffa311','#f04232'],u.size*.52);
  if(u.kind===7&&u.hp>0){
   const phase=u.hp/u.max<.31?3:u.hp/u.max<.67?2:1;
   if(phase!==this.phase){
    this.phase=phase;this.shake=5;this.play('boom',.8,.72);
    this.msg(phase===2?'Фаза 2  •  ракетный залп':'Фаза 3  •  перегрузка',1.5);
    this.energy=Math.min(100,this.energy+20);u.cd=.18;u.wind=0;this.orbs.length=0;
   }
  }
  if(u.hp>0){this.play('hit',.31,1.2);return}
  u.dead=true;this.kills++;this.killFlash=.22;this.chain=Math.min(9,this.chain+1);this.chainClock=3.3;
  this.maxChain=Math.max(this.maxChain,this.chain);this.score+=Math.ceil(u.max/20)*25*this.chain;
  if(!this.drive)this.energy=Math.min(100,this.energy+13);
  else this.hp=Math.min(this.hp+5,100);
  if(u.kind===7){this.score+=2500;this.orbs=[];this.danger=[]}
  this.blasts.push({x:u.x,y:u.y,life:.27,r:u.size*.78});
  this.play('boom',.52,u.kind===7?.65:1.1);
  this.spray(u,24,['#ff851c','#fffbb9','#f5351b','#2d1f48','#feb019'],u.size*.42);
  if(this.kills===this.total&&!this.boss&&this.wave>=this.waveMax){
   this.msg(this.remaining?'Активируйте узлы':this.lock&&!this.key?'Найдите ключ-карту':'Выход открыт',1.8);
   this.play('get',.42);
  }
  this.track();
 }
 aim(u){
  let dx=u.x-this.x,dy=u.y-this.y,cs=Math.cos(this.a),sn=Math.sin(this.a);
  return [dx*cs+dy*sn,dy*cs-dx*sn];
 }
 valid(u,spread=0){
   const [z,w]=this.aim(u);
   return z>0&&Math.abs(w)<u.size*(u.kind===7?.5:.43)+.055+z*((this.assist?.077:.027)+spread)&&this.sees(this,u);
 }
 explosion(p,power=144,radius=2.75,source=null){
  this.play('boom',.68,.78);this.spray(p,32,['#ff8426','#fff38b','#fffaf0','#ff285a']);
  this.blasts.push({x:p.x,y:p.y,life:.27,r:1.55});
  for(let u of this.enemies()){
   const d=dst(p,u);if(d>radius||!this.sees(p,u))continue;
   this.damage(u,power*(1-.64*d/radius)*(source===u?1.26:1));
   if(u.kind!==7){this.move(u,(u.x-p.x)*.18,(u.y-p.y)*.18);u.stun=.16}
  }
  if(dst(p,this)<1.32&&this.sees(this,p))this.hurtMe(15,p);
 }
 shoot(){
  if(this.cool>0||this.state!=='run')return;
  let w=this.weapon,gun=guns[w];
  if(this.ammo[w]<=0&&!this.drive){this.cycle(-1);return}
  if(w===1||w===4)this.shell=.46;
  if(!this.drive)this.ammo[w]--;
  this.shots++;this.cool=gun.rate*(this.drive?.69:1);this.recoil=1;this.shake=[1,2.4,.75,3,1,2.3][w];
  this.play(['shot','shot','zap','boom','shot','zap'][w],[.57,.82,.39,.61,.41,.76][w],[1.53,.92,1.32,.82,1.86,.64][w]);
  let candidates=this.units.filter(u=>!u.dead&&(u.kind<8||u.kind===15)&&this.valid(u,w===1?.108:0))
   .sort((a,b)=>dst(a,this)-dst(b,this));
  let t=candidates[0],end=t;
  if(!t||w===5){
   for(let d=.12;d<32;d+=.07){
    const p={x:this.x+Math.cos(this.a)*d,y:this.y+Math.sin(this.a)*d};
    if(this.wall(p.x,p.y)>=0)break;
    end=p;
   }
   end=end||this;
   this.spray(end,4,[gun.color,'#ffd9a1']);
  }
  let power=gun.power*(this.perk==='power'?1.32:1)*(this.drive?1.17:1);
  if(w===5||w===2||w===4)this.beams.push({end:{x:end.x,y:end.y},color:gun.color,life:w===5?.18:.08,wide:w===5?4:1});
  if(t){this.hits++;this.hit=.17}
  if(w===3){
   if(t?.kind===15)t.dead=true;
   this.explosion(end,power,3.55,t);return
  }
  if(!t)return;
  for(let u of candidates){
   if(u.dead)continue;
   const d=dst(u,this),off=Math.abs(this.aim(u)[1]);
   if(u.kind===15){u.dead=true;this.explosion(u);if(w!==5)break;continue}
   const crit=(w===0||w===5||u.kind===7)&&off<u.size*.16;
   let damage=power*(crit?(u.kind===7?1.24:1.62):1);
   if(w===1){
    damage*=clamp(1.47-.108*d,.4,1.3)*(u===t?1:.62);
    if(u.kind!==7){this.move(u,Math.cos(this.a)*.36,Math.sin(this.a)*.36);u.stun=.16}
   }
   this.damage(u,damage,crit);
   if(w===2){
    let arc=this.enemies().filter(n=>n!==u&&dst(u,n)<2.78&&this.sees(u,n)).sort((a,b)=>dst(a,u)-dst(b,u))[0];
    if(arc){
     this.damage(arc,power*.59);this.beams.push({start:{x:u.x,y:u.y},end:arc,life:.14,color:'#63fff7',wide:2})
    }
   }
   if(w!==1&&w!==5)break;
  }
 }
 attack(u){
  const melee=u.range<2;
  if(melee){if(dst(this,u)<u.range+.29)this.hurtMe(u.power,u);return}
  let base=Math.atan2(this.y-u.y,this.x-u.x),boss=u.kind===7;
  u.sequence++;
  if(boss&&this.phase>=2&&u.sequence%2===0){
   const x=this.x,y=this.y;
   for(let i=0;i<(this.phase===3?5:3);i++){
    let p={x:x+(i>0?Math.cos(i*Math.PI/2)*1.84:0),y:y+(i>0?Math.sin(i*Math.PI/2)*1.84:0)};
    if(this.wall(p.x,p.y)<0)this.danger.push({...p,r:1.23,time:.94+i*.09,dmg:u.power+6});
   }
   this.msg('Ракетный залп',.83)
  }
  let ring=boss&&this.phase===3&&u.sequence%2===1;
  let salvo=ring?28:boss?5:u.kind===3?3:u.kind===4?2:1;
  for(let j=0;j<salvo;j++){
   let a=base+(j-(salvo-1)*.5)*(ring?TAU/salvo:boss?.19:u.kind===4?.084:.17);
   let speed=(boss?4.6:u.kind===4?4.05:3.3)*this.rule.pace;
   this.orbs.push({x:u.x,y:u.y,dx:Math.cos(a)*speed,dy:Math.sin(a)*speed,dmg:u.power,life:5,size:boss?.32:u.kind===4?.36:.24,color:['','#ff1c78','','#00eafd','#ff661c','','#96ed21','#ff166c'][u.kind]});
  }
  this.play('zap',clamp(1/dst(this,u),.12,.34),boss?.64:.84);
 }
 think(u,dt){
  let d=dst(this,u);
  if(d>10.9&&!u.wake)return;
  if(u.stun>0){u.stun-=dt;return}
  if(u.charge>0){
   u.charge-=dt;this.move(u,u.cx*dt,u.cy*dt,.21);
   if(dst(this,u)<1.02){this.hurtMe(u.power,u);u.charge=0}
   if(u.charge<=0)u.stun=.32;
   return
  }
  let los=this.sees(u,this);
  if(!u.wake){if(!los)return;u.wake=true}
  let dest=los?this:u.nav?.from||this;
  let a=Math.atan2(dest.y-u.y,dest.x-u.x);
  let boss=u.kind===7;
  u.cd-=dt;
  if(u.wind>0){
   u.wind-=dt;
   if(u.wind<=0){
    if(los&&u.rush){
      u.charge=.37;u.cx=Math.cos(u.direction)*9;u.cy=Math.sin(u.direction)*9;u.rush=false;
    }else if(los)this.attack(u);
    u.cd=u.period*(boss?[1,1,.75,.53][this.phase]:1);
   }
  }else if(los&&d>1.72&&d<4.2&&(u.kind===5||u.kind===2)&&u.cd<=0){
   u.rush=true;u.direction=a;u.wind=u.kind===5?.32:.59;
  }else if(los&&d<u.range&&u.cd<=0){
   u.rush=false;
   u.wind=boss?.6:.31;
  }else{
   let move=(!los||d>u.range*(boss?.44:.75))?1:0;
   let side=(u.kind===1||u.kind===3||u.kind===6||boss)&&los?Math.sin(u.phase+this.time*1.52)*.93:0;
   if(u.kind===5&&los&&d>2.7)side=Math.sin(this.time*5.7+u.phase)*.88;
   let speed=u.speed*(boss&&u.hp<u.max*.52?1.6:1);
   if(u.range>2&&d<(boss?3.35:1.55))move=-1;
   let dx=(Math.cos(a)*move-Math.sin(a)*side)*speed,dy=(Math.sin(a)*move+Math.cos(a)*side)*speed;
   for(let v of this.units){
    if(v===u||v.dead||v.kind>=8)continue;
    let len=dst(u,v),r=(u.size+v.size)*.29;
    if(len<r&&len>.0001){dx+=(u.x-v.x)/len*(r-len)*2;dy+=(u.y-v.y)/len*(r-len)*2}
   }
   this.move(u,dx*dt,dy*dt,boss?.45:.2);
   u.walk+=Math.hypot(dx,dy)*dt*8;
  }
  const gap=boss?3.05:1.04;
  if(d<gap&&d>.001){
   this.move(this,(this.x-u.x)/d*(gap-d)*.48,(this.y-u.y)/d*(gap-d)*.48);
   this.move(u,(u.x-this.x)/d*(gap-d)*.45,(u.y-this.y)/d*(gap-d)*.45)
  }
 }
 collect(u){
  const k=u.kind;
  if(k===14&&!this.perk){this.state='shop';return}
  if(k===16){this.msg('Узел включён');this.score+=450;this.spray(u,24,['#fff','#43ffff','#ffc118'])}
  else if(k===8&&this.hp<100){this.hp=Math.min(100,this.hp+45);this.msg('Ремонт корпуса')}
  else if(k===9){for(let i=1;i<=this.maxGun;i++)this.ammo[i]=Math.min(999,this.ammo[i]+Math.ceil(guns[i].ammo*.5));this.msg('Боезапас пополнен')}
  else if(k===10){this.key=true;this.msg('Ключ-карта получена')}
  else if(k===11&&this.armor<60){this.armor=Math.min(60,this.armor+30);this.msg('Щит заряжен')}
  else return;
  this.play('get',.55);u.dead=true;this.pickFlash=.26;this.track();
 }
 step(dt,control){
  if(this.state!=='run')return;
  this.time+=dt;
  for(let key of ['beams','labels','blasts'])this[key]=this[key].filter(b=>(b.life-=dt)>0);
  if(this.rest>0){this.rest-=dt;if(this.rest<=0)this.nextWave()}
  if(this.chainClock<=0)this.chain=0;
  let ai=dt*(this.drive>0?.39:1);
  for(let a of this.danger){
   a.time-=ai;
   if(a.time<=0){
    this.blasts.push({x:a.x,y:a.y,life:.27,r:1.28});
    this.play('boom',.26,.8);
    if(dst(a,this)<a.r)this.hurtMe(a.dmg,a);
   }
  }
  this.danger=this.danger.filter(a=>a.time>0);
  for(let k of ['cool','tipTime','dash','hurt','hit','killFlash','pickFlash','swap','inv','turbo','shell','drive','chainClock'])this[k]=Math.max(0,(this[k]||0)-dt);
  this.recoil=Math.max(0,this.recoil-5.8*dt);this.shake=Math.max(0,this.shake-16*dt);
  this.a=diff(this.a+control.turn*dt);
  let {forward:f,side:s}=control;
  let len=Math.max(1,Math.hypot(f,s)),speed=(control.run?4.7:3.32)/len,dx=f*Math.cos(this.a)-s*Math.sin(this.a),dy=f*Math.sin(this.a)+s*Math.cos(this.a);
  if(this.turbo>0)this.move(this,this.vx*dt*14,this.vy*dt*14);
  else this.move(this,dx*speed*dt,dy*speed*dt);
  this.walk+=(Math.min(1,Math.hypot(f,s))-this.walk)*Math.min(1,dt*12);this.steps+=this.walk*dt*10.5;
  this.navig-=dt;if(this.navig<=0){this.navig=.19;this.track()}
  if(control.firing)this.shoot();
  if(this.state!=='run')return;
  for(let u of this.units){
   if(u.dead)continue;
   u.flash=Math.max(0,u.flash-dt);
   if(u.kind<8)this.think(u,ai);
   else if(dst(this,u)<(u.kind===14?1.28:.67))this.collect(u);
  }
  for(let b of this.orbs){
   b.x+=b.dx*ai;b.y+=b.dy*ai;b.life-=ai;
   if(this.wall(b.x,b.y)>=0)b.life=0;
   else if(dst(this,b)<.22+b.size*.46){this.hurtMe(b.dmg,b);b.life=0}
  }
  this.orbs=this.orbs.filter(b=>b.life>0);
  for(let b of this.bits){b.life-=dt;b.x+=b.dx*dt;b.y+=b.dy*dt;b.z+=b.dz*dt;b.dz-=12*dt}
  this.bits=this.bits.filter(b=>b.life>0&&b.z>0);
  if(this.state!=='run')return;
  if(!this.arena&&this.exit&&dst(this,this.exit)<1.08){
   if(this.open)this.state='passed';
   else this.msg(this.rest>0?'Подготовьтесь к волне':this.remaining?'Активируйте узлы':this.left?'Осталось врагов • '+this.left:this.mechanic?'Подойдите к механику':'Нужна ключ-карта',.45)
  }
  const tile=this.map[this.y|0][this.x|0];
  if(tile==='~'||tile==='-'){
   if(this.sky==='garden')return;
   if(!this.burn||this.time>this.burn){this.hurtMe(6);this.burn=this.time+.67;this.msg('Опасная зона',.64)}
  }
 }
}
if(typeof module!=='undefined')module.exports={Sector,sectors,dst,diff,guns,rules};


