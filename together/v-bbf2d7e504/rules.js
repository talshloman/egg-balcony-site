// "Neighbours": two balconies face each other over one street. Rules only: no
// DOM, no drawing, no network. Seat 0 is on the left, seat 1 on the right.
import { WORLD, RULES, PEOPLE, AIR, levelRules } from './src/config.js';
import { airY, touchesAir, nextFlight, flightGap, makeFlight, glide, tickDrone, popped, giveEggs, spill } from './src/air.js';
import { random, throwSpeed, angleTo } from './src/engine.js';

export const W = 1400; // the whole street, from building to building
export const HAND_Y = WORLD.handY[1]; // both live on the second floor
export const WALL = 205; // how far each building reaches into the street
const REACH = 70; // how close to the climber's height an egg on the wall must land
export const AWAY = 8; // seconds a caught player is out
const COMBO = 1.6; // seconds between two neighbours' hits on one person
const SAVE_POINTS = 100;
// One against the other: whoever has more points when the time is up.
export const VERSUS = Object.freeze({
  time: 120,
  level: 25, // seconds between one level and the next
  away: 5, // a caught player is out for less: every second counts
  face: 50, // points for an egg on the other player
  hurt: 1.2, // seconds of wiping it off
  safe: 8, // and then nobody can throw at them again for a while
  hurry: 10, // the last seconds
  search: 1.2, // looking around an empty balcony: going back there now is a mistake
  dodge: 0.45, // seconds between the two balconies a player can jump between
});

export const handX = (seat) => (seat ? W - WORLD.handX : WORLD.handX);
const doorX = (seat) => (seat ? W - WORLD.doorX : WORLD.doorX);
const away = (seat) => (seat ? -1 : 1); // the way out, seen from that building
const emit = (g, type, data) => g.events.push({ type, ...data });

function rulesFor(level, vs) {
  const r = levelRules(level);
  return {
    ...r,
    quota: 10 + 4 * level,
    spawnEvery: r.spawnEvery * 0.8, // two are throwing
    patrolEvery: Math.max(3, 14 - 1.2 * level), // officers come without a call, so there is always somebody to save
    // Seconds on the stairs. Together it is the friend's chance to save; a rival has to run, which takes less.
    climb: vs ? Math.max(2.6, 4.6 - 0.2 * level) : Math.max(3.4, 5.6 - 0.2 * level),
  };
}

export function createTogether(seed, vs = false) {
  const g = {
    vs, hurried: false,
    rand: random(seed), time: 0, level: 1, rules: rulesFor(1, vs), score: 0, levelHits: 0,
    people: [], air: [], airIn: 0, airFirst: null, eggs: [], events: [], policeIn: [], spawnIn: 0.5, patrolIn: 9, nextFor: random(seed ^ 5)() < 0.5 ? 0 : 1, nextId: 1, over: false,
    players: [0, 1].map(() => ({ eggsLeft: RULES.eggs, reload: 0, gap: 0, out: 0, free: 0, hits: 0, saves: 0, caught: 0, points: 0, faces: 0, hurt: 0, safe: 0, floor: 1, move: 0 })),
    combos: 0,
  };
  add(g, 'walker', 560, -1);
  add(g, 'walker', 840, 1);
  return g;
}

function add(g, type, x, dir, target = -1) {
  const p = {
    id: g.nextId++, type, x, dir, target, // target: whose door this one is after, -1 for nobody
    speed: PEOPLE[type].speed * g.rules.speed * (type === 'police' ? 1 : 0.8 + g.rand() * 0.4),
    state: 'walk', timer: 0, hits: 0, umbrella: type === 'granny', splats: 0, look: Math.floor(g.rand() * 1000), walked: 0,
    by: -1, at: -9, // who hit last, and when
  };
  g.people.push(p);
  return p;
}

