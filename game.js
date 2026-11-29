"use strict";

/* ---------- Telegram ---------- */
const tg = window.Telegram?.WebApp;
const inTelegram = !!(tg && tg.initData); // true только внутри Telegram

if (tg) {
  tg.ready();   // сообщаем, что игра загрузилась
  tg.expand();  // раскрываем на весь экран
  try { tg.disableVerticalSwipes(); } catch (e) {}  // свайп вниз не закрывает игру
  try {
    tg.setHeaderColor("#1a1a2e");
    tg.setBackgroundColor("#1a1a2e");
  } catch (e) {}
}

function haptic(kind) {
  try {
    if (kind === "error") tg.HapticFeedback.notificationOccurred("error");
    else if (kind === "success") tg.HapticFeedback.notificationOccurred("success");
    else tg.HapticFeedback.impactOccurred("light");
  } catch (e) {}
}

/* ---------- Сохранение прогресса ---------- */
function saveProgress() {
  const value = String(levelIndex);
  if (inTelegram && tg.CloudStorage) tg.CloudStorage.setItem("level", value);
  else localStorage.setItem("level", value);
}

function loadProgress(callback) {
  if (inTelegram && tg.CloudStorage) {
    tg.CloudStorage.getItem("level", (err, val) => callback(err ? 0 : parseInt(val, 10)));
  } else {
    callback(parseInt(localStorage.getItem("level"), 10));
  }
}

/* ---------- Графика ---------- */
const T = 16; // размер клетки в пикселях холста
const P = 2;  // размер «пикселя» спрайта (8x8 * 2 = 16)

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const levelEl = document.getElementById("level");
const keyEl = document.getElementById("key");
const movesEl = document.getElementById("moves");
const overlay = document.getElementById("overlay");
const overlayText = document.getElementById("overlayText");
const overlayBtn = document.getElementById("overlayBtn");

const PALETTE = {
  h: "#5b6ee1", s: "#f4c99b", e: "#222034", b: "#3f3f74",
  r: "#d95763", w: "#ffffff", y: "#fbf236",
  d: "#8f563b", g: "#99e550", "0": "#0b0b14",
  W: "#595652", L: "#3f3d3a",
};

// Спрайты 8x8: каждая буква — цвет из PALETTE, "." — прозрачно
const SPRITES = {
  player: [
    "..hhhh..",
    ".hhhhhh.",
    ".ssssss.",
    ".sesses.",
    ".ssssss.",
    "..bbbb..",
    ".bbbbbb.",
    "..b..b..",
  ],
  enemy: [
    "..rrrr..",
    ".rrrrrr.",
    "rrwrrwrr",
    "rrerrerr",
    "rrrrrrrr",
    "rrrwwrrr",
    ".rrrrrr.",
    "..r..r..",
  ],
  key: [
    "..yyyy..",
    ".y....y.",
    ".y....y.",
    "..yyyy..",
    "...yy...",
    "...yyy..",
    "...yy...",
    "...yyy..",
  ],
  doorLocked: [
    "..dddd..",
    ".dddddd.",
    "dddddddd",
    "dddyyddd",
    "dddyyddd",
    "dddddddd",
    "dddddddd",
    "dddddddd",
  ],
  doorOpen: [
    "..dddd..",
    ".d0000d.",
    "d000000d",
    "d00gg00d",
    "d00gg00d",
    "d000000d",
    "d000000d",
    "d000000d",
  ],
  wall: [
    "LLLLLLLL",
    "WWWLWWWW",
    "WWWLWWWW",
    "LLLLLLLL",
    "WWWWWLWW",
    "WWWWWLWW",
    "LLLLLLLL",
    "WWWLWWWW",
  ],
};

function drawSprite(sprite, tx, ty) {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const ch = sprite[r][c];
      if (ch === ".") continue;
      ctx.fillStyle = PALETTE[ch];
      ctx.fillRect(tx * T + c * P, ty * T + r * P, P, P);
    }
  }
}

function draw() {
  const s = state;

  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      if (s.walls[y][x]) {
        drawSprite(SPRITES.wall, x, y);
      } else {
        ctx.fillStyle = "#2b2a3f";
        ctx.fillRect(x * T, y * T, T, T);
        if ((x * 7 + y * 3) % 5 === 0) {
          ctx.fillStyle = "#34334d";
          ctx.fillRect(x * T + 6, y * T + 6, 2, 2);
        }
      }
    }
  }

  drawSprite(s.hasKey ? SPRITES.doorOpen : SPRITES.doorLocked, s.door.x, s.door.y);
  if (s.key) drawSprite(SPRITES.key, s.key.x, s.key.y);
  s.enemies.forEach(e => drawSprite(SPRITES.enemy, e.x, e.y));
  drawSprite(SPRITES.player, s.player.x, s.player.y);

  if (s.dead) {
    ctx.fillStyle = "rgba(217, 87, 99, 0.45)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
}

// Масштабируем холст ЦЕЛЫМ числом раз, чтобы пиксели были ровными
function fit() {
  const maxW = window.innerWidth - 32;
  const maxH = window.innerHeight - 220; // место под HUD и кнопки
  const scale = Math.max(1, Math.floor(Math.min(maxW / canvas.width, maxH / canvas.height)));
  canvas.style.width = canvas.width * scale + "px";
  canvas.style.height = canvas.height * scale + "px";
}

function updateHud() {
  levelEl.textContent = `Уровень ${levelIndex + 1}/${LEVELS.length}`;
  keyEl.textContent = state.hasKey ? "🔑 есть" : "🔑 нет";
  movesEl.textContent = `Ходы: ${state.moves}`;
}

