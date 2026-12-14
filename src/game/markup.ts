export const MARKUP = String.raw`<div id="gl"></div>

<div id="hud" class="off">
  <div id="low"></div><div id="hurt"></div>
  <div id="cross"><span class="a"></span><span class="b"></span><span class="c"></span><span class="d"></span><span class="dot"></span><div id="hitm"></div></div>
  <div id="top">
    <div class="chip"><small>ВОЛНА</small><b id="wave">1</b></div>
    <div class="chip"><small>ВРАГОВ</small><b id="rem">0</b></div>
    <div class="chip"><small>ОЧКИ</small><b id="score">0</b></div>
    <div class="chip"><small>УБИТО</small><b id="kills">0</b></div>
  </div>
  <div id="bossbar" class="off"><span id="bossname"></span><div><i id="bossfill"></i></div></div>
  <div id="banner"><h2 id="bt"></h2><p id="bs"></p></div>
  <div id="pmsg"></div>
  <div id="memeban"><div id="memeic"></div><h3 id="memet"></h3><p id="memes"></p></div>
  <div id="buffs"></div>
  <div id="petro">📞 ПЕТРОВИЧ ×1 · F</div>
  <div id="strobe"></div>
  <div id="shockbox"><small>ШОК-ВОЛНА · E / ПКМ</small><div><i id="shockfill"></i></div></div>
  <div id="hpbox"><small>ЦЕЛОСТНОСТЬ</small><div id="hpnum">100</div><div id="hpbar"><div id="hpfill"></div></div></div>
  <div id="wbox">
    <div id="slots"></div>
    <div id="wname">—</div>
    <div id="ammo"><span id="mag">0</span><span id="res">/ 0</span></div>
    <div id="reload"></div>
  </div>
  <canvas id="radar" width="176" height="176"></canvas>
  <div id="touch" class="off">
    <div class="tb" id="tbJump" style="right:120px;bottom:150px">ПРЫЖОК</div>
    <div class="tb big" id="tbFire" style="right:24px;bottom:130px">ОГОНЬ</div>
    <div class="tb" id="tbShock" style="right:24px;bottom:236px">ВОЛНА</div>
    <div class="tb" id="tbReload" style="right:130px;bottom:236px">R</div>
    <div class="tb" id="tbPetro" style="right:24px;bottom:340px">ПЕТРОВИЧ</div>
    <div class="tb" id="tbNext" style="right:130px;bottom:320px">ОРУЖ.</div>
  </div>
</div>

<div id="menu" class="overlay">
  <div class="panel">
    <p class="sub">Вырицкая ГЭС · Оборона</p>
    <h1 class="title">ГИДРОШТОРМ</h1>
    <p class="lead">Плотина проснулась: из реки, водосброса и водохранилища поднимаются водные элементали. Локация стала огромной — три уровня: русло реки, берега-террасы и озеро над плотиной. Выбирайте оружие из семи видов, прыгайте по крышам и не дайте воде победить. Бейте в светящееся ядро — урон ×2.</p>
    <div class="grid2">
      <div class="card"><h3>УПРАВЛЕНИЕ</h3>
        <div class="keys">
          <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><span>ходьба</span>
          <span><kbd>Shift</kbd></span><span>бег</span>
          <span><kbd>Пробел</kbd></span><span>прыжок</span>
          <span><kbd>ЛКМ</kbd></span><span>огонь</span>
          <span><kbd>1</kbd>–<kbd>7</kbd> · <kbd>колесо</kbd></span><span>выбор оружия</span>
          <span><kbd>Q</kbd></span><span>прошлое оружие</span>
          <span><kbd>R</kbd></span><span>перезарядка</span>
          <span><kbd>E</kbd> / <kbd>ПКМ</kbd></span><span>шоковая волна</span>
          <span><kbd>F</kbd></span><span>позвать Петровича 📞</span>
          <span><kbd>Esc</kbd></span><span>пауза</span>
        </div>
      </div>
      <div class="card"><h3>АРСЕНАЛ</h3>
        <div class="wl">
          <span><b>1</b> Электроразрядник</span><span><b>5</b> Миниган «Ураган»</span>
          <span><b>2</b> Дробовик «Шквал»</span><span><b>6</b> Тесла-пушка «Гроза»</span>
          <span><b>3</b> Рельсотрон «Гаусс»</span><span><b>7</b> Плазмомёт «Вихрь»</span>
          <span><b>4</b> Ракетомёт «Цунами»</span><span></span>
        </div>
        <h3 style="margin-top:14px">МЕМ-БОНУСЫ</h3>
        <div class="wl" style="grid-template-columns:1fr 1fr;font-size:12px">
          <span>📞 номер Петровича</span><span>🍜 дошик — лечит</span><span>🌯 шаурма +30 HP</span><span>🥓 сало — щит</span>
          <span>🍺 пивасик — урон ×2</span><span>🏎️ тапок в пол</span><span>🐈 кот Барсик — удача</span><span>🌾 гречка — патроны</span>
        </div>
        <p style="margin:8px 0 0;font-size:12px;color:#9fd8e6">Случайные события: обеденный перерыв, аванс, гречневый дождь, штраф от Ростехнадзора, «Поехали!», хардбасс и бомбёжка дяди Васи.</p>
        <h3 style="margin-top:14px">ВРАГИ</h3>
        <div class="wl" style="grid-template-columns:1fr">
          <span style="color:#5fd0ff">● Капля-бегунок — бросается и взрывается</span>
          <span style="color:#3a8dff">● Водный элементаль — стреляет сгустками</span>
          <span style="color:#18d9b6">● Гидро-голем — сокрушительный удар</span>
          <span style="color:#ff4de1">● Повелитель Потока — босс каждой 5-й волны</span>
        </div>
      </div>
    </div>
    <div style="margin-top:22px"><button class="btn" id="btnStart">В БОЙ</button><span class="best" id="bestMenu"></span></div>
  </div>
</div>

<div id="pause" class="overlay off">
  <div class="panel" style="text-align:center">
    <h1 class="title" style="font-size:clamp(36px,7vw,64px)">ПАУЗА</h1>
    <p class="lead" style="margin:14px auto 22px">Кликните, чтобы вернуться в бой.</p>
    <button class="btn" id="btnResume">ПРОДОЛЖИТЬ</button>
  </div>
</div>

<div id="dead" class="overlay off">
  <div class="panel" style="text-align:center">
    <h1 class="title" style="font-size:clamp(36px,7vw,70px);filter:drop-shadow(0 0 18px rgba(255,60,60,.6));background:linear-gradient(180deg,#ffe0e0,#ff5a5a 60%,#a01010);-webkit-background-clip:text;background-clip:text">ПЛОТИНУ ПРОРВАЛО</h1>
    <p class="lead" id="deadInfo" style="margin:14px auto 22px"></p>
    <button class="btn" id="btnAgain">ЕЩЁ РАЗ</button>
  </div>
</div>
`;