// Where the throwing hand is now. Rivals move between two floors; friends stay put.
export function handYOf(me) {
  const to = WORLD.handY[me.floor];
  const k = me.move / VERSUS.dodge;
  return k > 0 ? to + (WORLD.handY[1 - me.floor] - to) * k * k * (3 - 2 * k) : to;
}
// Jump to the other balcony, away from an egg. Costs no points, only the time without throwing.
// late: seconds the message spent on the network
export function dodge(g, seat, floor = 1 - g.players[seat].floor, late = 0) {
  const me = g.players[seat];
  if (!g.vs || g.over || me.out > 0 || me.floor === floor || me.move > (late ? 0.2 : 0)) return false;
  Object.assign(me, { floor, move: Math.max(0, VERSUS.dodge - late) });
  emit(g, 'dodge', { seat });
  return true;
}
// An egg about to hit this player, if nobody moves.
export function incoming(g, seat) {
  const me = g.players[seat];
  if (!g.vs || me.out > 0 || me.safe > 0) return null;
  const side = seat ? 28 : -28;
  return g.eggs.find((e) => {
    const t = e.owner === seat ? -1 : (handX(seat) + side - e.x) / e.vx;
    if (t <= 0 || t > 1.6) return false;
    return Math.abs(e.y + e.vy * t - (WORLD.gravity * t * t) / 2 - (WORLD.handY[me.floor] + 12)) < 66;
  }) ?? null;
}

// Somebody on the stairs to the very floor this player is on.
export const hunted = (g, seat) => g.vs && g.people.some((p) => p.state === 'inside' && p.target === seat && p.goal === g.players[seat].floor);

export const isThreat = (p) => p.target >= 0 && ['walk', 'slip', 'angry'].includes(p.state);
export const intruder = (g, seat) => g.people.find((p) => p.state === 'inside' && p.target === seat) ?? null;
// How high on the stairs somebody is, behind the lit windows.
export const climbed = (g, p) => 95 + (HAND_Y - 65) * Math.min(1, Math.max(0, 1 - p.timer / g.rules.climb));
export const canThrow = (me) => !(me.out > 0 || me.hurt > 0 || me.move > 0 || me.reload > 0 || me.gap > 0 || me.eggsLeft <= 0);

// late: seconds this throw spent on the network; the egg has already flown that long
export function throwEgg(g, seat, angle, power, n = 0, late = 0) {
  const me = g.players[seat];
  if (n && me.move < 0.2) me.move = 0; // on the other device this player has already landed
  if (g.over || !canThrow(me)) return false;
  const v = throwSpeed(power);
  const e = { owner: seat, n, x: handX(seat), y: handYOf(me), vx: Math.cos(angle) * v * away(seat), vy: Math.sin(angle) * v, age: 0 };
  g.eggs.push(e);
  spend(me);
  emit(g, 'throw', { seat });
  if (!me.eggsLeft) reload(g, seat);
  if (late > 0) moveEgg(g, e, late);
  return true;
}

// Also used by seat 1 for its own throws, before seat 0 answers.
export function spend(me) {
  if (!(me.free > 0)) me.eggsLeft -= 1;
  me.gap = RULES.throwGap;
}

export function reload(g, seat) {
  const me = g.players[seat];
  if (g.over || me.reload > 0 || me.eggsLeft === RULES.eggs) return;
  me.eggsLeft = 0;
  me.reload = RULES.reloadTime;
}

export function step(g, dt) {
  if (g.over) return;
  g.time += dt;
  for (const [seat, me] of g.players.entries()) tickPlayer(g, seat, me, dt);
  arrivals(g, dt);
  for (const e of g.eggs) if (!e.gone) moveEgg(g, e, dt);
  g.eggs = g.eggs.filter((e) => !e.gone);
  for (const p of g.people) movePerson(g, p, dt);
  flights(g, dt);
  g.people = g.people.filter((p) => p.x > -140 && p.x < W + 140);
  if (g.vs) clock(g);
}