/* ---------- Логика ---------- */
let levelIndex = 0;
let state = null;

function loadLevel(i) {
  const map = LEVELS[i];
  const s = {
    w: map[0].length, h: map.length,
    walls: [], player: null, door: null, key: null,
    enemies: [], hasKey: false, moves: 0, busy: false, dead: false,
  };

  for (let y = 0; y < s.h; y++) {
    s.walls[y] = [];
    for (let x = 0; x < s.w; x++) {
      const ch = map[y][x];
      s.walls[y][x] = ch === "#";
      if (ch === "@") s.player = { x, y };
      if (ch === "K") s.key = { x, y };
      if (ch === "D") s.door = { x, y };
      if (ch === "E") s.enemies.push({ x, y, px: x, py: y, dir: 1 });
    }
  }

  state = s;
  canvas.width = s.w * T;   // смена размера сбрасывает настройки контекста
  canvas.height = s.h * T;
  ctx.imageSmoothingEnabled = false;
  overlay.classList.remove("show");
  fit();
  updateHud();
  draw();
}

function isWall(x, y) {
  return x < 0 || y < 0 || x >= state.w || y >= state.h || state.walls[y][x];
}

// Для врага дверь тоже препятствие
function enemyBlocked(x, y) {
  return isWall(x, y) || (x === state.door.x && y === state.door.y);
}

function moveEnemy(e) {
  e.px = e.x;
  e.py = e.y;
  let nx = e.x + e.dir;
  if (enemyBlocked(nx, e.y)) {
    e.dir *= -1;
    nx = e.x + e.dir;
  }
  if (!enemyBlocked(nx, e.y)) e.x = nx;
}

function tryMove(dx, dy) {
  const s = state;
  if (s.busy) return;

  const p = s.player;
  const nx = p.x + dx;
  const ny = p.y + dy;

  if (isWall(nx, ny)) return;
  if (nx === s.door.x && ny === s.door.y && !s.hasKey) return; // дверь закрыта

  const prev = { x: p.x, y: p.y };
  p.x = nx;
  p.y = ny;
  s.moves++;
  haptic("light");

  // Подобрали ключ
  if (s.key && p.x === s.key.x && p.y === s.key.y) {
    s.key = null;
    s.hasKey = true;
    haptic("success");
  }

  // Дошли до двери с ключом — победа
  if (s.hasKey && p.x === s.door.x && p.y === s.door.y) {
    updateHud();
    draw();
    win();
    return;
  }

  // Шагнули прямо на врага
  if (s.enemies.some(e => e.x === p.x && e.y === p.y)) {
    die();
    return;
  }

  // Ход врагов
  s.enemies.forEach(moveEnemy);

  // Враг пришёл на нашу клетку или мы поменялись местами
  const hit = s.enemies.some(e =>
    (e.x === p.x && e.y === p.y) ||
    (e.x === prev.x && e.y === prev.y && e.px === p.x && e.py === p.y)
  );

  updateHud();
  draw();
  if (hit) die();
}

function die() {
  state.busy = true;
  state.dead = true;
  haptic("error");
  draw();
  setTimeout(() => loadLevel(levelIndex), 600);
}

function win() {
  state.busy = true;
  const moves = state.moves;
  levelIndex++;
  haptic("success");

  if (levelIndex >= LEVELS.length) {
    levelIndex = 0;
    saveProgress();
    showOverlay("🏆 Вы прошли все уровни!", "Играть заново", () => loadLevel(0));
  } else {
    saveProgress();
    showOverlay(`Уровень пройден за ${moves} ходов!`, "Дальше", () => loadLevel(levelIndex));
  }
}

function showOverlay(text, buttonText, onClick) {
  overlayText.textContent = text;
  overlayBtn.textContent = buttonText;
  overlayBtn.onclick = onClick;
  overlay.classList.add("show");
}

/* ---------- Управление ---------- */
// Экранные кнопки
document.querySelectorAll("#controls button").forEach(btn => {
  btn.addEventListener("pointerdown", e => {
    e.preventDefault();
    tryMove(Number(btn.dataset.dx), Number(btn.dataset.dy));
  });
});

// Клавиатура (для теста на компьютере)
const KEYS = {
  ArrowUp: [0, -1], w: [0, -1],
  ArrowDown: [0, 1], s: [0, 1],
  ArrowLeft: [-1, 0], a: [-1, 0],
  ArrowRight: [1, 0], d: [1, 0],
};
window.addEventListener("keydown", e => {
  const m = KEYS[e.key];
  if (m) {
    e.preventDefault();
    tryMove(m[0], m[1]);
  }
});

// Свайпы по полю
let startX = 0, startY = 0;
canvas.addEventListener("touchstart", e => {
  startX = e.touches[0].clientX;
  startY = e.touches[0].clientY;
}, { passive: true });

canvas.addEventListener("touchend", e => {
  const t = e.changedTouches[0];
  const dx = t.clientX - startX;
  const dy = t.clientY - startY;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
  if (Math.abs(dx) > Math.abs(dy)) tryMove(Math.sign(dx), 0);
  else tryMove(0, Math.sign(dy));
});

window.addEventListener("resize", fit);

/* ---------- Старт ---------- */
loadProgress(saved => {
  levelIndex = Number.isInteger(saved) && saved >= 0 && saved < LEVELS.length ? saved : 0;
  loadLevel(levelIndex);
});
