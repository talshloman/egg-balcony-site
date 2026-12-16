// What flies over the street: rules only, shared by the regular game and by
// "neighbours". No DOM, no drawing.
import { AIR, RULES, WORLD } from './config.js';

export const airY = (a) => a.y + Math.sin(a.age * 3 + a.id) * AIR[a.type].sway;
export const canPop = (a) => a.state !== 'leave';
export const touchesAir = (e, a) =>
  canPop(a) && ((e.x - a.x) / (AIR[a.type].rx + WORLD.eggRadius)) ** 2 + ((e.y - airY(a)) / (AIR[a.type].ry + WORLD.eggRadius)) ** 2 < 1;

// Something new always arrives first, right after the level that brings it.
export function nextFlight(air, rand) {
  const kinds = Object.entries(air.kinds).filter(([, share]) => share > 0);
  if (!kinds.length) return null;
  let roll = rand() * kinds.reduce((sum, [, share]) => sum + share, 0);
  return kinds.find(([, share]) => (roll -= share) < 0)?.[0] ?? kinds[0][0];
}
export const flightGap = (air, rand) => air.every * (0.7 + rand() * 0.6);

export function makeFlight(type, { id, dir, x, handY, air, rand }) {
  const def = AIR[type];
  const alt = def.low + rand() * (def.high - def.low); // height compared to the throwing hand
  return { id, type, x, y: height(handY, alt), alt, dir, speed: def.speed * air.speed, state: 'fly', timer: 0, film: air.film, age: 0, target: -1 };
}
const height = (handY, alt) => Math.max(175, handY + alt); // above heads and awnings

// Follows the balcony up and down, so it can always be reached.
export function follow(a, handY, dt) {
  if (a.state !== 'leave') a.y += (height(handY, a.alt) - a.y) * Math.min(1, 2.5 * dt);
}

export function glide(a, dt) {
  a.age += dt;
  a.timer = Math.max(0, a.timer - dt);
  if (a.state !== 'film') a.x += a.dir * a.speed * dt;
  if (a.state === 'leave') a.y += 130 * dt;
}

// near: the drone is close enough to film. True once, when it has called.
export function tickDrone(a, near) {
  if (a.type !== 'drone') return false;
  if (a.state === 'fly' && near) Object.assign(a, { state: 'film', timer: a.film });
  else if (a.state === 'film' && a.timer <= 0) {
    a.state = 'leave';
    return true;
  }
  return false;
}

// After a hit: a drone falls (the caller removes it), birds and planes get away, offended.
export function popped(a) {
  if (a.type !== 'drone') Object.assign(a, { state: 'leave', speed: a.speed * 1.5 });
}
// The plane's load falls over the whole street. Spread by the plane's number, not
// by chance, so two players of one seed still get the same flights.
export const spill = (a, from, to, y) => Array.from({ length: RULES.spilled }, (_, i) => ({
  x: from + ((i + 0.5 + 0.45 * Math.sin(a.id * 7 + i * 5)) * (to - from)) / RULES.spilled,
  y: y + 85 + 30 * Math.sin(a.id + i * 3), vx: 0, vy: -20, age: 0, gift: true,
}));
export const giveEggs = (me) => Object.assign(me, { free: RULES.freeEggs, reload: 0, eggsLeft: RULES.eggs });