function clock(g) {
  if (!g.hurried && g.time >= VERSUS.time - VERSUS.hurry) {
    g.hurried = true;
    emit(g, 'hurry', {});
  }
  if (g.time >= VERSUS.time) {
    g.over = true;
    emit(g, 'over', {});
  } else if (g.time >= VERSUS.level * g.level) levelUp(g);
}

function tickPlayer(g, seat, me, dt) {
  me.gap = Math.max(0, me.gap - dt);
  me.free = Math.max(0, me.free - dt);
  me.hurt = Math.max(0, me.hurt - dt);
  me.safe = Math.max(0, me.safe - dt);
  me.move = Math.max(0, me.move - dt);
  if (me.reload > 0) {
    me.reload = Math.max(0, me.reload - dt);
    if (!me.reload) me.eggsLeft = RULES.eggs;
  }
  if (me.out > 0) {
    me.out = Math.max(0, me.out - dt);
    if (!me.out) {
      Object.assign(me, { eggsLeft: RULES.eggs, reload: 0 });
      emit(g, 'back', { seat });
    }
  }
}

function arrivals(g, dt) {
  const r = g.rules;
  g.spawnIn -= dt;
  if (g.spawnIn <= 0) {
    g.spawnIn = r.spawnEvery * (0.6 + g.rand() * 0.8);
    if (g.people.filter((p) => p.type !== 'police').length < RULES.maxPeople) {
      const roll = g.rand();
      const left = g.rand() < 0.5;
      add(g, roll < r.mix.granny ? 'granny' : roll < r.mix.granny + r.mix.suit ? 'suit' : 'walker', left ? -60 : W + 60, left ? 1 : -1);
    }
  }
  g.patrolIn -= dt;
  if (g.patrolIn <= 0) {
    g.patrolIn = r.patrolEvery * (g.players.some((p) => p.out > 0) ? 1.7 : 1); // a fair chance to hold on alone
    // Never two for one player in a row, and nobody is after an empty balcony.
    const seat = g.players[g.nextFor].out > 0 ? 1 - g.nextFor : g.nextFor;
    g.nextFor = 1 - g.nextFor;
    sendPolice(g, seat, 0);
  }
  for (const call of g.policeIn) {
    call.t -= dt;
    if (call.t > 0) continue;
    // From the far end: an officer passes under the neighbour on the way to you.
    add(g, 'police', call.seat ? -60 : W + 60, call.seat ? 1 : -1, call.seat);
    emit(g, 'police', { seat: call.seat });
  }
  g.policeIn = g.policeIn.filter((c) => c.t > 0);
}

// ---------- in the air ----------
export function launch(g, type, seat) {
  // A drone comes from the far end, over the neighbour, like an officer does.
  const dir = type === 'drone' ? (seat ? 1 : -1) : g.rand() < 0.5 ? 1 : -1;
  const lead = makeFlight(type, { id: g.nextId++, dir, x: dir > 0 ? -80 : W + 80, handY: HAND_Y, air: g.rules.air, rand: g.rand });
  if (type === 'drone') lead.target = seat;
  g.air.push(lead);
  const n = type === 'bird' ? 1 + Math.floor(g.rand() * Math.min(3, g.level - 1)) : 1;
  for (let i = 1; i < n; i++) g.air.push({ ...lead, id: g.nextId++, x: lead.x - dir * 62 * i, y: lead.y + (i % 2 ? 26 : -8) });
  emit(g, 'flight', { kind: type, seat });
  return lead;
}

function flights(g, dt) {
  const { air } = g.rules;
  const home = () => {
    const seat = g.rand() < 0.5 ? 0 : 1;
    return g.players[seat].out > 0 ? 1 - seat : seat;
  };
  if (g.airFirst && (g.airFirst.in -= dt) <= 0) {
    launch(g, g.airFirst.type, home());
    g.airFirst = null;
  }
  g.airIn -= dt;
  if (g.airIn <= 0) {
    g.airIn = flightGap(air, g.rand) * 0.8; // two are throwing
    const type = nextFlight(air, g.rand);
    if (type && !g.air.some((a) => a.type === type)) launch(g, type, home());
  }
  for (const a of g.air) {
    glide(a, dt);
    if (!tickDrone(a, a.target ? a.x >= W - WORLD.droneX : a.x <= WORLD.droneX)) continue;
    const officers = air.officers + (g.vs ? 0 : 1); // one more than alone: there is a neighbour to help
    for (let i = 0; i < officers; i++) sendPolice(g, a.target, 0.4 + i * 1.3);
    emit(g, 'filmed', { seat: a.target });
  }
  g.air = g.air.filter((a) => a.x > -320 && a.x < W + 320 && a.y < 760);
}

