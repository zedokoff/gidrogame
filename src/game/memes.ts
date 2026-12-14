// @ts-nocheck
import * as THREE from 'three';
import { PathAgent } from './nav';
import { MOD, resetMods } from './shared';

const STEP = 0.55;
const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';

/* ───────── Мем-бонусы (подбираемые) ───────── */
const PICKS = {
  phone: { icon: '📞', color: '#ffd84a', w: 2.2, name: 'Номер Петровича', msg: 'Записал номер Петровича! Жми F — он приедет' },
  doshirak: { icon: '🍜', color: '#ff9a3c', w: 3, name: 'Дошик', msg: 'Дошик заварился: лечимся лапшой 5 сек' },
  shaurma: { icon: '🌯', color: '#d6b36a', w: 3, name: 'Шаурма', msg: 'Шаурма от дяди Ашота: +30 здоровья' },
  salo: { icon: '🥓', color: '#ffb3c1', w: 2.4, name: 'Сало', msg: 'Сало — это броня! +50 щита' },
  beer: { icon: '🍺', color: '#ffc928', w: 2, name: 'Пивасик', msg: 'Пивасик! Урон ×2, но ноги не те' },
  priora: { icon: '🏎️', color: '#ff4d4d', w: 2, name: 'Тапок в пол', msg: 'Тапок в пол! Скорость ×1.6' },
  cat: { icon: '🐈', color: '#c8b6ff', w: 1.2, name: 'Кот Барсик', msg: 'Кот Барсик одобряет: бонусов станет больше' },
  grechka: { icon: '🌾', color: '#e0b060', w: 2.4, name: 'Гречка', msg: 'Гречка по акции: боезапас и +10 здоровья' },
};
const PICK_KEYS = Object.keys(PICKS);
const pickKind = (exclude) => {
  const keys = PICK_KEYS.filter((k) => k !== exclude);
  let tot = 0; for (const k of keys) tot += PICKS[k].w;
  let r = Math.random() * tot;
  for (const k of keys) { r -= PICKS[k].w; if (r <= 0) return k; }
  return keys[0];
};

/* ───────── Мем-события ───────── */
const EVENTS = [
  { id: 'lunch', w: 2, icon: '🥟', title: 'ОБЕДЕННЫЙ ПЕРЕРЫВ', sub: 'Всё встало. Даже гидра хочет кушать. Врагов почти не видно в движении!' },
  { id: 'avans', w: 2, icon: '💸', title: 'АВАНС ПРИШЁЛ', sub: 'Очки ×2 на 20 секунд. Жена не должна узнать.' },
  { id: 'rain', w: 2.4, icon: '🌾', title: 'ГРЕЧНЕВЫЙ ДОЖДЬ', sub: 'С неба падают бонусы. Как в 2020-м, только по-хорошему.' },
  { id: 'fine', w: 1.6, icon: '📋', title: 'РОСТЕХНАДЗОР: ШТРАФ', sub: 'Все враги получают предписание: −35% здоровья.' },
  { id: 'gagarin', w: 2, icon: '🚀', title: 'ПОЕХАЛИ!', sub: 'Гагарин одобряет: гравитация почти отключена.' },
  { id: 'hardbass', w: 2, icon: '🔊', title: 'ХАРДБАСС', sub: 'Скорострельность ×1.5, но враги тоже пляшут быстрее.' },
  { id: 'bomb', w: 2, icon: '✈️', title: 'КОВРОВАЯ БОМБАРДИРОВКА', sub: 'Дядя Вася на кукурузнике: «Я по цели!» Следите за красными кругами.' },
  { id: 'petro', w: 1, icon: '🧰', title: 'ПЕТРОВИЧ ПРИШЁЛ САМ', sub: 'Услышал, что где-то течёт.' },
];

const QUOTES = ['Щас починим!', 'Где течёт?', 'Так, тут перекур нужен', 'Ключ на 19 не видел?', 'Это не баг, это фича', 'Опять эта вода…', 'Работаем, братцы!', 'Я тридцать лет на ГЭС!', 'Бонк!', 'Не учи отца ключ крутить', 'Вот зачем я вышел в смену…'];
const KILL_QUOTES = ['Готово, принимай работу', 'Заварил — не течёт', 'Гарантия — до пятницы', 'Следующий!'];

