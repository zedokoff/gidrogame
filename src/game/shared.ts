// Глобальные модификаторы игры (меняются бонусами и мем-событиями)
export const MOD = {
  speed: 1, // скорость игрока
  dmg: 1, // урон по врагам
  fireRate: 1, // скорострельность
  score: 1, // множитель очков
  gravity: 1, // гравитация
  enemySpeed: 1, // скорость врагов
  luck: 1, // шанс выпадения бонусов
  drunk: 0, // «шатает» камеру
  strobe: 0, // стробоскоп
};

export function resetMods() {
  MOD.speed = 1; MOD.dmg = 1; MOD.fireRate = 1; MOD.score = 1; MOD.gravity = 1;
  MOD.enemySpeed = 1; MOD.luck = 1; MOD.drunk = 0; MOD.strobe = 0;
}