function hitAir(g, a, e) {
  e.gone = true;
  const points = AIR[a.type].points * (1 + Math.floor(Math.abs(a.x - handX(e.owner)) / RULES.distanceStep));
  emit(g, 'pop', { kind: a.type, x: a.x, y: airY(a), points, seat: e.owner, n: e.n, from: a.dir });
  popped(a);
  if (a.type === 'drone') g.air = g.air.filter((o) => o !== a);
  if (a.type === 'plane') {
    for (const [seat, me] of g.players.entries()) if (!(me.out > 0) && (!g.vs || seat === e.owner)) giveEggs(me);
    g.eggs.push(...spill(a, 330, W - 330, HAND_Y).map((s) => ({ ...s, owner: e.owner, n: 0 })));
    emit(g, 'gift', { seat: e.owner });
  }
  win(g, e.owner, points);
}

function sendPolice(g, seat, t) {
  const busy = g.people.filter((p) => p.type === 'police' && (isThreat(p) || p.state === 'inside' || p.state === 'search')).length + g.policeIn.length;
  if (busy < RULES.maxPolice) g.policeIn.push({ seat, t });
}

function moveEgg(g, e, dt) {
  const steps = Math.max(1, Math.ceil((Math.hypot(e.vx, e.vy) * dt) / 12));
  const h = dt / steps;
  const other = 1 - e.owner;
  for (let i = 0; i < steps; i++) {
    e.age += h;
    e.x += e.vx * h;
    e.y += e.vy * h;
    e.vy -= WORLD.gravity * h;
    if (g.vs && hitsPlayer(g, e, other)) return hitPlayer(g, e, other);
    const wall = other ? e.x >= W - WALL : e.x <= WALL;
    if (wall && e.y > 110 && e.y < 640) return hitWall(g, e, other); // lower than that is the pavement in front
    const a = g.air.find((o) => touchesAir(e, o));
    if (a) return hitAir(g, a, e);
    const p = g.people.find((q) => canBeHit(g, q, e.owner) && touches(e, q));
    if (p) return hit(g, p, e);
    if (e.y <= 0) {
      e.gone = true;
      emit(g, 'miss', { x: e.x, seat: e.owner, n: e.n, gift: !!e.gift });
      return e.gift || witness(g, e.x, null, e.owner);
    }
  }
}

// The other player, standing on the balcony.
const hitsPlayer = (g, e, seat) => Math.abs(e.x - handX(seat) - (seat ? 28 : -28)) < 32 && e.y > handYOf(g.players[seat]) - 42 && e.y < handYOf(g.players[seat]) + 66 && !(g.players[seat].out > 0);
function hitPlayer(g, e, seat) {
  e.gone = true;
  const them = g.players[seat];
  const counts = !(them.safe > 0);
  if (counts) {
    Object.assign(them, { hurt: VERSUS.hurt, safe: VERSUS.hurt + VERSUS.safe });
    g.players[e.owner].faces += 1;
    win(g, e.owner, VERSUS.face);
  }
  emit(g, 'face', { x: e.x, y: e.y, seat: e.owner, n: e.n, points: counts ? VERSUS.face : 0 });
}