/* ───────── Картинки-эмодзи для спрайтов ───────── */
const texCache = new Map();
function emojiTexture(icon, color) {
  const key = icon + color;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, color + 'cc'); g.addColorStop(0.55, color + '55'); g.addColorStop(1, color + '00');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  x.font = '66px ' + EMOJI_FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(icon, 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t); return t;
}
function textTexture(text, color = '#ffffff', bg = 'rgba(10,30,40,.78)', w = 512, h = 96, size = 40) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = bg; const r = 22;
  x.beginPath(); x.moveTo(r, 4); x.arcTo(w - 4, 4, w - 4, h - 4, r); x.arcTo(w - 4, h - 4, 4, h - 4, r); x.arcTo(4, h - 4, 4, 4, r); x.arcTo(4, 4, w - 4, 4, r); x.fill();
  x.font = '800 ' + size + 'px "Exo 2", "Segoe UI", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = color;
  x.fillText(text, w / 2, h / 2 + 2, w - 30);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/* ───────── Петрович ───────── */
class Petrovich {
  constructor(mem, x, z, y) {
    this.mem = mem; const g = (this.g = mem.g);
    this.group = new THREE.Group(); this.group.position.set(x, y, z);
    this.pos = this.group.position; this.agent = new PathAgent();
    this.life = 34; this.t = 0; this.state = 'arrive'; this.stateT = 0;
    this.vx = 0; this.vz = 0; this.mv = 0; this.swing = -1; this.atkCd = 0.4; this.target = null; this.tgtT = 0;
    this.direct = false; this.dirT = 0; this.quoteT = 2; this.healAcc = 0;
    const M = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.75, flatShading: true }, o || {}));
    const overall = M(0x2f5fa8), vest = M(0xff8a14, { emissive: 0x401800, emissiveIntensity: 0.4 }), hat = M(0xffd21f, { roughness: 0.4 }), skin = M(0xe0a37a), boot = M(0x3a2f28), stache = M(0x3a2a1c), steel = M(0xaab2b8, { metalness: 0.8, roughness: 0.3 }), refl = new THREE.MeshBasicMaterial({ color: 0xeaffb0 });
    const box = (m, w, h, d, x, y, z, parent = this.group) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; parent.add(b); return b; };
    this.legs = [];
    for (const s of [-1, 1]) {
      const hip = new THREE.Group(); hip.position.set(s * 0.14, 0.88, 0); this.group.add(hip);
      box(overall, 0.2, 0.62, 0.22, 0, -0.32, 0, hip); box(boot, 0.23, 0.18, 0.34, 0, -0.78, 0.05, hip);
      this.legs.push(hip);
    }
    box(overall, 0.52, 0.5, 0.3, 0, 1.12, 0);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), vest); belly.scale.set(1.05, 0.9, 0.85); belly.position.set(0, 1.1, 0.07); belly.castShadow = true; this.group.add(belly);
    box(vest, 0.56, 0.3, 0.33, 0, 1.38, 0);
    box(refl, 0.58, 0.04, 0.35, 0, 1.3, 0); box(refl, 0.58, 0.04, 0.35, 0, 1.0, 0.05);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), skin); head.position.set(0, 1.72, 0); head.castShadow = true; this.group.add(head);
    box(stache, 0.2, 0.04, 0.05, 0, 1.68, 0.16);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hat); dome.position.set(0, 1.76, 0); dome.castShadow = true; this.group.add(dome);
    box(hat, 0.38, 0.03, 0.14, 0, 1.76, 0.2);
    this.arms = [];
    for (const s of [-1, 1]) {
      const sh = new THREE.Group(); sh.position.set(s * 0.36, 1.5, 0); this.group.add(sh);
      box(vest, 0.15, 0.36, 0.15, 0, -0.18, 0, sh); box(overall, 0.13, 0.3, 0.13, 0, -0.5, 0, sh); box(skin, 0.12, 0.1, 0.12, 0, -0.7, 0, sh);
      this.arms.push(sh);
    }
    // разводной ключ в правой руке
    const wr = new THREE.Group(); wr.position.set(0, -0.72, 0.1); this.arms[1].add(wr);
    box(steel, 0.06, 0.62, 0.05, 0, -0.1, 0.2, wr); box(steel, 0.2, 0.16, 0.05, 0, 0.26, 0.2, wr);
    this.bubble = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    this.bubble.scale.set(3.4, 0.64, 1); this.bubble.position.set(0, 2.5, 0); this.bubble.visible = false; this.group.add(this.bubble);
    this.bubbleT = 0; this.group.scale.setScalar(0.01);
    g.scene.add(this.group);
    this.say('Алло, я тут. Где течёт?', 2.6);
  }
  say(text, dur = 2.2) {
    const m = this.bubble.material; if (m.map) m.map.dispose();
    m.map = textTexture(text, '#fff7c2', 'rgba(60,30,0,.82)', 512, 96, 38); m.needsUpdate = true;
    this.bubble.visible = true; this.bubbleT = dur;
  }
  move(dt, tx, tz, ty, stop, speed) {
    const g = this.g, nav = g.nav, pos = this.pos, d = Math.hypot(tx - pos.x, tz - pos.z);
    let dir = null;
    if (d > stop) {
      this.dirT -= dt;
      if (this.dirT <= 0) {
        this.dirT = 0.2;
        const yy = nav.walkLine(pos.x, pos.z, pos.y, tx, tz, 0, true);
        this.direct = d < 14 && yy > -Infinity && Math.abs(yy - ty) < 1.2;
      }
      if (this.direct) dir = { x: (tx - pos.x) / d, z: (tz - pos.z) / d };
      else {
        this.agent.tick(dt);
        if (this.agent.needs(tx, tz)) this.agent.request(nav, pos, tx, ty, tz, 0);
        dir = this.agent.steer(nav, pos, 0, dt) || (d < 4 ? { x: (tx - pos.x) / d, z: (tz - pos.z) / d } : null);
      }
    }
    const k = Math.min(1, dt * 9), tvx = dir ? dir.x * speed : 0, tvz = dir ? dir.z * speed : 0;
    this.vx += (tvx - this.vx) * k; this.vz += (tvz - this.vz) * k;
    const col = g.world.col;
    col.moveCircle(pos, this.vx * dt, this.vz * dt, 0.4, 1.8, pos.y + STEP);
    const gy = col.groundAt(pos.x, pos.z, pos.y + STEP, 0.05);
    pos.y += Math.max(-14 * dt, Math.min(6 * dt, gy - pos.y));
    this.mv = Math.hypot(this.vx, this.vz) / speed;
    if (dir && d > 0.3) this.group.rotation.y += angDiff(this.group.rotation.y, Math.atan2(tx - pos.x, tz - pos.z)) * Math.min(1, dt * 10);
  }
  update(dt) {
    const g = this.g, p = g.p, pos = this.pos;
    this.t += dt; this.stateT += dt;
    if (this.bubbleT > 0) { this.bubbleT -= dt; if (this.bubbleT <= 0) this.bubble.visible = false; }
    if (this.state === 'arrive') {
      this.group.scale.setScalar(Math.min(1, 0.01 + this.stateT / 0.5));
      if (this.stateT >= 0.5) { this.state = 'active'; this.stateT = 0; }
    } else if (this.state === 'leave') {
      this.group.scale.setScalar(Math.max(0.01, 1 - this.stateT / 0.6));
      if (this.stateT >= 0.6) return false;
    } else {
      this.life -= dt;
      if (this.life <= 0) { this.state = 'leave'; this.stateT = 0; this.say('Всё, у меня обед. Дальше сами!', 2); g.splash(pos.x, pos.y, pos.z, 16, 4); this.mem.toast('🧰 Петрович ушёл на обед'); }
      this.quoteT -= dt; if (this.quoteT <= 0 && this.bubbleT <= 0) { this.say(pick(QUOTES), 2.2); this.quoteT = rand(5, 9); }
      // цель: враг, ближайший к Петровичу и игроку
      this.tgtT -= dt;
      if (this.tgtT <= 0 || !this.target || this.target.state === 'dying') {
        this.tgtT = 0.5; let best = null, bs = 1e9;
        for (const e of g.enemies) {
          if (e.state === 'dying' || e.state === 'spawning') continue;
          const s = Math.hypot(e.group.position.x - pos.x, e.group.position.z - pos.z) + 0.5 * Math.hypot(e.group.position.x - p.x, e.group.position.z - p.z) + Math.abs(e.group.position.y - pos.y) * 2;
          if (s < bs) { bs = s; best = e; }
        }
        this.target = bs < 70 ? best : null;
      }
      const e = this.target;
      this.atkCd -= dt;
      if (e) {
        const ep = e.group.position, d = Math.hypot(ep.x - pos.x, ep.z - pos.z), reach = 1.5 + e.def.radius;
        this.move(dt, ep.x, ep.z, ep.y, reach - 0.4, 7.6);
        if (d < reach + 0.5 && Math.abs(ep.y - pos.y) < 2.6 && this.atkCd <= 0 && this.swing < 0) { this.swing = 0; this.atkCd = 0.8; this.hit = false; }
      } else {
        this.move(dt, p.x, p.z, p.y, 3.2, 7);
      }
      if (this.swing >= 0) {
        this.swing += dt;
        if (!this.hit && this.swing > 0.18) { this.hit = true; this.smash(); }
        if (this.swing > 0.45) this.swing = -1;
      }
      // сварка и забота: лечит рядом
      if (Math.hypot(p.x - pos.x, p.z - pos.z) < 7 && g.hp < g.maxHp) { this.healAcc += dt * 3; if (this.healAcc >= 1) { g.hp = Math.min(g.maxHp, g.hp + Math.floor(this.healAcc)); this.healAcc %= 1; } }
    }
    // анимация
    const mv = this.mv, ph = this.t * 12;
    this.legs[0].rotation.x = Math.sin(ph) * 0.8 * mv; this.legs[1].rotation.x = -Math.sin(ph) * 0.8 * mv;
    this.arms[0].rotation.x = -Math.sin(ph) * 0.6 * mv;
    if (this.swing >= 0) { const f = this.swing / 0.45; this.arms[1].rotation.x = f < 0.4 ? -2.6 * (f / 0.4) : -2.6 + 3.4 * Math.min(1, (f - 0.4) / 0.2); }
    else this.arms[1].rotation.x = Math.sin(ph) * 0.6 * mv - 0.3;
    this.group.position.y += Math.abs(Math.sin(ph)) * 0.0 * mv;
    return true;
  }
  smash() {
    const g = this.g, pos = this.pos, yaw = this.group.rotation.y;
    const cx = pos.x + Math.sin(yaw) * 1.3, cz = pos.z + Math.cos(yaw) * 1.3;
    g.sfx.bonk();
    g.sparks.burst(cx, pos.y + 1.0, cz, 18, 7, 0.4, 0.25, 0xfff1a0);
    g.splash(cx, pos.y, cz, 14, 5);
    this.mem.floatText(cx, pos.y + 1.6, cz, pick(['БОНК!', 'БДЫЩ!', 'ТРЕНЬ!']), '#ffe45a');
    for (const e of g.enemies.slice()) {
      if (e.state === 'dying' || e.state === 'spawning') continue;
      const ep = e.group.position, d = Math.hypot(ep.x - cx, ep.z - cz) - e.def.radius;
      if (d > 2.4 || Math.abs(ep.y - pos.y) > 3) continue;
      const killed = e.damage(e.kind === 'boss' ? 70 : 95);
      const dd = Math.hypot(ep.x - pos.x, ep.z - pos.z) || 1, push = e.kind === 'golem' ? 5 : e.kind === 'boss' ? 1.5 : 12;
      e.kbx += ((ep.x - pos.x) / dd) * push; e.kbz += ((ep.z - pos.z) / dd) * push;
      if (killed) { g.killEnemy(e); if (Math.random() < 0.5) this.say(pick(KILL_QUOTES), 2); }
    }
    g.shake = Math.max(g.shake, 0.2);
  }
  dispose() {
    this.g.scene.remove(this.group);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o !== this.bubble) o.material.dispose(); });
    if (this.bubble.material.map) this.bubble.material.map.dispose(); this.bubble.material.dispose();
  }
}
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

