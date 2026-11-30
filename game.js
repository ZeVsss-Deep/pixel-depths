"use strict";

const tg = window.Telegram && window.Telegram.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
  try { tg.disableVerticalSwipes(); } catch (e) {}
  try {
    tg.setHeaderColor("#050d1a");
    tg.setBackgroundColor("#050d1a");
  } catch (e) {}
}

const GAME_W = 360;
const GAME_H = 640;
const GRID = 10;
const TILE = 32;
const GRID_X = (GAME_W - GRID * TILE) / 2;
const GRID_Y = 110;
const TURN_DELAY = 500;
const MOVE_TIME = 180;

const COLORS = {
  sand: 0xc9b37a, sandDark: 0xb39c63, stone: 0x5a6478, stoneDark: 0x434b5c,
  algae: 0x3f9e4a, algaeDark: 0x2c7a38, player: 0x2f7bff, enemy: 0xe03a3a,
  hpPlayer: 0x2ee6c8, hpEnemy: 0xff5a5a, hpBack: 0x101820
};

class BattleScene extends Phaser.Scene {
  constructor() { super("Battle"); }

  create() {
    this.state = "idle";
    this.turnTimer = null;
    this.enemies = [];

    if (this.registry.get("depth") === undefined) this.registry.set("depth", 1);
    if (this.registry.get("pearls") === undefined) this.registry.set("pearls", 0);
    if (this.registry.get("stars") === undefined) this.registry.set("stars", 0);

    this.cameras.main.setBackgroundColor("#07162b");
    this.drawMap();
    this.createHud();
    this.createEntities();
    this.createButtons();
    this.barsGfx = this.add.graphics().setDepth(20);
    this.updateHud();
  }

