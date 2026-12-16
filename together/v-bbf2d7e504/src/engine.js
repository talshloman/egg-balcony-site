// Game rules only: no DOM, no drawing, no clock. Same seed + same inputs = same game.
import { WORLD, WORLDS, RULES, PEOPLE, AIR, rulesFor } from './config.js';
import { airY, touchesAir, nextFlight, flightGap, makeFlight, follow, glide, tickDrone, popped, giveEggs, spill } from './air.js';

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Passer-by number n is the same for everybody who plays this seed, whatever
// they throw: two friends in a duel meet the same street.
const passerBy = (g) => random(Math.imul(g.seed ^ g.passed++, 0x9e3779b1));

// twist: what is special about a daily street, or null
export function createGame(seed = 1, world = 'street', twist = null) {
  const g = {
    world: WORLDS[world] ? world : 'street',
    seed: seed >>> 0,
    passed: 0, // passers-by so far
    airRand: random(seed ^ 0x5bd1e995), // flights: also the same for both sides of a duel
    rand: random(seed), // whatever depends on the player: calls, officers
    time: 0,
    level: 1,
    twist,
    rules: rulesFor(1, twist),
    score: 0,
    levelHits: 0,
    eggsLeft: RULES.eggs,
    reload: 0,
    gap: 0,
    free: 0, // seconds left of eggs without a limit
    climb: 0, // seconds left on the way to another floor
    move: null, // how: { kind: 'stairs' | 'rope' | 'ladder', from, time }
    escapeCost: RULES.escapeCost,
    spawnIn: 0.4,
    patrolIn: 0,
    quiet: 0, // seconds since the last hit
    policeIn: [], // countdowns of officers already called
    people: [],
    air: [], // birds, drones, planes
    airIn: 0, // seconds to the next one
    airFirst: null, // the newcomer of this level
    eggs: [],
    events: [], // the caller drains this every frame
    over: null,
    nextId: 1,
    stats: { thrown: 0, hits: 0, blocked: 0, calls: 0, callsStopped: 0, police: 0, tricks: 0, escapes: 0, drones: 0, planes: 0, farthest: 0 },
  };
  for (const [x, dir] of [[620, -1], [880, 1]]) addPerson(g, 'walker', x, dir, passerBy(g));
  return g;
}

export const floorOf = (g) => g.rules.floor;
export const viewWidth = (g) => WORLD.viewW[g.rules.floor];
export const hand = (g) => ({ x: WORLD.handX, y: WORLD.handY[g.rules.floor] });
export const multiplier = (x) => 1 + Math.max(0, Math.floor((x - WORLD.handX) / RULES.distanceStep));
export const throwSpeed = (power) => WORLD.minThrow + (WORLD.maxThrow - WORLD.minThrow) * clamp(power, 0, 1);
const CALM = new Set(['flee', 'inside', 'search', 'leave']);
export const isThreat = (p) => p.state === 'angry' || (p.type === 'police' && !CALM.has(p.state));

// Whoever is on the stairs to the balcony we are on, the closest first.
export const intruder = (g) =>
  g.people.filter((p) => p.state === 'inside' && p.goal === g.rules.floor).sort((a, b) => a.timer - b.timer)[0] ?? null;

// Ways out right now. up: ladder, down: rope.
export function escapes(g) {
  const open = !g.over && g.climb <= 0 && !!intruder(g);
  return {
    up: open && g.rules.floor < WORLD.handY.length - 1,
    down: open && g.rules.floor > 0,
    missing: Math.max(0, g.escapeCost - g.score), // points still needed
  };
}

export function escape(g, way) {
  const can = escapes(g);
  if (!can[way] || can.missing) return false;
  const cost = g.escapeCost;
  g.score -= cost;
  g.escapeCost += RULES.escapeStep;
  g.stats.escapes += 1;
  const kind = way === 'up' ? 'ladder' : 'rope';
  goTo(g, g.rules.floor + (way === 'up' ? 1 : -1), kind, way === 'up' ? RULES.ladderTime : RULES.ropeTime);
  emit(g, 'escape', { kind, cost });
  return true;
}

function goTo(g, floor, kind, time) {
  g.move = { kind, from: g.rules.floor, time };
  g.climb = time;
  g.rules = { ...g.rules, floor };
}