/* ───────── Менеджер мемов ───────── */
export class Memes {
  constructor(g, weapons) {
    this.g = g; this.weapons = weapons;
    this.fx = {}; this.pickups = []; this.floats = []; this.bombs = []; this.bombSched = null;
    this.petro = null; this.pending = null; this.charges = 1; this.shield = 0; this.regen = 0;
    this.evT = 25; this.lastEvent = ''; this.hudT = 0; this.beatT = 0; this.hue = 0;
    this.banT = 0;
  }
  reset() {
    for (const p of this.pickups) { this.g.scene.remove(p.sprite); p.sprite.material.dispose(); }
    for (const f of this.floats) { this.g.scene.remove(f.sprite); f.sprite.material.map.dispose(); f.sprite.material.dispose(); }
    for (const b of this.bombs) { this.g.scene.remove(b.ring); b.ring.geometry.dispose(); b.ring.material.dispose(); }
    if (this.petro) { this.petro.dispose(); this.petro = null; }
    this.pickups = []; this.floats = []; this.bombs = []; this.bombSched = null; this.pending = null;
    this.fx = {}; this.charges = 1; this.shield = 0; this.regen = 0; this.evT = 25; this.lastEvent = '';
    resetMods(); this.renderHud(true);
    const s = $('strobe'); if (s) s.style.opacity = 0;
  }