// The neighbour's building. An egg next to the lit window scares off whoever is climbing there.
function hitWall(g, e, seat) {
  e.gone = true;
  const who = g.people.find((p) => p.state === 'inside' && p.target === seat && Math.abs(climbed(g, p) - e.y) < REACH);
  emit(g, 'wall', { x: e.x, y: e.y, seat: e.owner, n: e.n });
  if (!who || g.vs) return; // rivals do not rescue each other
  who.state = 'flee';
  who.x = doorX(seat) - away(seat) * 30;
  who.dir = away(seat);
  who.speed = 210;
  who.splats += 1;
  who.target = -1;
  g.players[e.owner].saves += 1;
  win(g, e.owner, SAVE_POINTS);
  emit(g, 'save', { x: doorX(seat), y: 190, seat: e.owner, points: SAVE_POINTS });
}

const comboOpen = (g, p, seat) => !g.vs && p.by === 1 - seat && g.time - p.at < COMBO;
const canBeHit = (g, p, seat) => p.state === 'flee' ? comboOpen(g, p, seat) : !['slip', 'inside', 'search'].includes(p.state) || (p.state === 'slip' && comboOpen(g, p, seat));

function touches(e, p) {
  const def = PEOPLE[p.type];
  const half = def.w / 2 + (p.umbrella && e.y > def.h * 0.8 ? 16 : 0);
  return e.y - WORLD.eggRadius <= def.h + (p.umbrella ? 34 : 0) && Math.abs(e.x - p.x) <= half + WORLD.eggRadius;
}

function win(g, seat, points) {
  g.score += points;
  g.levelHits += 1;
  g.players[seat].hits += 1;
  g.players[seat].points += points;
  if (!g.vs && g.levelHits >= g.rules.quota) levelUp(g);
}

function levelUp(g) {
  g.level += 1;
  g.levelHits = 0;
  g.rules = rulesFor(g.level, g.vs);
  const { fresh } = g.rules.air;
  if (fresh) {
    g.airIn = 2 + g.rules.air.every;
    g.airFirst = { type: fresh, in: 1.5 };
  }
  emit(g, 'level', { level: g.level });
}

function hit(g, p, e) {
  e.gone = true;
  const seat = e.owner;
  const at = { x: p.x, y: e.y, id: p.id, from: Math.sign(e.vx) || 1, seat, n: e.n };
  if (p.umbrella) {
    p.umbrella = false;
    p.by = seat;
    p.at = g.time;
    emit(g, 'block', at);
    return e.gift || witness(g, p.x, null, seat);
  }
  const def = PEOPLE[p.type];
  const combo = comboOpen(g, p, seat);
  const stopped = p.state === 'call';
  let base = def.points;
  p.hits += 1;
  p.splats += 1;
  p.by = seat;
  p.at = g.time;
  const flee = () => Object.assign(p, { state: 'flee', target: -1, speed: 210, dir: Math.sign(e.vx) || 1 });
  let last = false;
  if (p.type === 'police') {
    if (p.state !== 'flee') {
      last = p.hits >= def.hits || combo; // the two of us together: gone at once
      if (last) {
        base = def.lastPoints;
        flee();
      } else Object.assign(p, { state: 'slip', timer: RULES.policeSlip });
    }
  } else if (p.type === 'suit' && p.state !== 'angry' && p.state !== 'flee' && !e.gift) {
    Object.assign(p, { state: 'angry', timer: def.shock, target: seat, dir: -away(seat), speed: def.angrySpeed * g.rules.speed });
  } else {
    if (p.state === 'angry') base = def.secondPoints;
    flee();
  }
  const far = e.gift ? 1 : 1 + Math.floor(Math.max(0, Math.abs(p.x - handX(seat))) / RULES.distanceStep);
  const points = base * far * (combo ? 2 : 1) + (stopped ? RULES.callStopBonus : 0);
  if (combo) g.combos += 1;
  win(g, seat, points);
  emit(g, 'hit', { ...at, points, combo, stopped, last });
  if (!e.gift) witness(g, p.x, p, seat);
}