// Flattest throw that passes through a point dx ahead and dy above the hand, or null.
export function angleTo(dx, dy, power) {
  const v2 = throwSpeed(power) ** 2;
  const G = WORLD.gravity;
  const root = v2 * v2 - G * (G * dx * dx + 2 * dy * v2);
  return root < 0 ? null : Math.atan2(v2 - Math.sqrt(root), G * dx);
}

export const awningsOf = (g) => (WORLDS[g.world] ?? WORLDS.street).awnings;

const windOf = (g) => g.twist?.wind ?? 0;
// The same, leaning into the wind of the day. time: seconds until the egg gets there
export function aimFor(g, dx, dy, power) {
  let angle = null;
  let time = 0;
  for (let i = 0, reach = dx; i < (windOf(g) ? 8 : 1); i++) {
    angle = angleTo(Math.max(6, reach), dy, power);
    if (angle === null) return null;
    time = Math.max(6, reach) / (Math.cos(angle) * throwSpeed(power));
    reach = dx - (windOf(g) * time * time) / 2;
  }
  return { angle, time };
}

// Does this throw get to targetX without coming down on an awning first?
export function clearPath(g, angle, power, targetX) {
  const from = hand(g);
  const v = throwSpeed(power);
  const vy = Math.sin(angle) * v;
  return awningsOf(g).every((a) => {
    const t = (vy + Math.sqrt(vy * vy + 2 * WORLD.gravity * (from.y - a.y))) / WORLD.gravity;
    const x = from.x + Math.cos(angle) * v * t + (windOf(g) * t * t) / 2;
    return x < a.x0 || x > a.x1 || x > targetX + 20;
  });
}