  /* — эффекты — */
  addFx(id, dur, icon, name) { this.fx[id] = { t: dur, dur, icon, name }; }
  computeMods() {
    resetMods(); const f = this.fx;
    if (f.beer) { MOD.dmg *= 2; MOD.drunk = Math.min(1, f.beer.t / 2); }
    if (f.priora) MOD.speed *= 1.6;
    if (f.avans) MOD.score *= 2;
    if (f.gagarin) MOD.gravity *= 0.33;
    if (f.cat) MOD.luck *= 3;
    if (f.hardbass) { MOD.fireRate *= 1.5; MOD.enemySpeed *= 1.2; MOD.strobe = 1; }
    if (f.lunch) MOD.enemySpeed *= 0.12;
  }
  absorb(n) {
    if (this.shield <= 0) return n;
    const take = Math.min(this.shield, n); this.shield -= take;
    if (this.shield <= 0) this.g.say('Сало кончилось…');
    return n - take;
  }

  /* — всплывающий текст и подсказки — */
  floatText(x, y, z, text, color = '#fff') {
    const tex = textTexture(text, color, 'rgba(0,0,0,0.0)', 256, 64, 44);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    sp.scale.set(2.4, 0.6, 1); sp.position.set(x, y, z); sp.renderOrder = 20; this.g.scene.add(sp);
    this.floats.push({ sprite: sp, t: 0 });
  }
  toast(text) { this.g.say(text); }
  banner(icon, title, sub) {
    const b = $('memeban'); if (!b) return;
    $('memeic').textContent = icon; $('memet').textContent = title; $('memes').textContent = sub;
    b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
  }

