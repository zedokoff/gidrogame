const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Sector, sectors, dst, diff } = require('../game/world.js');

function play(id, moduleName) {
  const level = new Sector(id, id > 6 ? moduleName : '');
  const dt = 1 / 90;
  let workshop = false;
  assert.ok(level.map.every(row => row.length === level.width));
  assert.ok(level.units.every(unit => unit.nav), level.title);
  if (level.lock) assert.equal(level.open, false);

  // Drive the same movement, collision, aiming and combat code as a real player.
  while (level.time < 100 && level.state === 'run') {
    const target = level.enemies().filter(u => level.sees(level, u))
      .sort((a, b) => dst(a, level) - dst(b, level))[0];
    const goal = target || level.guide || level;
    if (level.energy === 100 && target) level.boost();
    assert.ok(goal, 'Нет доступной цели');
    const angle = level.rest > 0 ? 0 : diff(Math.atan2(goal.y - level.y, goal.x - level.x) - level.a);
    const forward = level.rest > 0 ? 0 : Math.abs(angle) > 0.28 ? 0 : !target ? 1 : dst(level, goal) > 5.5 ? 0.6 : 0;
    const side = target && id === 9 ? (Math.cos(level.time * 2) > 0.1 ? 0.95 : -0.95) : 0;
    level.step(dt, {
      forward, side, turn: Math.min(2.35, Math.max(-2.35, angle / dt)),
      firing: Boolean(target) && Math.abs(angle) < 0.043
    });
    if (level.state === 'shop') {
      workshop = true;
      level.perk = moduleName;
      level.state = 'run';
      level.track();
    }
    assert.ok(level.wall(level.x, level.y) < 0, 'Игрок прошёл сквозь стену');
  }
  assert.equal(level.state, id === 9 ? 'won' : 'passed', level.title);
  assert.equal(level.kills, level.total);
  assert.ok(level.hp > 0);
  if (level.lock) assert.ok(level.key);
  if (id === 3 || id === 7) assert.equal(level.remaining, 0);
  if (id === 5) assert.equal(level.wave, 3);
  if (id === 6) assert.ok(workshop);
  if (id === 9) assert.ok(level.boss.dead);
}

for (const perk of ['power', 'shield', 'dash']) {
  test('Все 10 секторов с модулем ' + perk, () => {
    assert.equal(sectors.length, 10);
    const orig = Math.random;
    let seed = 103;
    Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    try {
      for (let i = 0; i < sectors.length; i++) play(i, perk);
    } finally { Math.random = orig; }
  });
}
test('Пауза огня, переключение оружия и поражение', () => {
  const s = new Sector(0);
  s.shoot();
  s.shoot();
  assert.equal(s.ammo[1], 18);
  s.change(0);
  assert.equal(s.weapon, 0);
  s.change(2);
  assert.equal(s.weapon, 0);
  for (let i = 0; i < 5400 && s.state === 'run'; i++)
    s.step(1/90, { forward: 0, turn: 0, side: 0, firing: false });
  assert.equal(s.state, 'dead');
  assert.equal(new Sector(0).hp, 100);
});

const still = { forward: 0, side: 0, turn: 0, firing: false };

test('Бесконечная арена продолжается после третьей волны', () => {
  const s = new Sector(5, '', () => {}, 1, true);
  assert.equal(s.maxGun, 5);
  for (let wave = 1; wave <= 6; wave++) {
    for (const enemy of s.enemies()) s.damage(enemy, 9999);
    assert.ok(s.rest > 0);
    assert.equal(s.open, false);
    for (let frame = 0; frame < 275 && s.wave === wave; frame++) s.step(1 / 90, still);
    assert.equal(s.wave, wave + 1);
    assert.equal(s.left, Math.min(13, 3 + s.wave * 2));
    assert.equal(new Set(s.enemies().map(u => u.x + ',' + u.y)).size, s.left);
  }
});

test('Переключение оружия в обе стороны после каждого открытия', () => {
  for (let id = 0; id < 10; id++) {
    const s = new Sector(id);
    s.change(0);
    s.cycle(-1);
    assert.equal(s.weapon, s.maxGun);
    s.cycle();
    assert.equal(s.weapon, 0);
    s.cycle();
    assert.equal(s.weapon, 1);
  }
});

test('Форсаж экономит патроны, рывок позволяет избежать урона', () => {
  const s = new Sector(0);
  s.energy = 100;
  const ammo = s.ammo[1];
  s.boost();
  s.shoot();
  assert.equal(s.ammo[1], ammo);
  assert.equal(s.drive, 5.5);
  const shield = s.armor;
  s.dashNow();
  s.hurtMe(15);
  assert.equal(s.armor, shield);
  for (let i = 0; i < 32; i++) s.step(1 / 90, still);
  s.hurtMe(15);
  assert.equal(s.armor, shield - 15);
  for (let i = 0; i < 470; i++) s.step(1 / 90, still);
  assert.equal(s.drive, 0);
});

test('У босса меняются фазы, удар по площади можно обойти', () => {
  for (const moving of [true, false]) {
    const s = new Sector(9);
    s.y = 8.5;
    s.damage(s.boss, s.boss.max * .4);
    assert.equal(s.phase, 2);
    s.boss.sequence = 1;
    s.attack(s.boss);
    assert.equal(s.danger.length, 3);
    s.orbs = [];
    s.boss.cd = 5;
    for (let i = 0; i < 105; i++) s.step(1 / 90, { ...still, forward: Number(moving) });
    assert.equal(s.danger.length, 0);
    assert.equal(s.armor === 30, moving);
    s.damage(s.boss, s.boss.max * .4);
    assert.equal(s.phase, 3);
    s.attack(s.boss);
    assert.equal(s.orbs.length, 28);
  }
});