// The throw that lands on a chosen spot: used when the player taps instead of dragging.
export function aimAtPoint(g, x, y) {
  const from = hand(g);
  const dx = Math.max(6, x - from.x);
  let covered = null;
  for (let power = 0.35; power <= 1.001; power += 0.05) {
    const found = aimFor(g, dx, y - from.y, power);
    if (!found) continue;
    const { angle } = found;
    const aim = { angle, power: Math.min(1, power) };
    if (clearPath(g, angle, aim.power, x)) return aim;
    covered ??= aim;
  }
  return covered ?? { angle: Math.PI / 4, power: 1 }; // out of reach: as far as possible
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function emit(g, type, data) {
  g.events.push({ type, ...data });
}

export function addPerson(g, type, x, dir, rand = g.rand) {
  const def = PEOPLE[type];
  const p = {
    id: g.nextId++,
    type,
    x,
    dir,
    speed: def.speed * g.rules.speed * (type === 'police' ? 1 : 0.8 + rand() * 0.4),
    state: 'walk',
    timer: 0,
    hits: 0,
    umbrella: type === 'granny',
    splats: 0,
    look: Math.floor(rand() * 1000),
    walked: 0,
  };
  g.people.push(p);
  return p;
}

// angle in radians (0 = straight out, positive = up), power 0..1
export function throwEgg(g, angle, power) {
  if (g.over || g.climb > 0 || g.reload > 0 || g.gap > 0 || g.eggsLeft <= 0) return false;
  const from = hand(g);
  const v = throwSpeed(power);
  g.eggs.push({ x: from.x, y: from.y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, age: 0 });
  if (g.free <= 0) g.eggsLeft -= 1;
  g.gap = RULES.throwGap;
  g.stats.thrown += 1;
  emit(g, 'throw');
  if (g.eggsLeft === 0) startReload(g);
  return true;
}

export function startReload(g) {
  if (g.over || g.reload > 0 || g.eggsLeft === RULES.eggs) return false;
  g.eggsLeft = 0;
  g.reload = RULES.reloadTime;
  emit(g, 'reload');
  return true;
}

export function step(g, dt) {
  if (g.over) return;
  g.time += dt;
  g.gap = Math.max(0, g.gap - dt);
  g.free = Math.max(0, g.free - dt);
  if (g.reload > 0) {
    g.reload -= dt;
    if (g.reload <= 0) {
      g.reload = 0;
      g.eggsLeft = RULES.eggs;
      emit(g, 'reloaded');
    }
  }
  if (g.climb > 0) g.climb = Math.max(0, g.climb - dt);
  spawn(g, dt);
  flights(g, dt);
  for (const e of g.eggs) moveEgg(g, e, dt);
  g.eggs = g.eggs.filter((e) => !e.gone);
  for (const p of g.people) {
    movePerson(g, p, dt);
    if (g.over) return;
  }
  const edge = (g.climb > 0 ? Math.max(...WORLD.viewW) : viewWidth(g)) + 160; // nobody vanishes while the view moves
  g.people = g.people.filter((p) => p.x > -130 && p.x < edge);
}

function spawn(g, dt) {
  const r = g.rules;
  const right = viewWidth(g) + 60;
  g.spawnIn -= dt;
  if (g.spawnIn <= 0) {
    const rand = passerBy(g);
    g.spawnIn = r.spawnEvery * (0.6 + rand() * 0.8);
    if (g.people.filter((p) => p.type !== 'police').length < RULES.maxPeople + (g.twist?.people ?? 0)) {
      const roll = rand();
      const type = roll < r.mix.granny ? 'granny' : roll < r.mix.granny + r.mix.suit ? 'suit' : 'walker';
      const fromRight = rand() < 0.6;
      const p = addPerson(g, type, fromRight ? right : -60, fromRight ? -1 : 1, rand);
      if (g.twist?.umbrellas) p.umbrella ||= rand() < g.twist.umbrellas;
    }
  }
  g.quiet += dt;
  if (g.quiet >= RULES.quietPatrol) {
    g.quiet = 0;
    sendPolice(g, 0);
  }
  if (r.patrolEvery) {
    g.patrolIn -= dt;
    if (g.patrolIn <= 0) {
      g.patrolIn = r.patrolEvery;
      sendPolice(g, 0);
    }
  }
  const waiting = [];
  for (const t of g.policeIn) {
    if (t - dt > 0) {
      waiting.push(t - dt);
      continue;
    }
    addPerson(g, 'police', right, -1);
    emit(g, 'police');
  }
  g.policeIn = waiting;
}

// ---------- in the air ----------
export function launch(g, type) {
  // A drone arrives like the officers do: from the far end.
  const dir = type === 'drone' || g.airRand() < 0.5 ? -1 : 1;
  const lead = makeFlight(type, { id: g.nextId++, dir, x: dir < 0 ? viewWidth(g) + 80 : -80, handY: hand(g).y, air: g.rules.air, rand: g.airRand });
  const group = [lead];
  const n = type === 'bird' ? 1 + Math.floor(g.airRand() * Math.min(3, g.level - 1)) : 1;
  for (let i = 1; i < n; i++) group.push({ ...lead, id: g.nextId++, x: lead.x - dir * 62 * i, alt: lead.alt + (i % 2 ? 26 : -8) });
  g.air.push(...group);
  emit(g, 'flight', { kind: type });
  return lead;
}

function flights(g, dt) {
  if (g.airFirst && (g.airFirst.in -= dt) <= 0) {
    launch(g, g.airFirst.type);
    g.airFirst = null;
  }
  g.airIn -= dt;
  if (g.airIn <= 0) {
    const air = g.rules.air;
    g.airIn = flightGap(air, g.airRand);
    const type = nextFlight(air, g.airRand);
    if (type && !g.air.some((a) => a.type === type)) launch(g, type);
  }
  for (const a of g.air) {
    glide(a, dt);
    follow(a, hand(g).y, dt);
    if (!tickDrone(a, a.x <= WORLD.droneX)) continue;
    for (let i = 0; i < g.rules.air.officers; i++) sendPolice(g, 0.4 + i * 1.3);
    emit(g, 'filmed');
  }
  g.air = g.air.filter((a) => a.x > -320 && a.x < Math.max(...WORLD.viewW) + 320 && a.y < 900);
}

function pop(g, a, e) {
  const won = award(g, a, e, AIR[a.type].points);
  emit(g, 'pop', { kind: a.type, x: a.x, y: airY(a), from: a.dir, ...won });
  popped(a);
  if (a.type === 'drone') {
    g.air = g.air.filter((o) => o !== a);
    g.stats.drones += 1;
  }
  if (a.type === 'plane') {
    giveEggs(g);
    g.eggs.push(...spill(a, WORLD.handX + 120, viewWidth(g) - 30, hand(g).y));
    g.stats.planes += 1;
    emit(g, 'gift');
  }
  checkLevel(g);
}

function sendPolice(g, delay) {
  const active = g.people.filter((p) => p.type === 'police' && p.state !== 'flee' && p.state !== 'leave').length;
  if (active + g.policeIn.length < RULES.maxPolice) g.policeIn.push(delay);
}

function moveEgg(g, e, dt) {
  // Substeps shorter than a body, so a fast egg cannot jump through anyone.
  const n = Math.max(1, Math.ceil((Math.hypot(e.vx, e.vy) * dt) / 12));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    e.age += h;
    const above = e.y;
    e.x += e.vx * h;
    e.y += e.vy * h;
    e.vy -= WORLD.gravity * h;
    e.vx += windOf(g) * h;
    const awning = above > e.y && awningsOf(g).find((a) => above > a.y && e.y <= a.y && e.x >= a.x0 && e.x <= a.x1);
    if (awning) {
      emit(g, 'awning', { x: e.x, y: awning.y, splat: !!e.bounced });
      if (e.bounced) {
        e.gone = true;
        witness(g, e.x, null);
        return;
      }
      e.bounced = true;
      e.age = 0;
      e.y = awning.y + 0.1;
      e.vy = Math.max(170, -e.vy * RULES.bounce);
      e.vx *= 0.75;
      continue;
    }
    const flyer = g.air.find((a) => touchesAir(e, a));
    if (flyer) {
      e.gone = true;
      pop(g, flyer, e);
      return;
    }
    const target = g.people.find((p) => canBeHit(p) && touches(e, p));
    if (target) {
      e.gone = true;
      hit(g, target, e);
      return;
    }
    if (e.y <= 0) {
      e.gone = true;
      emit(g, 'miss', { x: e.x, gift: !!e.gift });
      if (!e.gift) witness(g, e.x, null); // nobody blames us for the plane's load
      return;
    }
  }
}

