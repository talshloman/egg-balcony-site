// Draws the shared street. Everybody sees their own balcony on the left: for
// seat 1 the whole game is mirrored before it gets here.
import { WORLD, RULES, PEOPLE } from './src/config.js';
import { throwSpeed } from './src/engine.js';
import { INK, YOLK, WHITE, clamp, easeOut, createPen, createSprites } from './src/pen.js';
import { createScenery } from './src/scenery.js';
import { createCast } from './src/cast.js';
import { createFlyers } from './src/flyers.js';
import { W, HAND_Y, WALL, VERSUS, handYOf } from './rules.js';
import { T as words } from './src/strings.js'; // T is the drawing clock here
import { U } from './strings.js';

const GROUND = 74;
const HEAD = 84;

// The same street as seen from the other side.
export function mirror(g) {
  const x = (v) => W - v;
  return {
    ...g,
    people: g.people.map((p) => ({ ...p, x: x(p.x), off: -(p.off ?? 0), dir: -p.dir, target: p.target < 0 ? -1 : 1 - p.target })),
    air: g.air.map((a) => ({ ...a, x: x(a.x), dir: -a.dir, target: a.target < 0 ? -1 : 1 - a.target })),
    eggs: g.eggs.map((e) => ({ ...e, x: x(e.x), vx: -e.vx, owner: 1 - e.owner })),
    players: [g.players[1], g.players[0]],
  };
}
export const mirrorEvent = (e) => ({ ...e, ...('x' in e && { x: W - e.x }), ...('from' in e && { from: -e.from }), ...('seat' in e && { seat: 1 - e.seat }) });

