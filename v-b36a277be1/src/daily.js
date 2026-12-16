// The daily street: one street a day, the same for everybody, with a twist.
// The date alone decides it: no server, and nothing about the player leaves the device.
import { TWISTS } from './config.js';
import { random } from './engine.js';

export const TRIES = 3;
const FIRST = Date.UTC(2026, 11, 16) / 864e5; // street number 1
const NAMES = Object.keys(TWISTS);

// The player's own calendar day, as a number that grows by one each day.
export const dayOf = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5;

// Every twist comes once before any comes again.
function cycle(n) {
  const rand = random(Math.imul(n + 1, 0x9e3779b1));
  const order = [...NAMES];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
function twistOf(day) {
  const n = Math.floor(day / NAMES.length);
  const order = cycle(n);
  if (order[0] === cycle(n - 1).at(-1)) [order[0], order[1]] = [order[1], order[0]]; // never two days in a row
  return order[day - n * NAMES.length];
}

export function dailyOf(day) {
  const seed = Math.imul(day ^ 0x2f6e2b1, 0x9e3779b1) >>> 0;
  const name = twistOf(day);
  const rand = random(seed ^ 0x51ed270b);
  const world = rand() < 0.5 ? 'street' : 'market';
  const twist = { ...TWISTS[name], name };
  if (twist.wind && rand() < 0.5) twist.wind = -twist.wind;
  return { day, number: Math.max(1, day - FIRST + 1), seed, world, twist };
}

// What the device remembers about today. Anything odd, or another day: a fresh start.
export function dailyState(d, day) {
  const n = (v, max) => (Number.isSafeInteger(v) && v >= 0 && v <= max ? v : 0);
  if (!d || d.day !== day) return { day, tries: 0, best: 0, level: 0, who: '', nth: 0, easy: false };
  return { day, tries: n(d.tries, TRIES), best: n(d.best, 9999999), level: n(d.level, 999), who: ['police', 'suit'].includes(d.who) ? d.who : '', nth: n(d.nth, TRIES), easy: d.easy === true };
}

// How long since the last day of playing, as a group and never a date. '' = already counted today.
// known: there is a record from before days were counted
export function comeback(last, today, known) {
  if (!last) return known ? 'before' : 'new';
  const gap = today - last;
  return gap <= 0 ? '' : gap === 1 ? '1' : gap < 7 ? '2-6' : gap < 30 ? '7-29' : '30+';
}

// A friend's result for a day sits after the #, like a duel. Example: #day=gzm-1250
export function readDay(hash) {
  const m = /^#day=([0-9a-z]{1,5})-([1-9]\d{0,6})$/.exec(hash || '');
  return m && { day: parseInt(m[1], 36), score: Number(m[2]) };
}
export const writeDay = ({ day, score }) => `#day=${day.toString(36)}-${score}`;