function witness(g, x, except, seat) {
  let callers = g.people.filter((p) => p.state === 'call').length;
  for (const p of g.people) {
    if (callers >= RULES.maxCallers) return;
    if (p === except || p.state !== 'walk' || p.type === 'police' || p.x < 300 || p.x > W - 300) continue;
    if (Math.abs(p.x - x) > RULES.witnessRadius || g.rand() >= g.rules.callChance * PEOPLE[p.type].calls) continue;
    Object.assign(p, { state: 'call', timer: g.rules.callTime, about: seat });
    callers += 1;
    emit(g, 'call', { x: p.x });
  }
}

function movePerson(g, p, dt) {
  if (p.state === 'call') {
    p.timer -= dt;
    if (p.timer <= 0) {
      p.state = 'walk';
      const seat = g.players[p.about].out > 0 ? 1 - p.about : p.about;
      for (let i = 0; i < g.rules.officers; i++) sendPolice(g, seat, RULES.policeDelay + i * 1.3);
    }
    return;
  }
  if (p.state === 'slip') {
    p.timer -= dt;
    if (p.timer <= 0) p.state = 'walk';
    return;
  }
  if (p.state === 'inside') {
    p.timer -= dt;
    if (p.timer > 0) return;
    if (!g.vs || g.players[p.target].floor === p.goal || g.players[p.target].out > 0) return caught(g, p);
    Object.assign(p, { state: 'search', timer: VERSUS.search });
    return emit(g, 'fooled', { seat: p.target });
  }
  if (p.state === 'search') {
    const me = g.players[p.target];
    if (me.floor === p.goal && me.move <= 0 && !(me.out > 0)) return caught(g, p);
    p.timer -= dt;
    if (p.timer <= 0) Object.assign(p, { state: 'leave', dir: away(p.target), x: doorX(p.target), target: -1 });
    return;
  }
  if (p.state === 'angry' && p.timer > 0) {
    p.timer -= dt;
    return;
  }
  p.x += p.dir * p.speed * dt;
  p.walked += p.speed * dt;
  if (!isThreat(p) || (p.target ? p.x < doorX(1) : p.x > doorX(0))) return;
  if (g.players[p.target].out > 0) {
    Object.assign(p, { state: 'leave', target: -1, dir: away(p.target) }); // nobody home
    return;
  }
  Object.assign(p, { state: 'inside', timer: g.rules.climb, goal: g.players[p.target].floor });
  emit(g, 'enter', { seat: p.target, who: p.type });
}

function caught(g, p) {
  const seat = p.target;
  const me = g.players[seat];
  Object.assign(p, { state: 'leave', target: -1, dir: away(seat), x: doorX(seat) });
  if (me.out > 0) return;
  me.out = g.vs ? VERSUS.away : AWAY;
  me.caught += 1;
  emit(g, 'caught', { seat, who: p.type });
  if (!g.vs && g.players[1 - seat].out > 0) {
    g.over = true;
    emit(g, 'over', {});
  }
}

// ---------- over the network ----------
const FIELDS = ['id', 'type', 'x', 'dir', 'speed', 'state', 'timer', 'hits', 'umbrella', 'splats', 'look', 'walked', 'target', 'goal'];
const FLYING = ['id', 'type', 'x', 'y', 'dir', 'speed', 'state', 'timer', 'target', 'age', 'film'];
const round = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);

// What seat 1 needs to draw the game. ack: the last of its throws that counted here.
export function pack(g, events, ack) {
  return {
    k: 's', t: round(g.time), score: g.score, level: g.level, levelHits: g.levelHits, over: g.over, ack, events, combos: g.combos,
    people: g.people.map((p) => FIELDS.map((f) => round(p[f] ?? 0))),
    air: g.air.map((a) => FLYING.map((f) => round(a[f]))),
    eggs: g.eggs.map((e) => [e.owner, e.n, e.x, e.y, e.vx, e.vy, e.age].map(round)),
    players: g.players.map((p) => ({ ...p, reload: round(p.reload), out: round(p.out), gap: round(p.gap), free: round(p.free), hurt: round(p.hurt), safe: round(p.safe), move: round(p.move) })),
  };
}