export function createRenderer(canvas) {
  const c = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const pen = createPen(c);
  const sprites = createSprites(c);
  const scenery = createScenery(c, pen, sprites);
  const cast = createCast(c, pen, calm, sprites); // the people and me
  const flyers = createFlyers(c, pen, calm);
  const friend = createCast(c, pen, calm, sprites);
  let w = 0;
  let h = 0;
  let dpr = 1;
  let s = 1;
  let T = 0;
  let fx = [];
  let puddles = [];
  let stains = []; // eggs on the two buildings
  let shake = 0;
  let home = null; // the neighbour's building, in its own colour

  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    s = Math.min(w / W, h / (HAND_Y + HEAD + GROUND));
    home = null;
  }

  function reset() {
    [fx, puddles, stains, shake] = [[], [], [], 0];
    cast.reset();
    friend.reset();
    flyers.reset();
  }

  // Painted once: a pink building turned blue.
  function paintHome() {
    const q = s * dpr;
    const size = [Math.ceil(310 * q), Math.ceil(664 * q)];
    const [a, b] = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: size[0], height: size[1] }));
    const k = a.getContext('2d');
    k.setTransform(q, 0, 0, q, 62 * q, 660 * q);
    const own = createSprites(k);
    own.scale(q);
    createScenery(k, createPen(k), own).building(1, 0);
    const out = b.getContext('2d');
    out.filter = 'hue-rotate(215deg) saturate(.8)';
    out.drawImage(a, 0, 0);
    home = b;
  }

  // Everything inside is drawn as if the neighbour lived on the left too.
  function across(fn) {
    c.save();
    c.translate(W, 0);
    c.scale(-1, 1);
    fn();
    c.restore();
  }

  // e is already mirrored for seat 1
  function onEvent(e, g) {
    if (e.type === 'throw') (e.seat ? friend : cast).onThrow();
    if (e.type === 'miss') {
      puddles.push({ x: e.x, age: 0 });
      burst(e.x, 6, 6, 0.7);
      if (puddles.length > 14) puddles.shift();
    }
    if (e.type === 'wall') {
      stains.push({ x: clamp(e.x, WALL - 34, W - WALL + 34), y: e.y, age: 0 });
      if (stains.length > 10) stains.shift();
      burst(e.x, e.y, 9);
    }
    if (e.type === 'hit') {
      const p = g.people.find((q) => q.id === e.id);
      if (p) cast.onHit(p, e.from);
      burst(e.x, e.y);
      ring(e.x, e.y);
      text(e.x, e.y + 44, `+${e.points}`, YOLK, e.combo ? 40 : 30);
      if (e.combo) text(e.x, e.y + 92, U.street.together, '#ff9ad5', 30);
      else if (e.stopped) text(e.x, e.y + 88, `+${RULES.callStopBonus} ☎`, '#7ee0a1', 27);
      if (!calm.matches) shake = e.last || e.combo ? 9 : 4;
    }
    if (e.type === 'block') burst(e.x, e.y, 6);
    flyers.onEvent(e);
    if (e.type === 'pop') {
      burst(e.x, e.y, 9);
      ring(e.x, e.y);
      text(e.x, Math.min(e.y, 330) + 30, `+${e.points}`, YOLK, 32);
      if (!calm.matches) shake = e.kind === 'bird' ? 3 : 8;
    }
    if (e.type === 'gift') for (const [seat, x] of [WORLD.handX, W - WORLD.handX].entries()) if (!g.vs || seat === e.seat) text(x, handYOf(g.players[seat]) + 20, words.freeShout, '#7ee0a1', 34);
    if (e.type === 'face') {
      burst(e.x, e.y, 16);
      if (e.points) {
        ring(e.x, e.y);
        text(clamp(e.x, 190, W - 190), e.y + 60, U.street.face(e.points), YOLK, 40);
        if (!calm.matches) shake = e.seat ? 13 : 7;
      }
    }
    if (e.type === 'save') {
      text(clamp(e.x, 190, W - 190), 270, U.street.save(e.points), '#7ee0a1', 40);
      ring(e.x, e.y);
      if (!calm.matches) shake = 11;
    }
  }
  function burst(x, y, n = 13, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (80 + Math.random() * 230) * power;
      fx.push({ kind: i % 2 ? 'yolk' : 'white', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 110 * power, size: 2.5 + Math.random() * 4, t: 0, life: 0.5 + Math.random() * 0.4 });
    }
  }
  const ring = (x, y) => !calm.matches && fx.push({ kind: 'ring', x, y, t: 0, life: 0.28 });
  const text = (x, y, str, color, size) => fx.push({ kind: 'text', x: clamp(x, 70, W - 70), y, str, color, size, t: 0, life: 1.15 });

  function draw(g, dt, aim) {
    if (!w) return;
    if (!calm.matches) T += dt;
    shake = Math.max(0, shake - dt * 26);
    sprites.scale(s * dpr);
    if (!home) paintHome();
    const people = g.people.map((p) => ({ ...p, x: p.x + (p.off ?? 0) }));
    const eye = g.eggs.find((e) => e.vx) ?? null; // the one somebody threw

    c.save();
    scenery.sky('street', w, h, s, T);
    c.translate((w - W * s) / 2 + Math.sin(T * 71) * shake, h - GROUND * s + Math.cos(T * 83) * shake * 0.7);
    c.scale(s, s);
    c.save();
    c.translate(-700, 0); // ground on both sides of a very wide screen
    scenery.street('street');
    c.restore();
    scenery.backdrop('street', WORLD.viewW[0], T);
    scenery.street('street');
    for (const p of puddles) puddle(p, dt);
    puddles = puddles.filter((p) => p.age < 7);
    if (w / s > W + 4) {
      c.save(); // more houses beyond ours
      c.translate(-40, 0);
      c.scale(-1, 1);
      scenery.corner(0);
      c.restore();
      scenery.corner(W + 40);
    }

    scenery.building(1, T);
    side(g, people, 0, cast, aim, dt, eye);
    across(() => {
      c.drawImage(home, -62, -660, 310, 664);
      side(g, people, 1, friend, null, dt, eye && { ...eye, x: W - eye.x });
    });
    for (const st of stains) stain(st, dt);
    stains = stains.filter((st) => st.age < 9);

    const order = people.filter((p) => p.state !== 'inside' && p.state !== 'search').sort((a, b) => (a.look % 4) - (b.look % 4) || a.id - b.id);
    for (const p of order) cast.person(p, g, dt, T, eye);
    flyers.draw(g.air, T, dt);
    if (aim && !(g.players[0].move > 0)) preview(aim, handYOf(g.players[0]));
    for (const e of g.eggs) egg(e);
    for (const p of order) bubble(p, g);
    for (const seat of [0, 1]) alarm(g, people, seat);
    effects(dt);
    c.restore();
  }

  // One balcony with whoever is on it, and whoever is on its stairs.
  function side(g, people, seat, body, aim, dt, eye) {
    const me = g.players[seat];
    const climbers = people.filter((p) => (p.state === 'inside' || p.state === 'search') && p.target === seat);
    if (climbers.length) scenery.openDoor();
    for (const p of climbers) scenery.stairwell({ ...p, x: 0, goal: g.vs ? p.goal : 1, timer: (p.timer / g.rules.climb) * RULES.stairs[g.vs ? p.goal : 1] }, T, cast.peek);
    if (me.out > 0) return;
    const y = -WORLD.handY[me.floor];
    const move = { kind: me.floor ? 'ladder' : 'rope', time: VERSUS.dodge, from: 1 - me.floor };
    body.thrower({ climb: me.move, move, reload: me.reload, eggsLeft: me.eggsLeft }, me.move > 0 ? null : aim, dt, T, y, eye);
    if (me.hurt > 0) yolkOn(212, -handYOf(me) - 30);
    scenery.rail(196, 238, y + 46);
  }

  // An egg right in the face.
  function yolkOn(x, y) {
    c.fillStyle = WHITE;
    for (const [dx, dy, r] of [[0, 0, 17], [-13, 7, 9], [12, 9, 10], [3, 17, 8]]) pen.circle(x + dx, y + dy, r);
    c.fillStyle = YOLK;
    pen.circle(x, y, 8);
  }

  // Who is in danger must be clear at a glance: over the neighbour's door it is a call for help.
  function alarm(g, people, seat) {
    const x = seat ? W - 46 : 46;
    const hop = calm.matches ? 0 : Math.abs(Math.sin(T * 8)) * 8;
    const me = g.players[seat];
    const at = seat ? W - 212 : 212;
    if (me.out > 0) return pen.label(String(Math.ceil(me.out)), at, -WORLD.handY[me.floor] + 14, 54, '#fff');
    const climber = people.find((p) => p.state === 'inside' && p.target === seat);
    if (!climber) return;
    const rows = [-92, -WORLD.handY[0] - 28, -HAND_Y - 28];
    const k = clamp(1 - climber.timer / g.rules.climb);
    const y = -(95 + (HAND_Y - 65) * k);
    if (seat && g.vs) return;
    if (seat) {
      // the spot to hit, moving up with the climber
      const tx = W - WALL;
      pen.line('#ff4d4d', 5, () => c.arc(tx, y, 30 + hop * 0.6, 0, 7));
      pen.line('#fff', 4, () => c.arc(tx, y, 17, 0, 7));
      pen.label(U.street.help, W - 250, -HAND_Y - 92 - hop, 40, '#ff4d4d');
    } else pen.label('!', x + 60, rows[0] - 12 - hop, 52, '#ff4d4d');
  }

  function puddle(p, dt) {
    p.age += dt;
    const grow = calm.matches ? 1 : 0.5 + easeOut(p.age / 0.22) * 0.5;
    c.globalAlpha = clamp(7 - p.age);
    c.fillStyle = WHITE;
    pen.ellipse(p.x, 12, 26 * grow, 6.5 * grow);
    c.fillStyle = YOLK;
    pen.ellipse(p.x + 2, 11, 9.5 * grow, 4.2 * grow);
    c.globalAlpha = 1;
  }
  function stain(st, dt) {
    st.age += dt;
    c.globalAlpha = clamp(9 - st.age);
    const drip = easeOut(st.age / 3) * 34;
    c.fillStyle = WHITE;
    pen.ellipse(st.x, -st.y, 14, 17);
    c.beginPath();
    c.roundRect(st.x - 5, -st.y, 8, 12 + drip, 4);
    c.fill();
    c.fillStyle = YOLK;
    pen.circle(st.x, -st.y + drip * 0.3, 6);
    c.globalAlpha = 1;
  }

  // The neighbour's eggs have a blue tail: whose throw was it?
  function egg(e) {
    const speed = Math.hypot(e.vx, e.vy);
    if (!calm.matches) {
      for (let i = 5; i >= 1; i--) {
        const t = i * 0.014;
        if (t > e.age) continue;
        c.globalAlpha = 0.5 - i * 0.07;
        c.fillStyle = e.owner ? '#7fc4ff' : '#fff';
        pen.circle(e.x - e.vx * t, -(e.y - e.vy * t - (WORLD.gravity * t * t) / 2), 7.5 - i * 0.9);
      }
      c.globalAlpha = 1;
    }
    pen.egg(e.x, -e.y, Math.atan2(-e.vy, e.vx), 1 + Math.min(0.28, speed / 4200));
  }

  function preview(aim, from) {
    const v = throwSpeed(aim.power);
    for (let i = 1; i <= 11; i++) {
      const t = (i - 1 + ((T * 2.2) % 1)) * 0.06 + 0.02;
      const y = from + Math.sin(aim.angle) * v * t - (WORLD.gravity * t * t) / 2;
      if (y < 0) break;
      c.globalAlpha = clamp((0.7 - t) * 5);
      pen.shape('#fff', () => c.arc(WORLD.handX + Math.cos(aim.angle) * v * t, -y, Math.max(2.6, 7 - t * 6), 0, 7), 1.8);
    }
    c.globalAlpha = 1;
  }

  function bubble(p, g) {
    const y = -PEOPLE[p.type].h - 46;
    if (p.state === 'call') {
      const left = clamp(p.timer / g.rules.callTime);
      c.save();
      c.translate(p.x, y);
      pen.shape('#fff', () => c.arc(0, 0, 22, 0, 7));
      pen.line('#e0334a', 5.5, () => c.arc(0, 0, 16.5, -Math.PI / 2, -Math.PI / 2 + (1 - left) * Math.PI * 2));
      c.rotate(Math.sin(T * 26) * 0.2);
      pen.line(INK, 5, () => c.arc(4, -4, 9, Math.PI * 0.55, Math.PI * 0.95));
      c.fillStyle = INK;
      pen.circle(-5, -3, 3.6);
      pen.circle(3, 5, 3.6);
      c.restore();
    } else if (p.target >= 0 && p.state !== 'slip') {
      // red: after me. blue: after the neighbour
      const color = p.target ? '#4aa3ff' : '#ff4d4d';
      const hop = calm.matches ? 0 : Math.abs(Math.sin(T * 9)) * 6;
      pen.label(p.target ? '▶' : '◀', p.x, y + 16 - hop, 34, color);
    }
  }

  function effects(dt) {
    for (const f of fx) {
      f.t += dt;
      c.globalAlpha = clamp((f.life - f.t) * 4);
      if (f.kind === 'text') pen.label(f.str, f.x, -f.y - easeOut(f.t / f.life) * 46, f.size * (calm.matches ? 1 : 0.6 + easeOut(f.t / 0.16) * 0.4), f.color);
      else if (f.kind === 'ring') {
        const k = easeOut(f.t / f.life);
        pen.line('#fff', 7 * (1 - k) + 1, () => c.arc(f.x, -f.y, 12 + k * 38, 0, 7));
      } else {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vy -= 900 * dt;
        if (f.y < -8) [f.y, f.vy, f.vx] = [-8, 0, f.vx * 0.4];
        c.fillStyle = f.kind === 'yolk' ? YOLK : WHITE;
        pen.circle(f.x, -f.y, f.size);
      }
    }
    c.globalAlpha = 1;
    fx = fx.filter((f) => f.t < f.life);
  }

  return { resize, reset, draw, onEvent };
}
