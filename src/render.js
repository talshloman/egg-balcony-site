// Puts a frame together: camera, places, people, eggs and effects.
// Draws the game state on a canvas. Never changes the game.
import { WORLD, RULES, PEOPLE } from './config.js';
import { hand, viewWidth, throwSpeed, isThreat } from './engine.js';
import { INK, YOLK, WHITE, clamp, easeOut, spring, createPen, createSprites } from './pen.js';
import { createScenery } from './scenery.js';
import { createCast } from './cast.js';
import { createFlyers } from './flyers.js';
import { createWeather } from './weather.js';
import { T as words } from './strings.js'; // T is the drawing clock here

const HEAD = 84; // room above the hand for the thrower's head
const GROUND = 74; // world units of pavement and road below y=0

export function createRenderer(canvas) {
  const c = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const pen = createPen(c);
  const sprites = createSprites(c);
  const scenery = createScenery(c, pen, sprites);
  const cast = createCast(c, pen, calm, sprites);
  const flyers = createFlyers(c, pen, calm);
  const weather = createWeather(c, pen);
  const camera = spring(38, 12.3); // critically damped: glides, never overshoots
  const lift = spring(38, 12.3);
  let w = 0;
  let h = 0;
  let dpr = 1;
  let view = WORLD.viewW[0];
  let s = 1; // screen pixels per world unit
  let T = 0; // drawing clock, stops while paused
  let fx = []; // drops, shells, texts, rings, lost umbrellas
  let puddles = [];
  let shake = 0;

  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Screen pixels to street coordinates.
  function toWorld(px, py) {
    return { x: px / s, y: (h - GROUND * s - py) / s };
  }

  const toScreen = (x, y) => ({ x: x * s, y: h - (GROUND + y) * s });

  function reset() {
    fx = [];
    puddles = [];
    shake = 0;
    Object.assign(camera, { x: WORLD.viewW[0], v: 0 });
    Object.assign(lift, { x: WORLD.handY[0], v: 0 });
    cast.reset();
    flyers.reset();
  }
  reset();

  // Visual effects for engine events.
  function onEvent(e, g) {
    if (e.type === 'escape') text(330, hand(g).y + 60, `-${e.cost}`, '#ff8a8a', 32);
    if (e.type === 'throw') cast.onThrow();
    if (e.type === 'miss') {
      puddles.push({ x: e.x, age: 0 });
      burst(e.x, 6, 6, 0.7);
      if (puddles.length > 14) puddles.shift();
    }
    if (e.type === 'awning') {
      scenery.dent(e.x, e.splat ? 260 : 420);
      if (e.splat) burst(e.x, e.y, 7);
      else ring(e.x, e.y);
    }
    if (e.type === 'hit') {
      const p = g?.people.find((q) => q.id === e.id);
      if (p) cast.onHit(p, e.from);
      burst(e.x, e.y);
      ring(e.x, e.y);
      text(e.x, e.y + 44, `+${e.points}`, YOLK, e.trick ? 40 : 30); // bonuses are already inside
      if (e.trick) text(e.x, e.y + 92, words.trickHit, '#ff9ad5', 27);
      else if (e.stopped) text(e.x, e.y + 88, `+${RULES.callStopBonus} ☎`, '#7ee0a1', 27);
      if (!calm.matches) shake = e.last ? 9 : 4.5;
    }
    flyers.onEvent(e);
    if (e.type === 'pop') {
      burst(e.x, e.y, 9);
      ring(e.x, e.y);
      text(e.x, Math.min(e.y, hand(g).y - 15) + 30, `+${e.points}`, YOLK, 32);
      if (!calm.matches) shake = e.kind === 'bird' ? 3 : 8;
    }
    if (e.type === 'gift') text(WORLD.handX + 90, hand(g).y + 20, words.freeShout, '#7ee0a1', 34);
    if (e.type === 'block') {
      burst(e.x, e.y, 5);
      fx.push({ kind: 'umbrella', x: e.x, y: e.y, vx: 130, vy: 300, spin: 6, rot: 0, t: 0, life: 1.2 });
    }
  }
  function burst(x, y, n = 13, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (80 + Math.random() * 230) * power;
      fx.push({
        kind: i % 4 === 0 ? 'shell' : i % 2 ? 'yolk' : 'white',
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 110 * power,
        size: 2.5 + Math.random() * 4, rot: a, spin: Math.random() * 16 - 8, t: 0, life: 0.55 + Math.random() * 0.4,
      });
    }
  }
  function ring(x, y) {
    if (!calm.matches) fx.push({ kind: 'ring', x, y, vx: 0, vy: 0, t: 0, life: 0.28 });
  }
  // Egg confetti over the whole street for a new record.
  function celebrate() {
    if (calm.matches) return;
    for (let i = 0; i < 90; i++) {
      fx.push({
        kind: ['yolk', 'shell', 'white'][i % 3], x: 260 + Math.random() * (view - 260), y: 360 + Math.random() * 300,
        vx: Math.random() * 160 - 80, vy: Math.random() * 300, size: 4 + Math.random() * 4, rot: Math.random() * 6, spin: Math.random() * 12 - 6, t: 0, life: 2,
      });
    }
  }
  function text(x, y, str, color, size) {
    fx.push({ kind: 'text', x: clamp(x, 60, view - 60), y, vx: 0, vy: 0, str, color, size, t: 0, life: 1.05 });
  }

  function draw(g, dt, aim) {
    if (!calm.matches) T += dt;
    if (calm.matches) {
      camera.x = viewWidth(g);
      lift.x = hand(g).y;
    } else {
      camera.step(dt, viewWidth(g));
      lift.step(dt, hand(g).y);
    }
    view = camera.x;
    shake = Math.max(0, shake - dt * 26);
    // As wide as the street, unless that pushes the balcony off the top.
    s = Math.min(w / view, h / (lift.x + HEAD + GROUND));
    const base = h - GROUND * s;
    sprites.scale(s * dpr);
    const eye = g.eggs.find((e) => !e.gift) ?? null;

    c.save();
    scenery.sky(g.world, w, h, s, T);
    weather.sky(g.twist, w, h, s, T);
    c.translate(Math.sin(T * 71) * shake, base + Math.cos(T * 83) * shake * 0.7);
    c.scale(s, s); // from here: x right, y DOWN, pavement at 0
    scenery.backdrop(g.world, view, T);
    scenery.street(g.world);
    if (g.world === 'market') scenery.stalls();
    scenery.distanceMarks(view);
    for (const p of puddles) {
      p.age += dt;
      puddle(p);
    }
    puddles = puddles.filter((p) => p.age < 7);
    scenery.building(g.rules.floor, T);
    weather.shade(g.twist, view);
    const indoors = g.people.filter((p) => p.state === 'inside' || p.state === 'search');
    if (g.people.some((p) => (p.state === 'inside' && p.x > WORLD.stairsX) || (p.dir === 1 && p.x < 200 && (p.state === 'leave' || p.state === 'walk')))) scenery.openDoor();
    for (const p of indoors) scenery.stairwell(p, T, cast.peek);
    cast.thrower(g, aim, dt, T, -hand(g).y, eye);
    scenery.rail(196, 238, -hand(g).y + 46); // in front of the body
    const order = [...g.people].sort((a, b) => (a.look % 4) - (b.look % 4) || a.id - b.id);
    for (const p of order) if (p.state !== 'search' && !(p.state === 'inside' && p.x <= WORLD.stairsX)) cast.person(p, g, dt, T, eye);
    if (g.world === 'market') scenery.awnings(dt, T);
    if (w / s > view + 1) scenery.corner(view); // a wide, short screen: people come from behind it
    flyers.draw(g.air, T, dt);
    if (aim) preview(g, aim);
    for (const e of g.eggs) flying(e);
    for (const p of order) if (!indoors.includes(p)) bubble(p, g);
    effects(dt);
    warning(g);
    c.restore();
    c.save();
    weather.front(g.twist, w, h, s, T);
    c.restore();
  }

  function puddle(p) {
    const grow = calm.matches ? 1 : 0.5 + easeOut(p.age / 0.22) * 0.5;
    c.globalAlpha = clamp(7 - p.age);
    c.fillStyle = WHITE;
    pen.ellipse(p.x, 12, 26 * grow, 6.5 * grow);
    pen.ellipse(p.x - 17 * grow, 15, 9 * grow, 3.4 * grow);
    c.fillStyle = YOLK;
    pen.ellipse(p.x + 2, 11, 9.5 * grow, 4.2 * grow);
    c.fillStyle = 'rgba(255,255,255,.7)';
    pen.ellipse(p.x - 1, 9.8, 2.6, 1.1);
    c.globalAlpha = 1;
  }

  // The egg stretches along its flight and leaves a short trail.
  function flying(e) {
    const speed = Math.hypot(e.vx, e.vy);
    if (!calm.matches) {
      for (let i = 5; i >= 1; i--) {
        const t = i * 0.014;
        if (t > e.age) continue;
        c.globalAlpha = 0.34 - i * 0.055;
        c.fillStyle = e.bounced ? '#ffc7ea' : '#fff';
        pen.circle(e.x - e.vx * t, -(e.y - e.vy * t - (WORLD.gravity * t * t) / 2), 7.5 - i * 0.9);
      }
      c.globalAlpha = 1;
    }
    const wobble = calm.matches ? 0 : Math.sin(e.age * 30) * 0.07 * Math.exp(-e.age * 5);
    pen.egg(e.x, -e.y, Math.atan2(-e.vy, e.vx), 1 + Math.min(0.28, speed / 4200) + wobble);
  }

  function preview(g, aim) {
    const from = hand(g);
    const v = throwSpeed(aim.power);
    for (let i = 1; i <= 11; i++) {
      const t = (i - 1 + ((T * 2.2) % 1)) * 0.06 + 0.02; // dots run along the arc
      const y = from.y + Math.sin(aim.angle) * v * t - (WORLD.gravity * t * t) / 2;
      if (y < 0) break; // only the start of the arc: the rest is the player's skill
      c.globalAlpha = clamp((0.7 - t) * 5);
      const x = from.x + Math.cos(aim.angle) * v * t + ((g.twist?.wind ?? 0) * t * t) / 2;
      pen.shape('#fff', () => c.arc(x, -y, Math.max(2.6, 7 - t * 6), 0, 7), 1.8);
    }
    c.globalAlpha = 1;
  }

  // What a person is about to do must be readable without colour alone.
  function bubble(p, g) {
    const y = -PEOPLE[p.type].h - 46;
    if (p.state === 'call') {
      const left = p.timer / g.rules.callTime;
      const pop = calm.matches ? 1 : 0.85 + easeOut((g.rules.callTime - p.timer) / 0.2) * 0.15;
      const urgent = left < 0.35 && !calm.matches ? 1 + Math.sin(T * 22) * 0.06 : 1;
      c.save();
      c.translate(p.x, y);
      c.scale(pop * urgent, pop * urgent);
      pen.shape('#fff', () => {
        c.moveTo(-6, 18);
        c.lineTo(0, 31);
        c.lineTo(8, 18);
        c.arc(0, 0, 22, 1.15, 1.89, true);
        c.closePath();
      });
      pen.line('#e0334a', 5.5, () => c.arc(0, 0, 16.5, -Math.PI / 2, -Math.PI / 2 + (1 - left) * Math.PI * 2));
      c.rotate(Math.sin(T * 26) * 0.2);
      pen.line(INK, 5, () => c.arc(4, -4, 9, Math.PI * 0.55, Math.PI * 0.95));
      c.fillStyle = INK;
      pen.circle(-5, -3, 3.6);
      pen.circle(3, 5, 3.6);
      c.restore();
    } else if (p.state === 'angry') {
      pen.label('!', p.x, y + 14 - (calm.matches ? 0 : Math.abs(Math.sin(T * 9)) * 7), 44, '#ff4d4d');
    } else if (p.type === 'police' && p.state !== 'flee' && p.state !== 'leave') {
      const need = PEOPLE.police.hits - p.hits; // eggs still needed
      for (let i = 0; i < PEOPLE.police.hits; i++) {
        c.save();
        c.translate(p.x - 15 + i * 15, y + 14);
        const color = i < need ? '#fff' : '#8b93a7';
        sprites.draw(`pip${color}`, -8, -10, 16, 20, (k, own) => own.shape(color, () => k.ellipse(0, 0, 5.2, 7, 0, 0, 7), 2));
        c.restore();
      }
    }
  }

  // Flashing arrow over the door when someone dangerous is close to it.
  function warning(g) {
    if (!g.people.some((p) => isThreat(p) && p.x < 520)) return;
    const hop = calm.matches ? 0 : Math.abs(Math.sin(T * 7)) * 9;
    pen.shape('#ff4d4d', () => {
      c.moveTo(143, -110 - hop);
      c.lineTo(121, -142 - hop);
      c.lineTo(165, -142 - hop);
      c.closePath();
    }, 3);
  }

  // ---------- effects ----------
  function effects(dt) {
    for (const f of fx) {
      f.t += dt;
      const fade = clamp((f.life - f.t) * 4);
      if (f.kind === 'text') {
        const pop = calm.matches ? 1 : f.t < 0.22 ? 0.6 + easeOut(f.t / 0.16) * 0.52 - clamp((f.t - 0.1) / 0.12) * 0.12 : 1;
        c.globalAlpha = fade;
        pen.label(f.str, f.x, -f.y - easeOut(f.t / f.life) * 46, f.size * pop, f.color);
        continue;
      }
      if (f.kind === 'ring') {
        const k = easeOut(f.t / f.life);
        c.globalAlpha = 1 - k;
        pen.line('#fff', 7 * (1 - k) + 1, () => c.arc(f.x, -f.y, 12 + k * 38, 0, 7));
        continue;
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.vy -= 900 * dt;
      f.rot += f.spin * dt;
      if (f.y < -8 && f.vy < 0) {
        f.y = -8;
        f.vy *= f.kind === 'shell' ? -0.4 : 0;
        f.vx *= 0.4;
        f.spin *= 0.3;
      }
      c.globalAlpha = fade;
      c.save();
      c.translate(f.x, -f.y);
      if (f.kind === 'umbrella') {
        c.rotate(f.rot);
        cast.umbrella(0, 30, 0, 0);
      } else if (f.kind === 'shell') {
        c.rotate(f.rot);
        pen.shape(WHITE, () => {
          c.arc(0, 0, f.size + 1.5, 0, Math.PI);
          c.lineTo(-f.size * 0.4, -2.5);
          c.lineTo(f.size * 0.2, 1);
          c.closePath();
        }, 1.4);
      } else {
        // drops are long while they fly fast
        c.rotate(Math.atan2(-f.vy, f.vx));
        c.fillStyle = f.kind === 'yolk' ? YOLK : WHITE;
        pen.ellipse(0, 0, f.size * (1 + Math.min(0.9, Math.hypot(f.vx, f.vy) / 420)), f.size * 0.85);
      }
      c.restore();
    }
    c.globalAlpha = 1;
    fx = fx.filter((f) => f.t < f.life);
  }

  return { resize, reset, toWorld, toScreen, draw, onEvent, celebrate };
}
