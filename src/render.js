// Draws the game state on a canvas. Never changes the game.
import { WORLD, RULES, PEOPLE } from './config.js';
import { hand, viewWidth, throwSpeed, isThreat } from './engine.js';

const INK = '#2b2540';
const YOLK = '#ffb703';
const SHIRTS = ['#e4572e', '#2e86ab', '#7b5ea7', '#3a9d5d', '#e07a9b', '#f2a541'];
const SKINS = ['#f4c9a0', '#d99f70', '#a8703f', '#f1b98d'];
const HAIR = ['#3b2314', '#1d1a22', '#8a4b22', '#c8963e'];
const GROUND = 74; // world units of pavement and road below y=0

export function createRenderer(canvas) {
  const c = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let w = 0;
  let h = 0;
  let view = WORLD.viewW[0];
  let handY = WORLD.handY[0];
  let fx = []; // drops, shells, texts, lost umbrellas
  let puddles = [];
  let shake = 0;
  let armT = 0;

  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Screen pixels to street coordinates.
  function toWorld(px, py) {
    const s = w / view;
    return { x: px / s, y: (h - GROUND * s - py) / s };
  }

  function reset() {
    fx = [];
    puddles = [];
    shake = 0;
    view = WORLD.viewW[0];
    handY = WORLD.handY[0];
  }

  // Visual effects for engine events.
  function onEvent(e) {
    if (e.type === 'throw') armT = 0.22;
    if (e.type === 'miss') puddles.push({ x: e.x, life: 7 });
    if (e.type === 'hit') {
      burst(e.x, e.y);
      text(e.x, e.y + 40, `+${e.points}`, YOLK); // the distance bonus is already inside
      if (e.stopped) text(e.x, e.y + 85, `+${RULES.callStopBonus} ☎`, '#7ee0a1');
      if (!calm.matches) shake = e.last ? 9 : 4;
    }
    if (e.type === 'block') {
      burst(e.x, e.y, 5);
      fx.push({ kind: 'umbrella', x: e.x, y: e.y, vx: 130, vy: 280, t: 0, life: 1.1 });
    }
    if (puddles.length > 14) puddles.shift();
  }
  function burst(x, y, n = 10) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 70 + Math.random() * 190;
      fx.push({ kind: i % 3 ? 'drop' : 'shell', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 90, t: 0, life: 0.6 });
    }
  }
  // Egg confetti over the whole street for a new record.
  function celebrate() {
    if (calm.matches) return;
    for (let i = 0; i < 70; i++) {
      fx.push({ kind: i % 2 ? 'drop' : 'shell', x: 260 + Math.random() * (view - 260), y: 380 + Math.random() * 260, vx: Math.random() * 120 - 60, vy: Math.random() * 260, t: 0, life: 1.8 });
    }
  }
  function text(x, y, str, color) {
    fx.push({ kind: 'text', x, y, vx: 0, vy: 55, str, color, t: 0, life: 1.1 });
  }

  function draw(g, dt, aim) {
    const k = calm.matches ? 1 : Math.min(1, dt * 3.2);
    view += (viewWidth(g) - view) * k;
    handY += (hand(g).y - handY) * k;
    shake = Math.max(0, shake - dt * 28);
    armT = Math.max(0, armT - dt);
    const s = w / view;
    const base = h - GROUND * s;

    c.save();
    sky(s);
    c.translate(Math.random() * shake, base + Math.random() * shake);
    c.scale(s, s); // from here: x right, y DOWN, pavement at 0
    backdrop();
    street();
    distanceMarks();
    for (const p of puddles) {
      p.life -= dt;
      puddle(p);
    }
    puddles = puddles.filter((p) => p.life > 0);
    building(g);
    thrower(g, aim);
    if (aim) preview(g, aim);
    for (const p of [...g.people].sort((a, b) => isThreat(a) - isThreat(b))) person(p, g);
    for (const e of g.eggs) egg(e.x, -e.y, e.age * 11);
    effects(dt);
    warning(g);
    c.restore();
  }

  // ---------- scenery ----------
  function sky(s) {
    const grad = c.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#5cbfe0');
    grad.addColorStop(1, '#dff5ee');
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff7cf';
    circle(w * 0.83, h * 0.17, 46 * s);
    c.fillStyle = 'rgba(255,255,255,.75)';
    for (const [x, y, r] of [[0.36, 0.14, 26], [0.6, 0.26, 20], [0.95, 0.34, 24]]) {
      circle(w * x, h * y, r * s);
      circle(w * x + r * s, h * y + r * 0.2 * s, r * 0.8 * s);
      circle(w * x - r * s, h * y + r * 0.25 * s, r * 0.7 * s);
    }
  }

  function backdrop() {
    const blocks = [[330, 150, 190], [500, 120, 270], [640, 170, 165], [830, 130, 240], [980, 180, 180], [1180, 130, 290], [1330, 170, 200], [1520, 150, 250], [1690, 180, 175]];
    for (const [x, bw, bh] of blocks) {
      c.fillStyle = '#a9d5dc';
      c.fillRect(x, -bh, bw, bh);
      c.fillStyle = '#c4e5e6';
      for (let wy = -bh + 22; wy < -55; wy += 42) for (let wx = x + 16; wx < x + bw - 20; wx += 34) c.fillRect(wx, wy, 16, 22);
      c.fillStyle = '#93c4cd'; // roof water heater
      c.fillRect(x + bw * 0.6, -bh - 16, 26, 10);
      c.fillRect(x + bw * 0.6 + 3, -bh - 6, 4, 6);
    }
    for (const x of [440, 790, 1130, 1470]) tree(x);
  }
  function tree(x) {
    c.fillStyle = '#7a5a3f';
    c.fillRect(x - 6, -74, 12, 74);
    c.fillStyle = '#4fa36c';
    circle(x, -108, 40);
    circle(x - 32, -90, 27);
    circle(x + 32, -92, 28);
    c.fillStyle = '#65b981';
    circle(x - 8, -118, 24);
  }
  function street() {
    c.fillStyle = '#d5dade';
    c.fillRect(-50, 0, 2000, 26);
    c.fillStyle = '#b4bcc4';
    for (let x = 0; x < 1900; x += 60) c.fillRect(x, 0, 2, 22);
    for (let i = 0; i < 25; i++) {
      c.fillStyle = i % 2 ? '#f5f5f0' : '#3f7cac'; // blue and white kerb
      c.fillRect(-50 + i * 80, 20, 80, 9);
    }
    c.fillStyle = '#565d70';
    c.fillRect(-50, 29, 2000, 200);
    c.fillStyle = '#e9e6d8';
    for (let x = 10; x < 1900; x += 110) c.fillRect(x, 60, 56, 5);
  }
  function distanceMarks() {
    for (let m = 2; m <= 6; m++) {
      const x = WORLD.handX + (m - 1) * RULES.distanceStep;
      if (x > view - 25) break;
      c.fillStyle = YOLK;
      c.fillRect(x - 2, 0, 4, 20);
      label(`×${m}`, x, 54, 24, YOLK);
    }
  }
  function puddle(p) {
    c.globalAlpha = Math.min(1, p.life);
    c.fillStyle = '#fffdf2';
    ellipse(p.x, 8, 24, 6);
    c.fillStyle = YOLK;
    ellipse(p.x + 2, 7, 9, 4);
    c.globalAlpha = 1;
  }

  // ---------- the cute building ----------
  function building(g) {
    const W = 200;
    const H = 600;
    stroke('#f59bb0', () => c.rect(-60, -H, W + 60, H));
    c.fillStyle = '#e9829b';
    c.fillRect(W - 16, -H + 2, 14, H - 2);
    stroke('#fff3ea', () => c.rect(-60, -H - 14, W + 70, 16)); // roof rim
    stroke('#f4f4f0', () => c.roundRect(40, -H - 50, 74, 24, 12)); // solar water heater
    stroke('#345c7d', () => {
      c.moveTo(118, -H - 16);
      c.lineTo(160, -H - 50);
      c.lineTo(170, -H - 50);
      c.lineTo(150, -H - 16);
      c.closePath();
    });
    stroke('#fff3ea', () => c.roundRect(108, -100, 70, 100, [30, 30, 0, 0])); // door
    stroke('#1f8a8c', () => c.roundRect(116, -92, 54, 92, [24, 24, 0, 0]));
    c.fillStyle = YOLK;
    circle(160, -42, 4);
    flowerWindow(30, -92, true);
    for (let f = 0; f < 3; f++) {
      const y = -WORLD.handY[f];
      flowerWindow(28, y - 28, f !== g.rules.floor);
      stroke('#7fd1cf', () => c.roundRect(106, y - 62, 72, 108, [10, 10, 0, 0])); // balcony door
      c.fillStyle = '#5bb5b5';
      c.fillRect(140, y - 60, 3, 104);
      balcony(f);
    }
  }
  function flowerWindow(x, y, dark) {
    stroke(dark ? '#bfe9ea' : '#fff2b8', () => c.roundRect(x, y, 46, 50, 5));
    stroke('#1f8a8c', () => c.rect(x - 14, y, 13, 50));
    stroke('#1f8a8c', () => c.rect(x + 47, y, 13, 50));
    stroke('#c9673f', () => c.rect(x - 4, y + 50, 54, 9));
    for (let i = 0; i < 4; i++) {
      c.fillStyle = i % 2 ? '#ff6b8b' : '#fff';
      circle(x + 5 + i * 12, y + 47, 6);
    }
  }
  function rail(from, to, y) {
    c.strokeStyle = INK;
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(from, y - 36);
    c.lineTo(to, y - 36);
    for (let x = from; x <= to; x += 14) {
      c.moveTo(x, y - 36);
      c.lineTo(x, y);
    }
    c.stroke();
  }
  function balcony(f) {
    const y = -WORLD.handY[f] + 46;
    stroke('#fff3ea', () => c.roundRect(92, y, 150, 13, 4));
    rail(98, 238, y);
    if (f === 0) ['#ffd166', '#5bb5e0', '#ff8fa3'].forEach((col, i) => stroke(col, () => c.roundRect(104 + i * 25, y - 35, 20, 27, 3))); // laundry
    if (f === 2) cat(116, y - 37);
  }
  function cat(x, y) {
    c.fillStyle = '#f08a3c';
    ellipse(x, y - 8, 13, 9);
    circle(x + 12, y - 18, 8);
    tri(x + 5, y - 22, x + 8, y - 32, x + 12, y - 25);
    tri(x + 12, y - 25, x + 17, y - 32, x + 19, y - 21);
    c.fillStyle = INK;
    circle(x + 14, y - 19, 1.4);
    c.strokeStyle = '#f08a3c';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(x - 11, y - 5);
    c.quadraticCurveTo(x - 22, y + 6, x - 14, y + 18);
    c.stroke();
  }

  // Our hero: undershirt, moustache, egg.
  function thrower(g, aim) {
    const x = 212;
    const y = -handY;
    const hop = g.climb > 0 ? Math.abs(Math.sin(g.climb * 12)) * 9 : 0;
    c.save();
    c.translate(0, -hop);
    stroke('#fbfbf7', () => c.roundRect(x - 21, y - 14, 42, 62, 12));
    stroke('#f1b98d', () => c.arc(x, y - 36, 24, 0, 7));
    c.fillStyle = '#3b2314';
    c.beginPath();
    c.arc(x - 2, y - 42, 24, Math.PI * 0.95, Math.PI * 1.9);
    c.fill();
    eyes(x + 8, y - 39, !!aim);
    c.fillStyle = '#3b2314';
    ellipse(x + 11, y - 27, 10, 4);
    const a = aim ? aim.angle : armT > 0 ? -0.2 : 0.5;
    const len = aim ? -20 - 14 * aim.power : 32; // pulled back while aiming
    const hx = x + 8 + Math.cos(a) * len;
    const hy = y - 4 - Math.sin(a) * len;
    limb(x + 6, y - 2, hx, hy, '#f1b98d', 11);
    if (g.eggsLeft > 0 && armT <= 0) egg(hx, hy - 6, 0);
    c.restore();
    rail(196, 238, y + 46); // in front of the body
  }

  function preview(g, aim) {
    const from = hand(g);
    const v = throwSpeed(aim.power);
    c.strokeStyle = INK;
    c.lineWidth = 2;
    for (let i = 1; i <= 11; i++) {
      const t = i * 0.06; // only the start of the arc: the rest is the player's skill
      const y = from.y + Math.sin(aim.angle) * v * t - (WORLD.gravity * t * t) / 2;
      if (y < 0) break;
      c.fillStyle = '#fff';
      circle(from.x + Math.cos(aim.angle) * v * t, -y, 7 - i * 0.35);
      c.stroke();
    }
  }

  // ---------- people ----------
  function person(p, g) {
    const H = PEOPLE[p.type].h;
    const run = p.state === 'flee' || p.state === 'angry';
    const still = p.state === 'call' || p.state === 'slip' || (p.state === 'angry' && p.timer > 0);
    const phase = still ? 0 : p.walked * (run ? 0.07 : 0.1);
    const swing = still ? 0 : Math.sin(phase) * (run ? 15 : 9);
    const skin = SKINS[p.look % SKINS.length];
    c.save();
    c.translate(p.x, 10);
    if (p.state === 'slip') {
      c.translate(0, -12);
      c.rotate(-Math.PI / 2 + Math.sin(p.timer * 14) * 0.07);
      c.translate(0, H / 2);
    } else {
      c.fillStyle = 'rgba(43,37,64,.18)';
      ellipse(0, 1, 22, 5);
      if (!still) c.translate(0, -Math.abs(Math.cos(phase)) * (run ? 6 : 2));
    }
    c.scale(p.dir, 1); // drawn facing right
    if (p.state === 'angry' && p.timer > 0) c.translate(Math.sin(p.timer * 60) * 2, 0);

    const legs = { walker: '#3d4663', granny: '#8b6f9c', suit: '#333a52', police: '#1d2f57' }[p.type];
    const body = { walker: SHIRTS[p.look % SHIRTS.length], granny: '#b68bc9', suit: '#4a5270', police: '#2b59a8' }[p.type];
    const hip = -H * 0.36;
    const neck = -H * 0.68;
    limb(-5, hip, -5 - swing, 0, legs, 9);
    limb(5, hip, 5 + swing, 0, legs, 9);
    limb(-8, neck + 9, -12 + swing, hip - 2, body, 8);
    if (p.type === 'granny') {
      stroke(body, () => {
        c.moveTo(-12, neck);
        c.lineTo(12, neck);
        c.lineTo(20, hip + 12);
        c.lineTo(-20, hip + 12);
        c.closePath();
      });
    } else stroke(body, () => c.roundRect(-15, neck, 30, hip - neck + 5, 8));
    if (p.type === 'suit') {
      c.fillStyle = '#fff';
      tri(-5, neck + 1, 11, neck + 1, 4, neck + 17);
      c.fillStyle = '#d7263d';
      tri(1, neck + 3, 7, neck + 3, 4, neck + 20);
    }
    if (p.type === 'police') {
      c.fillStyle = YOLK;
      circle(7, neck + 9, 4);
      c.fillStyle = '#16203f';
      c.fillRect(-15, hip - 2, 30, 5);
    }
    head(p, neck, skin, run);
    if (p.state === 'call') {
      limb(8, neck + 9, 17, neck - 10, body, 8);
      stroke('#222', () => c.roundRect(13, neck - 24, 7, 16, 2));
    } else if (p.umbrella) limb(8, neck + 9, 14, neck + 2, body, 8);
    else if (p.state === 'angry') limb(8, neck + 9, 24, neck - 6, body, 8);
    else limb(8, neck + 9, 12 - swing, hip - 2, body, 8);
    if (p.umbrella) umbrella(14, neck + 2, H);
    if (p.type === 'suit' && p.state === 'walk') {
      // briefcase: hitting this one has a price
      const hx = 13 - swing;
      stroke('#222', () => c.roundRect(hx - 5, hip - 4, 10, 8, 2), 2);
      stroke('#a5673f', () => c.roundRect(hx - 13, hip + 2, 26, 18, 3));
      c.fillStyle = YOLK;
      c.fillRect(hx - 2, hip + 7, 4, 4);
    }
    for (let i = 0; i < p.splats; i++) splat(i ? -4 + i * 5 : 3, i === 1 ? neck - 18 : neck + 8 + i * 4);
    c.restore();
    bubble(p, H, g);
  }

  function head(p, neck, skin, run) {
    const y = neck - 15;
    stroke(skin, () => c.arc(0, y, 17, 0, 7));
    if (p.type === 'police') {
      stroke('#1d2f57', () => c.roundRect(-18, y - 20, 34, 12, [10, 10, 2, 2]));
      c.fillStyle = INK;
      c.fillRect(8, y - 10, 16, 4);
      c.fillStyle = YOLK;
      circle(2, y - 14, 3);
    } else {
      c.fillStyle = p.type === 'granny' ? '#e9e6ef' : HAIR[(p.look >> 2) % HAIR.length];
      c.beginPath();
      c.arc(-2, y - 4, 18, Math.PI * 0.9, Math.PI * 1.85);
      c.fill();
      if (p.type === 'granny') circle(-13, y - 15, 9); // bun
      if (p.type === 'walker' && p.look % 2) circle(-17, y + 2, 7); // ponytail
    }
    eyes(6, y - 1, p.state === 'angry' || p.type === 'police');
    c.beginPath();
    if (run || p.state === 'slip') {
      c.fillStyle = INK;
      c.arc(8, y + 8, 3.5, 0, 7);
      c.fill();
    } else {
      c.strokeStyle = INK;
      c.lineWidth = 2;
      if (p.type === 'police') {
        c.moveTo(3, y + 9);
        c.lineTo(12, y + 8);
      } else c.arc(7, y + 5, 4, 0.2, 2.4);
      c.stroke();
    }
  }
  function eyes(x, y, angry) {
    c.fillStyle = '#fff';
    circle(x - 4, y, 4.2);
    circle(x + 5, y, 4.2);
    c.fillStyle = INK;
    circle(x - 2.6, y + 0.4, 2);
    circle(x + 6.4, y + 0.4, 2);
    if (!angry) return;
    c.strokeStyle = INK;
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(x - 9, y - 8);
    c.lineTo(x - 1, y - 4.5);
    c.moveTo(x + 10, y - 8);
    c.lineTo(x + 3, y - 4.5);
    c.stroke();
  }
  function umbrella(x, y, H) {
    const top = -H - 24;
    c.strokeStyle = INK;
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x, top);
    c.stroke();
    stroke('#e4572e', () => {
      c.moveTo(-34, -H);
      c.quadraticCurveTo(2, top - 34, 38, -H);
      c.quadraticCurveTo(26, -H - 9, 14, -H);
      c.quadraticCurveTo(2, -H - 9, -10, -H);
      c.quadraticCurveTo(-22, -H - 9, -34, -H);
    });
  }
  function splat(x, y) {
    c.fillStyle = '#fffdf2';
    circle(x, y, 9);
    circle(x - 7, y + 6, 5);
    circle(x + 6, y + 9, 4);
    c.fillStyle = YOLK;
    circle(x, y, 4.5);
  }

  // What a person is about to do must be readable without colour alone.
  function bubble(p, H, g) {
    const y = -H - 46;
    if (p.state === 'call') {
      const left = p.timer / g.rules.callTime;
      stroke('#fff', () => c.arc(p.x, y, 21, 0, 7));
      c.strokeStyle = '#d7263d';
      c.lineWidth = 6;
      c.lineCap = 'butt';
      c.beginPath();
      c.arc(p.x, y, 17, -Math.PI / 2, -Math.PI / 2 + (1 - left) * Math.PI * 2);
      c.stroke();
      c.save(); // ringing handset
      c.translate(p.x, y);
      c.rotate(Math.sin(p.timer * 26) * 0.22);
      c.strokeStyle = INK;
      c.lineWidth = 5;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(4, -4, 9, Math.PI * 0.55, Math.PI * 0.95);
      c.stroke();
      c.fillStyle = INK;
      circle(-5, -3, 3.6);
      circle(3, 5, 3.6);
      c.restore();
    } else if (p.state === 'angry') label('!', p.x, y + 12, 44, '#ff4d4d');
    else if (p.type === 'police' && p.state !== 'flee') {
      // eggs still needed
      const need = PEOPLE.police.hits - p.hits;
      for (let i = 0; i < PEOPLE.police.hits; i++) {
        stroke(i < need ? '#fff' : '#8b93a7', () => c.ellipse(p.x - 16 + i * 16, y + 12, 5.5, 7.5, 0, 0, 7));
      }
    }
  }

  // Flashing arrow over the door when someone dangerous is close to it.
  function warning(g) {
    if (!g.people.some((p) => isThreat(p) && p.x < 520)) return;
    c.globalAlpha = calm.matches ? 1 : 0.7 + Math.sin(g.time * 10) * 0.3;
    stroke('#ff4d4d', () => {
      c.moveTo(143, -112);
      c.lineTo(122, -144);
      c.lineTo(164, -144);
      c.closePath();
    });
    c.globalAlpha = 1;
  }

  // ---------- effects ----------
  function effects(dt) {
    for (const f of fx) {
      f.t += dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.kind !== 'text') f.vy -= 620 * dt;
      c.globalAlpha = Math.max(0, Math.min(1, (f.life - f.t) * 3));
      if (f.kind === 'drop') {
        c.fillStyle = YOLK;
        circle(f.x, -f.y, 5);
      } else if (f.kind === 'shell') {
        stroke('#fffdf2', () => c.arc(f.x, -f.y, 6, 0, Math.PI), 1.5);
      } else if (f.kind === 'umbrella') {
        c.save();
        c.translate(f.x, -f.y);
        c.rotate(f.t * 7);
        umbrella(0, 30, 0);
        c.restore();
      } else label(f.str, f.x, -f.y, 30, f.color);
    }
    c.globalAlpha = 1;
    fx = fx.filter((f) => f.t < f.life);
  }

  // ---------- primitives ----------
  function stroke(fill, path, width = 3) {
    c.beginPath();
    path();
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = width;
    c.lineJoin = 'round';
    c.stroke();
  }
  function limb(x1, y1, x2, y2, color, width) {
    c.lineCap = 'round';
    for (const [col, lw] of [[INK, width + 5], [color, width]]) {
      c.strokeStyle = col;
      c.lineWidth = lw;
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
    }
  }
  function egg(x, y, rot) {
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    stroke('#fffaf0', () => c.ellipse(0, 0, 8, 10.5, 0, 0, 7), 2.5);
    c.restore();
  }
  function label(str, x, y, size, color) {
    c.font = `900 ${size}px system-ui, "Segoe UI", sans-serif`;
    c.textAlign = 'center';
    c.direction = 'ltr';
    c.lineJoin = 'round';
    c.strokeStyle = INK;
    c.lineWidth = size / 4.5;
    c.strokeText(str, x, y);
    c.fillStyle = color;
    c.fillText(str, x, y);
  }
  function circle(x, y, r) {
    ellipse(x, y, r, r);
  }
  function ellipse(x, y, rx, ry) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, 7);
    c.fill();
  }
  function tri(...p) {
    c.beginPath();
    c.moveTo(p[0], p[1]);
    c.lineTo(p[2], p[3]);
    c.lineTo(p[4], p[5]);
    c.fill();
  }

  return { resize, reset, toWorld, draw, onEvent, celebrate };
}