  /* — бонусы на карте — */
  spawnPickup(x, z, kind, sky = false) {
    const g = this.g, def = PICKS[kind];
    const gy = g.world.col.groundAt(x, z, g.p.y + 2.8, 0.1);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(def.icon, def.color), transparent: true, depthWrite: false }));
    sp.scale.setScalar(1.5); sp.renderOrder = 15;
    const baseY = gy + 0.95; sp.position.set(x, sky ? baseY + 14 : baseY, z); g.scene.add(sp);
    this.pickups.push({ sprite: sp, kind, life: 32, baseY, t: Math.random() * 6, vy: 0, falling: sky });
  }
  rollDrop(e) {
    const base = e.kind === 'drop' ? 0.05 : e.kind === 'elemental' ? 0.1 : e.kind === 'golem' ? 0.35 : 1;
    const pos = e.group.position;
    if (e.kind === 'boss') {
      if (this.charges < 3) this.spawnPickup(pos.x, pos.z + 1.5, 'phone');
      this.spawnPickup(pos.x - 1.8, pos.z, pickKind('phone')); this.spawnPickup(pos.x + 1.8, pos.z, pickKind('phone'));
      return;
    }
    if (Math.random() < base * MOD.luck) {
      let k = pickKind(); if (k === 'phone' && this.charges >= 3) k = pickKind('phone');
      this.spawnPickup(pos.x + rand(-0.6, 0.6), pos.z + rand(-0.6, 0.6), k);
    }
  }
  collect(pk) {
    const g = this.g, def = PICKS[pk.kind];
    switch (pk.kind) {
      case 'phone': if (this.charges >= 3) { g.say('Номеров Петровича уже хватает (макс. 3)'); return false; } this.charges++; break;
      case 'doshirak': this.regen = 5; this.addFx('doshirak', 5, def.icon, def.name); break;
      case 'shaurma': if (g.hp >= g.maxHp) { g.say('Здоровье полное — шаурму прибережём'); return false; } g.hp = Math.min(g.maxHp, g.hp + 30); break;
      case 'salo': this.shield = Math.min(100, this.shield + 50); break;
      case 'beer': this.addFx('beer', 15, def.icon, def.name); break;
      case 'priora': this.addFx('priora', 12, def.icon, def.name); break;
      case 'cat': this.addFx('cat', 25, def.icon, def.name); break;
      case 'grechka':
        g.ws.forEach((s, j) => { s.res = Math.min(this.weapons[j].max, s.res + Math.ceil(this.weapons[j].max * 0.45)); });
        g.hp = Math.min(g.maxHp, g.hp + 10); break;
    }
    g.say(def.msg); g.sfx.meme();
    this.floatText(pk.sprite.position.x, pk.sprite.position.y + 0.8, pk.sprite.position.z, def.name, def.color);
    return true;
  }

  /* — Петрович — */
  callPetrovich() {
    const g = this.g;
    if (g.phase !== 'playing') return;
    if (this.petro || this.pending) { g.say('Петрович уже в деле — не отвлекай человека'); return; }
    if (this.charges <= 0) { g.say('Нет номера Петровича. Ищи бонус 📞'); g.sfx.empty(); return; }
    this.charges--; this.pending = { t: 3.2, said: 0 };
    g.say('📞 Алло, Петрович? У нас тут вода…'); g.sfx.ring();
  }
  summonPetrovich(auto) {
    const g = this.g, p = g.p, col = g.world.col;
    let x = p.x, z = p.z + 1, y = p.y;
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * 6.28, d = 2.5 + Math.random() * 2.5, cx = p.x + Math.cos(a) * d, cz = p.z + Math.sin(a) * d, gy = col.groundAt(cx, cz, p.y + 0.8, 0.05);
      if (Math.abs(gy - p.y) < 0.8 && g.nav.walkable(cx, cz, gy, 0, true)) { x = cx; z = cz; y = gy; break; }
    }
    this.petro = new Petrovich(this, x, z, y);
    g.splash(x, y, z, 30, 5); g.sfx.horn();
    this.banner('🧰', 'ПЕТРОВИЧ НА ОБЪЕКТЕ', auto ? 'Сам пришёл. С разводным ключом и своим мнением.' : '«Ну чё, где течёт?» Бьёт ключом и чинит вас рядом.');
  }

  /* — события — */
  startEvent(ev) {
    const g = this.g; this.lastEvent = ev.id;
    this.banner(ev.icon, ev.title, ev.sub); g.sfx.meme();
    switch (ev.id) {
      case 'lunch': this.addFx('lunch', 9, '🥟', 'Обед'); break;
      case 'avans': this.addFx('avans', 20, '💸', 'Аванс ×2'); break;
      case 'gagarin': this.addFx('gagarin', 18, '🚀', 'Невесомость'); break;
      case 'hardbass': this.addFx('hardbass', 16, '🔊', 'Хардбасс'); this.beatT = 0; g.sfx.horn(); break;
      case 'rain': {
        let n = 0;
        for (let i = 0; i < 40 && n < 7; i++) {
          const a = Math.random() * 6.28, d = 3 + Math.random() * 9, x = g.p.x + Math.cos(a) * d, z = g.p.z + Math.sin(a) * d, gy = g.world.col.groundAt(x, z, g.p.y + 2.8, 0.1);
          if (Math.abs(gy - g.p.y) < 3 && g.nav.walkable(x, z, gy, 0, true)) {
            let k = n === 0 ? 'grechka' : pickKind(); if (k === 'phone' && (this.charges >= 3 || Math.random() < 0.5)) k = pickKind('phone');
            this.spawnPickup(x, z, k, true); n++;
          }
        }
        break;
      }
      case 'fine':
        for (const e of g.enemies.slice()) {
          if (e.state === 'dying') continue;
          e.hp -= e.maxHp * (e.kind === 'boss' ? 0.15 : 0.35); e.flash = 1;
          this.floatText(e.group.position.x, e.group.position.y + e.def.height + 0.6, e.group.position.z, 'ШТРАФ', '#ff6a6a');
          if (e.hp <= 0) g.killEnemy(e);
        }
        break;
      case 'bomb': this.bombSched = { left: 12, t: 0.6 }; g.sfx.plane(); break;
      case 'petro': if (!this.petro && !this.pending) this.summonPetrovich(true); break;
    }
  }
  pickEvent() {
    const list = EVENTS.filter((e) => e.id !== this.lastEvent && !(e.id === 'petro' && (this.petro || this.pending)) && !this.fx[e.id]);
    let tot = 0; for (const e of list) tot += e.w; let r = Math.random() * tot;
    for (const e of list) { r -= e.w; if (r <= 0) return e; }
    return list[0];
  }
  spawnBomb(x, z) {
    const g = this.g, gy = g.world.col.groundAt(x, z, g.p.y + 3.5, 0.1);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 40), new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, gy + 0.12, z); ring.scale.setScalar(6); g.scene.add(ring);
    this.bombs.push({ x, z, y: gy, t: 0, ring });
  }

  /* — главный апдейт — */
  update(dt) {
    const g = this.g, p = g.p;
    // таймеры эффектов
    for (const id of Object.keys(this.fx)) { this.fx[id].t -= dt; if (this.fx[id].t <= 0) delete this.fx[id]; }
    if (this.regen > 0) { this.regen -= dt; g.hp = Math.min(g.maxHp, g.hp + 10 * dt); }
    this.computeMods();
    if (this.fx.lunch) for (const e of g.enemies) { e.attackCd += dt * 0.95; e.shootCd += dt * 0.95; }
    // ритм хардбасса
    const st = $('strobe');
    if (this.fx.hardbass) {
      this.beatT -= dt;
      if (this.beatT <= 0) { this.beatT = 0.46; this.hue = (this.hue + 47) % 360; g.sfx.kick(); if (st) { st.style.background = 'hsl(' + this.hue + ' 100% 55%)'; st.style.opacity = 0.28; } g.shake = Math.max(g.shake, 0.12); }
      if (st) st.style.opacity = Math.max(0, Number(st.style.opacity) - dt * 0.5);
    } else if (st && Number(st.style.opacity) > 0) st.style.opacity = Math.max(0, Number(st.style.opacity) - dt * 0.8);
    // авто-события
    if (g.waveState === 'spawning' || g.waveState === 'fighting') {
      this.evT -= dt;
      if (this.evT <= 0) { this.evT = 26 + Math.random() * 20; const ev = this.pickEvent(); if (ev) this.startEvent(ev); }
    }
    // бомбардировка
    if (this.bombSched) {
      const s = this.bombSched; s.t -= dt;
      if (s.t <= 0 && s.left > 0) {
        s.left--; s.t = 0.4;
        const alive = g.enemies.filter((e) => e.state === 'alive');
        if (alive.length && Math.random() < 0.75) { const e = pick(alive); this.spawnBomb(e.group.position.x + rand(-1, 1), e.group.position.z + rand(-1, 1)); }
        else { const a = Math.random() * 6.28, d = 6 + Math.random() * 12; this.spawnBomb(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d); }
      }
      if (s.left <= 0) this.bombSched = null;
    }
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i]; b.t += dt;
      b.ring.material.opacity = 0.35 + 0.45 * Math.abs(Math.sin(b.t * 14));
      b.ring.scale.setScalar(6.5 - Math.min(1, b.t / 1.2) * 0.5);
      if (b.t >= 1.2) {
        g.explode(b.x, b.y + 0.6, b.z, 6.5, 210, null, true);
        this.floatText(b.x, b.y + 2.5, b.z, 'БАБАХ!', '#ff9a3c');
        g.scene.remove(b.ring); b.ring.geometry.dispose(); b.ring.material.dispose(); this.bombs.splice(i, 1);
      }
    }
    // Петрович
    if (this.pending) {
      this.pending.t -= dt;
      const t = this.pending.t;
      if (this.pending.said === 0 && t < 2) { this.pending.said = 1; g.say('— Да щас, перекурю только и выезжаю…'); }
      if (this.pending.said === 1 && t < 0.9) { this.pending.said = 2; g.say('— Бегу, бегу! Ключ только найду'); }
      if (t <= 0) { this.pending = null; this.summonPetrovich(false); }
    }
    if (this.petro && !this.petro.update(dt)) { this.petro.dispose(); this.petro = null; }
    // подбираемые бонусы
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i]; pk.life -= dt; pk.t += dt;
      const sp = pk.sprite;
      if (pk.falling) { pk.vy -= 22 * dt; sp.position.y += pk.vy * dt; if (sp.position.y <= pk.baseY) { sp.position.y = pk.baseY; pk.falling = false; g.splash(sp.position.x, pk.baseY - 0.9, sp.position.z, 8, 2.5); } }
      else sp.position.y = pk.baseY + Math.sin(pk.t * 3) * 0.14;
      const sc = 1.5 + Math.sin(pk.t * 5) * 0.08; sp.scale.set(sc, sc, 1);
      if (pk.life < 5) sp.visible = Math.sin(pk.life * 14) > -0.3;
      if (!pk.falling && Math.hypot(sp.position.x - p.x, sp.position.z - p.z) < 1.7 && Math.abs(pk.baseY - 0.95 - p.y) < 2.4) { if (this.collect(pk)) pk.life = 0; }
      if (pk.life <= 0) { g.scene.remove(sp); sp.material.dispose(); this.pickups.splice(i, 1); }
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i]; f.t += dt; f.sprite.position.y += dt * 1.1; f.sprite.material.opacity = Math.max(0, 1 - f.t / 1.4);
      if (f.t > 1.4) { g.scene.remove(f.sprite); f.sprite.material.map.dispose(); f.sprite.material.dispose(); this.floats.splice(i, 1); }
    }
    this.hudT -= dt; if (this.hudT <= 0) { this.hudT = 0.2; this.renderHud(); }
  }

  renderHud(force) {
    const buffs = $('buffs'), pe = $('petro');
    if (!buffs) return;
    let html = '';
    for (const id of Object.keys(this.fx)) { const f = this.fx[id]; html += '<div class="buff"><i>' + f.icon + '</i><span>' + f.name + '</span><b>' + Math.ceil(f.t) + 'с</b></div>'; }
    if (this.shield > 0) html += '<div class="buff"><i>🥓</i><span>Щит сала</span><b>' + Math.ceil(this.shield) + '</b></div>';
    if (this.pending) html += '<div class="buff"><i>📞</i><span>Петрович едет…</span><b>' + Math.max(0, Math.ceil(this.pending.t)) + 'с</b></div>';
    if (this.petro) html += '<div class="buff gold"><i>🧰</i><span>Петрович</span><b>' + Math.max(0, Math.ceil(this.petro.life)) + 'с</b></div>';
    if (force || buffs._h !== html) { buffs._h = html; buffs.innerHTML = html; }
    const txt = '📞 ПЕТРОВИЧ ×' + this.charges + ' · F';
    if (pe._t !== txt) { pe._t = txt; pe.textContent = txt; }
    pe.classList.toggle('dim', this.charges <= 0 || !!this.petro || !!this.pending);
  }
}