  drawMap() {
    const g = this.add.graphics();
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const n = (x * 7 + y * 13 + x * y) % 11;
        let main = COLORS.sand;
        let dark = COLORS.sandDark;
        if (n === 0 || n === 5) { main = COLORS.stone; dark = COLORS.stoneDark; }
        else if (n === 3 || n === 8) { main = COLORS.algae; dark = COLORS.algaeDark; }
        
        const px = GRID_X + x * TILE;
        const py = GRID_Y + y * TILE;
        g.fillStyle(main, 1);
        g.fillRect(px, py, TILE, TILE);
        g.fillStyle(dark, 1);
        g.fillRect(px + 4, py + 4, 4, 4);
        g.fillRect(px + 20, py + 18, 4, 4);
        g.lineStyle(1, 0x000000, 0.25);
        g.strokeRect(px, py, TILE, TILE);
      }
    }
    g.lineStyle(3, 0x1d3b6b, 1);
    g.strokeRect(GRID_X - 1, GRID_Y - 1, GRID * TILE + 2, GRID * TILE + 2);
  }

  createHud() {
    this.add.rectangle(GAME_W / 2, 30, GAME_W, 60, 0x0b2447).setStrokeStyle(2, 0x1d3b6b);
    const style = { fontFamily: "monospace", fontSize: "14px", color: "#ffffff" };
    
    this.depthText = this.add.text(10, 8, "", { ...style, fontSize: "16px", color: "#ffd75e" });
    this.pearlText = this.add.text(150, 8, "", { ...style, color: "#bfe9ff" });
    this.starText = this.add.text(260, 8, "", { ...style, color: "#ffd75e" });
    this.hpBarGfx = this.add.graphics();
    this.hpText = this.add.text(10, 36, "", { ...style, fontSize: "12px" });
    
    this.add.text(GAME_W / 2, 82, "Sunken Ruins - Toxic Algae", {
      fontFamily: "monospace", fontSize: "14px", color: "#8fd3c4"
    }).setOrigin(0.5);
  }

  updateHud() {
    this.depthText.setText("Depth " + this.registry.get("depth"));
    this.pearlText.setText("Pearls: " + this.registry.get("pearls"));
    this.starText.setText(" " + this.registry.get("stars"));
    
    const p = this.player;
    const ratio = Phaser.Math.Clamp(p.hp / p.maxHp, 0, 1);
    
    this.hpBarGfx.clear();
    this.hpBarGfx.fillStyle(COLORS.hpBack, 1);
    this.hpBarGfx.fillRect(60, 36, 150, 14);
    this.hpBarGfx.fillStyle(COLORS.hpPlayer, 1);
    this.hpBarGfx.fillRect(60, 36, 150 * ratio, 14);
    this.hpBarGfx.lineStyle(2, 0xffffff, 0.6);
    this.hpBarGfx.strokeRect(60, 36, 150, 14);
    this.hpText.setText("HP");
  }

  createEntities() {
    this.player = this.makeEntity(4, 9, COLORS.player, 40, 6);
    const spots = [[1, 2], [5, 1], [8, 3]];
    spots.forEach(([x, y]) => {
      this.enemies.push(this.makeEntity(x, y, COLORS.enemy, 15, 3));
    });
  }

  makeEntity(gx, gy, color, hp, atk) {
    const rect = this.add.rectangle(
      this.cellX(gx), this.cellY(gy), TILE - 8, TILE - 8, color
    ).setStrokeStyle(2, 0xffffff).setDepth(10);

    return { gx, gy, hp, maxHp: hp, atk, rect, alive: true, isPlayer: color === COLORS.player };
  }

  cellX(gx) { return GRID_X + gx * TILE + TILE / 2; }
  cellY(gy) { return GRID_Y + gy * TILE + TILE / 2; }

  createButtons() {
    const y = 585;
    this.fightBtn = this.makeButton(GAME_W / 2, y, 150, 56, 0xff8a1f, "FIGHT", 22, () => this.startBattle());
    this.makeButton(55, y, 80, 44, 0x2a4a7a, "Bag", 14, () => {});
    this.makeButton(GAME_W - 55, y, 80, 44, 0x2a4a7a, "Farm", 14, () => {});
  }

  makeButton(x, y, w, h, color, label, size, onClick) {
    const bg = this.add.rectangle(x, y, w, h, color)
      .setStrokeStyle(3, 0xffffff).setDepth(30).setInteractive({ useHandCursor: true });
    const txt = this.add.text(x, y, label, {
      fontFamily: "monospace", fontSize: size + "px", fontStyle: "bold", color: "#ffffff"
    }).setOrigin(0.5).setDepth(31);

    bg.on("pointerdown", () => { bg.setScale(0.95); txt.setScale(0.95); });
    bg.on("pointerup", () => { bg.setScale(1); txt.setScale(1); onClick(); });
    bg.on("pointerout", () => { bg.setScale(1); txt.setScale(1); });
    return { bg, txt };
  }

  startBattle() {
    if (this.state !== "idle") return;
    this.state = "battle";
    this.fightBtn.bg.setFillStyle(0x7a7a7a);
    this.fightBtn.txt.setText("...");
    
    this.turnTimer = this.time.addEvent({
      delay: TURN_DELAY, loop: true, callback: this.runTurn, callbackScope: this
    });
  }

  runTurn() {
    if (this.state !== "battle") return;
    const target = this.findNearest(this.player, this.enemies);
    if (target) this.actTowards(this.player, target);
    this.checkEnd();
    if (this.state !== "battle") return;

    this.enemies.forEach(enemy => {
      if (!enemy.alive || !this.player.alive) return;
      this.actTowards(enemy, this.player);
    });
    this.checkEnd();
  }

  findNearest(from, list) {
    let best = null;
    let bestDist = Infinity;
    list.forEach(e => {
      if (!e.alive) return;
      const d = this.distance(from, e);
      if (d < bestDist) { bestDist = d; best = e; }
    });
    return best;
  }

  distance(a, b) { return Math.abs(a.gx - b.gx) + Math.abs(a.gy - b.gy); }

  actTowards(actor, target) {
    if (this.distance(actor, target) === 1) { this.attack(actor, target); return; }
    
    const dx = Math.sign(target.gx - actor.gx);
    const dy = Math.sign(target.gy - actor.gy);
    const horizontalFirst = Math.abs(target.gx - actor.gx) >= Math.abs(target.gy - actor.gy);
    const options = horizontalFirst ? [[dx, 0], [0, dy]] : [[0, dy], [dx, 0]];

    for (const [mx, my] of options) {
      if (mx === 0 && my === 0) continue;
      const nx = actor.gx + mx;
      const ny = actor.gy + my;
      if (this.isFree(nx, ny)) { this.moveTo(actor, nx, ny); return; }
    }
  }

  isFree(x, y) {
    if (x < 0 || y < 0 || x >= GRID || y >= GRID) return false;
    if (this.player.alive && this.player.gx === x && this.player.gy === y) return false;
    return !this.enemies.some(e => e.alive && e.gx === x && e.gy === y);
  }

  moveTo(entity, nx, ny) {
    entity.gx = nx;
    entity.gy = ny;
    this.tweens.add({
      targets: entity.rect, x: this.cellX(nx), y: this.cellY(ny),
      duration: MOVE_TIME, ease: "Linear"
    });
  }

  attack(attacker, target) {
    const dmg = attacker.atk + Phaser.Math.Between(0, 2);
    target.hp = Math.max(0, target.hp - dmg);
    
    const ox = attacker.rect.x;
    const oy = attacker.rect.y;
    const lx = ox + Math.sign(target.gx - attacker.gx) * 8;
    const ly = oy + Math.sign(target.gy - attacker.gy) * 8;
    
    this.tweens.add({ targets: attacker.rect, x: lx, y: ly, duration: 80, yoyo: true });
    this.tweens.add({ targets: target.rect, alpha: 0.3, duration: 70, yoyo: true });
    this.floatText(target.rect.x, target.rect.y - 14, "-" + dmg, target.isPlayer ? "#ff7a7a" : "#ffffff");
    
    if (target.hp <= 0) {
      target.alive = false;
      this.time.delayedCall(160, () => target.rect.destroy());
    }
    this.updateHud();
  }

  floatText(x, y, str, color) {
    const t = this.add.text(x, y, str, {
      fontFamily: "monospace", fontSize: "14px", fontStyle: "bold",
      color: color, stroke: "#000000", strokeThickness: 3
    }).setOrigin(0.5).setDepth(40);

    this.tweens.add({
      targets: t, y: y - 22, alpha: 0, duration: 600,
      onComplete: () => t.destroy()
    });
  }

  checkEnd() {
    if (this.state !== "battle") return;
    if (!this.player.alive) { this.endBattle(false); }
    else if (this.enemies.every(e => !e.alive)) { this.endBattle(true); }
  }

  endBattle(victory) {
    this.state = "over";
    if (this.turnTimer) this.turnTimer.remove(false);
    
    let message;
    let btnLabel;
    
    if (victory) {
      const loot = Phaser.Math.Between(5, 15);
      this.registry.set("pearls", this.registry.get("pearls") + loot);
      this.registry.set("depth", this.registry.get("depth") + 1);
      this.registry.set("stars", this.registry.get("stars") + 1);
      message = "VICTORY!\n+" + loot + " pearls";
      btnLabel = "NEXT";
    } else {
      this.registry.set("depth", 1);
      this.registry.set("pearls", 0);
      this.registry.set("stars", 0);
      message = "GAME OVER";
      btnLabel = "RETRY";
    }
    
    this.updateHud();
    
    this.time.delayedCall(500, () => {
      this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x000000, 0.75).setDepth(50);
      this.add.text(GAME_W / 2, GAME_H / 2 - 50, message, {
        fontFamily: "monospace", fontSize: "28px", fontStyle: "bold",
        align: "center", color: victory ? "#ffd75e" : "#ff5a5a"
      }).setOrigin(0.5).setDepth(51);

      const btn = this.add.rectangle(GAME_W / 2, GAME_H / 2 + 50, 160, 50, 0xff8a1f)
        .setStrokeStyle(3, 0xffffff).setDepth(51).setInteractive({ useHandCursor: true });
      
      this.add.text(GAME_W / 2, GAME_H / 2 + 50, btnLabel, {
        fontFamily: "monospace", fontSize: "20px", fontStyle: "bold", color: "#ffffff"
      }).setOrigin(0.5).setDepth(52);

      btn.on("pointerup", () => this.scene.restart());
    });
  }

  update() {
    if (!this.barsGfx) return;
    this.barsGfx.clear();
    
    const drawBar = (e, color) => {
      if (!e.alive || !e.rect.active) return;
      const w = TILE - 6;
      const x = e.rect.x - w / 2;
      const y = e.rect.y - TILE / 2 + 1;
      this.barsGfx.fillStyle(COLORS.hpBack, 1);
      this.barsGfx.fillRect(x, y, w, 4);
      this.barsGfx.fillStyle(color, 1);
      this.barsGfx.fillRect(x, y, w * Phaser.Math.Clamp(e.hp / e.maxHp, 0, 1), 4);
    };

    drawBar(this.player, COLORS.hpPlayer);
    this.enemies.forEach(e => drawBar(e, COLORS.hpEnemy));
  }
}

const config = {
  type: Phaser.AUTO,
  parent: "game",
  width: GAME_W,
  height: GAME_H,
  pixelArt: true,
  backgroundColor: "#050d1a",
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  scene: [BattleScene]
};

new Phaser.Game(config);