const canBeHit = (p) => !['flee', 'slip', 'inside', 'search'].includes(p.state);

function touches(e, p) {
  const def = PEOPLE[p.type];
  const r = WORLD.eggRadius;
  const top = def.h + (p.umbrella ? 34 : 0);
  const half = def.w / 2 + (p.umbrella && e.y > def.h * 0.8 ? 16 : 0);
  return e.y - r <= top && Math.abs(e.x - p.x) <= half + r;
}

function award(g, p, e, base) {
  const mult = e.gift ? 1 : multiplier(p.x) * (e.bounced ? RULES.trick : 1);
  const points = base * mult;
  if (e.bounced) g.stats.tricks += 1;
  g.score += points;
  g.levelHits += 1;
  g.quiet = 0;
  if (e.gift) return { points, mult }; // not our aim
  g.stats.hits += 1;
  g.stats.farthest = Math.max(g.stats.farthest, Math.round(p.x - WORLD.handX));
  return { points, mult };
}

function hit(g, p, e) {
  const def = PEOPLE[p.type];
  const at = { x: p.x, y: e.y, who: p.type, id: p.id, from: Math.sign(e.vx) || 1, trick: !!e.bounced };
  if (p.umbrella) {
    p.umbrella = false;
    if (!e.gift) g.stats.blocked += 1;
    emit(g, 'block', at);
    if (!e.gift) witness(g, p.x, null);
    return;
  }
  p.hits += 1;
  p.splats += 1;
  if (p.type === 'police') {
    const last = p.hits >= def.hits;
    const won = award(g, p, e, last ? def.lastPoints : def.points);
    if (last) {
      flee(p);
      g.stats.police += 1;
    } else {
      p.state = 'slip';
      p.dir = -1; // an officer who was leaving is after us again
      p.timer = RULES.policeSlip;
    }
    emit(g, 'hit', { ...at, ...won, last });
  } else if (p.type === 'suit' && p.state !== 'angry' && !e.gift) { // a present makes nobody angry at us
    const stopped = stopCall(g, p);
    emit(g, 'hit', { ...at, ...award(g, p, e, def.points), stopped });
    p.state = 'angry';
    p.timer = def.shock; // stands stunned first, so a close hit is not an instant loss
    p.dir = -1;
    p.speed = def.angrySpeed * g.rules.speed;
    emit(g, 'angry', at);
  } else {
    const stopped = stopCall(g, p);
    const won = award(g, p, e, p.state === 'angry' ? def.secondPoints : def.points);
    emit(g, 'hit', { ...at, ...won, stopped });
    flee(p);
  }
  if (!e.gift) witness(g, p.x, p);
  checkLevel(g);
}