// Puts a snapshot into seat 1's copy. Small jumps are kept as an offset that fades.
export function unpack(g, s) {
  const old = new Map(g.people.map((p) => [p.id, p]));
  g.people = s.people.map((row) => {
    const p = Object.fromEntries(FIELDS.map((f, i) => [f, row[i]]));
    const was = old.get(p.id);
    const jump = was ? was.x + (was.off ?? 0) - p.x : 0;
    p.off = Math.abs(jump) < 70 ? jump : 0;
    return p;
  });
  g.air = s.air.map((row) => Object.fromEntries(FLYING.map((f, i) => [f, row[i]])));
  const mine = g.eggs.filter((e) => e.owner === 1 && e.n && !s.events.some((v) => v.seat === 1 && v.n === e.n && v.n));
  g.eggs = [...mine, ...s.eggs.filter(([owner, n]) => owner === 0 || !n).map(([owner, n, x, y, vx, vy, age]) => ({ owner, n, x, y, vx, vy, age }))];
  if (s.level !== g.level) g.rules = rulesFor(s.level, g.vs);
  Object.assign(g, { time: s.t, score: s.score, level: s.level, levelHits: s.levelHits, over: s.over, combos: s.combos });
  const kept = g.players[1];
  g.players = s.players;
  const mineNow = g.players[1];
  if (mineNow.floor === kept.floor) mineNow.move = Math.min(mineNow.move, kept.move); // never back on the rope
  // Throws still on their way to seat 0 are already gone from this carton.
  if (g.sent > s.ack && kept.out <= 0 && !s.players[1].out) g.players[1] = { ...s.players[1], eggsLeft: kept.eggsLeft, reload: kept.reload, gap: kept.gap, floor: kept.floor, move: kept.move };
}

// Between snapshots seat 1 only lets things move on. It never decides a hit.
export function coast(g, dt) {
  if (g.over) return;
  g.time += dt;
  for (const p of g.people) {
    p.off = (p.off ?? 0) * Math.exp(-9 * dt);
    const still = ['call', 'slip', 'inside', 'search'].includes(p.state) || (p.state === 'angry' && p.timer > 0);
    p.timer = Math.max(0, p.timer - dt);
    if (still) continue;
    p.x += p.dir * p.speed * dt;
    p.walked += p.speed * dt;
  }
  for (const a of g.air) glide(a, dt);
  for (const e of g.eggs) {
    e.age += dt;
    e.x += e.vx * dt;
    e.y += e.vy * dt - (WORLD.gravity * dt * dt) / 2;
    e.vy -= WORLD.gravity * dt;
  }
  g.eggs = g.eggs.filter((e) => e.y > 0);
  for (const me of g.players) {
    me.gap = Math.max(0, me.gap - dt);
    me.free = Math.max(0, me.free - dt);
    me.hurt = Math.max(0, me.hurt - dt);
    me.safe = Math.max(0, me.safe - dt);
  me.move = Math.max(0, me.move - dt);
    if (me.reload > 0) {
      me.reload = Math.max(0, me.reload - dt);
      if (!me.reload) me.eggsLeft = RULES.eggs;
    }
    me.out = Math.max(0, me.out - dt);
  }
}

// ---------- a neighbour who is always home ----------
// Throws at what matters most: the stairs next door, then officers, callers, anybody.
// Human on purpose: needs a moment to notice trouble, starts off target and
// corrects from throw to throw. Someone who never misses leaves nothing to fear.
export const NEIGHBOUR = { error: 0.085, pace: 1.2, notice: 0.7, crowd: 2 }; // crowd: how much worse the aim is on moving people
export const RIVAL = { error: 0.083, pace: 1.12, crowd: 1.6, jumpy: 0.5 }; // jumpy: how often it jumps away from an egg
export function createBot(seat, { error = 0.05, pace = 1, notice = 0, crowd = 1, seed = 1, saves = true, jumpy = 0 } = {}) {
  const rand = random(seed);
  let wait = 1;
  let seen = null; // the last egg thrown at me
  let jumpIn = 0;
  let heard = 0; // the last one on my stairs
  let alarm = { id: 0, at: 0, off: 0 }; // the intruder being dealt with: noticed when, and how far off the aim still is
  let mine = { floor: 1, move: 0 };
  const solve = (x, y) => {
    for (let power = 0.35; power <= 1; power += 0.05) {
      const angle = angleTo(Math.max(6, Math.abs(x - handX(seat))), y - handYOf(mine), power);
      if (angle !== null) return { angle, power };
    }
    return null;
  };
  return function play(g, dt) {
    wait -= dt;
    mine = g.players[seat];
    const egg = jumpy ? incoming(g, seat) : null;
    if (egg && egg !== seen) {
      seen = egg;
      if (rand() < jumpy) jumpIn = 0.25 + rand() * 0.35;
    }
    const steps = jumpy ? g.people.find((p) => p.state === 'inside' && p.target === seat && p.goal === mine.floor && p.timer < 1.3) : null;
    if (steps && steps.id !== heard) {
      heard = steps.id;
      if (rand() < jumpy) jumpIn = 0.1 + rand() * 0.6;
    }
    if (jumpIn > 0 && (jumpIn -= dt) <= 0) dodge(g, seat);
    const trouble = saves && !g.vs && intruder(g, 1 - seat);
    if (trouble && trouble.id !== alarm.id) {
      alarm = { id: trouble.id, at: g.time + notice * (0.5 + rand()), off: (rand() < 0.5 ? -1 : 1) * error * (0.5 + rand()) };
    }
    if (wait > 0 || g.over || !canThrow(g.players[seat])) return;
    wait = pace * (0.7 + rand() * 0.6);
    const noise = () => (rand() + rand() + rand() - 1.5) * 2 * error;
    let aim;
    let sloppy = 1;
    const drone = g.air.find((a) => a.state === 'film');
    const who = trouble && g.time >= alarm.at ? trouble : null;
    if (who) {
      let y = climbed(g, who);
      for (let i = 0; i < 3; i++) {
        aim = solve(seat ? WALL : W - WALL, y);
        if (!aim) return;
        const flight = (W - WALL - WORLD.handX) / (Math.cos(aim.angle) * throwSpeed(aim.power));
        y = climbed(g, { timer: who.timer - flight });
      }
      aim.angle += alarm.off;
      alarm.off *= 0.4;
    }
    else if (g.vs && !(g.players[1 - seat].safe > 0) && !(g.players[1 - seat].out > 0) && rand() < 0.2) aim = solve(handX(1 - seat), WORLD.handY[g.players[1 - seat].floor] + 20);
    else if (drone && (drone.target === seat || rand() < 0.5)) aim = solve(drone.x, airY(drone));
    else {
      sloppy = crowd;
      const worth = (p) => (isThreat(p) && !(g.vs && p.target !== seat) ? 500 - Math.abs(p.x - doorX(p.target)) * 0.5 : p.state === 'call' ? 300 : 100) - Math.abs(p.x - handX(seat)) * 0.1;
      const p = g.people.filter((q) => canBeHit(g, q, seat) && q.state !== 'flee' && q.x > 90 && q.x < W - 90).sort((a, b) => worth(b) - worth(a))[0];
      if (!p) return;
      const moving = !['call', 'slip'].includes(p.state) && !(p.state === 'angry' && p.timer > 0);
      let x = p.x;
      for (let i = 0; i < 4; i++) {
        aim = solve(x, 60);
        if (!aim) return;
        x = p.x + (moving ? (p.dir * p.speed * Math.abs(x - handX(seat))) / (Math.cos(aim.angle) * throwSpeed(aim.power)) : 0);
      }
    }
    if (aim) throwEgg(g, seat, aim.angle + noise() * sloppy, Math.min(1, aim.power * (1 + noise() * 0.4 * sloppy)));
  };
}