function stopCall(g, p) {
  if (p.state !== 'call') return false;
  g.score += RULES.callStopBonus;
  g.stats.callsStopped += 1;
  return true;
}

function flee(p) {
  p.state = 'flee';
  p.dir = 1; // always away from the building
  p.speed = 210;
}

// People near a landing egg may stop and phone the police.
function witness(g, x, except) {
  let callers = g.people.filter((p) => p.state === 'call').length;
  for (const p of g.people) {
    if (callers >= RULES.maxCallers) return;
    if (p === except || p.state !== 'walk' || p.type === 'police') continue;
    if (p.x < WORLD.handX + 60 || p.x > viewWidth(g) - 30) continue; // only where the player can answer
    if (Math.abs(p.x - x) > RULES.witnessRadius) continue;
    if (g.rand() >= g.rules.callChance * PEOPLE[p.type].calls) continue;
    p.state = 'call';
    p.timer = g.rules.callTime;
    callers += 1;
    g.stats.calls += 1;
    emit(g, 'call', { x: p.x, id: p.id });
  }
}

function movePerson(g, p, dt) {
  if (p.state === 'call') {
    p.timer -= dt;
    if (p.timer <= 0) {
      p.state = 'walk';
      for (let i = 0; i < g.rules.officers; i++) sendPolice(g, RULES.policeDelay + i * 1.3);
      emit(g, 'called', { x: p.x });
    }
    return;
  }
  if (p.state === 'slip') {
    p.timer -= dt;
    if (p.timer <= 0) p.state = 'walk';
    return;
  }
  if (p.state === 'angry' && p.timer > 0) {
    p.timer -= dt;
    return;
  }
  if (p.state === 'inside' || p.state === 'search') return indoors(g, p, dt);
  p.x += p.dir * p.speed * dt;
  p.walked += p.speed * dt;
  if (isThreat(p) && p.x <= WORLD.doorX) {
    p.state = 'inside';
    p.goal = g.rules.floor; // heads for the balcony we are on now
    p.timer = RULES.stairs[p.goal];
    emit(g, 'enter', { who: p.type });
  }
}

// Up the stairs. Finds us only if we are still on the same floor.
function indoors(g, p, dt) {
  if (p.x > WORLD.stairsX) {
    p.x = Math.max(WORLD.stairsX, p.x - p.speed * dt);
    p.walked += p.speed * dt;
  }
  p.timer -= dt;
  if (p.timer > 0) return;
  if (p.state === 'inside' && p.goal === g.rules.floor) {
    g.over = { who: p.type, time: g.time };
    emit(g, 'over', { who: p.type });
  } else if (p.state === 'inside') {
    p.state = 'search';
    p.timer = RULES.searchTime;
    emit(g, 'fooled', { who: p.type });
  } else {
    // nobody here: back to strolling, away from the building
    p.state = p.type === 'police' ? 'leave' : 'walk';
    p.timer = 0;
    p.x = WORLD.stairsX;
    p.dir = 1;
    p.speed = PEOPLE[p.type].speed * g.rules.speed;
  }
}

function checkLevel(g) {
  if (g.levelHits < g.rules.quota) return;
  const before = g.rules.floor;
  g.level += 1;
  g.levelHits = 0;
  g.rules = { ...rulesFor(g.level, g.twist), floor: before };
  g.eggsLeft = RULES.eggs;
  g.reload = 0;
  const { fresh } = g.rules.air; // a new kind shows itself first, once the climb is over
  if (fresh) {
    g.airIn = 4 + g.rules.air.every;
    g.airFirst = { type: fresh, in: 3 };
  }
  if (g.rules.patrolEvery && !g.patrolIn) g.patrolIn = g.rules.patrolEvery;
  const climbed = before < WORLD.handY.length - 1; // one floor up from wherever we are
  if (climbed) goTo(g, before + 1, 'stairs', RULES.climbTime);
  emit(g, 'level', { level: g.level, climbed, floor: g.rules.floor });
}
