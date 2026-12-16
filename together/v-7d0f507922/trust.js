// Nothing the other side sends is believed. Only numbers in range and words
// from our own lists come through, so a tampered phone can at most spoil the
// game: no text, no endless lists, no unknown kinds.
import { PEOPLE } from './src/config.js';

const LIMIT = 1e5;
const num = (v) => typeof v === 'number' && Math.abs(v) <= LIMIT;
const int = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
const word = (list) => (v) => list.includes(v);
const list = (v, max, ok) => Array.isArray(v) && v.length <= max && v.every(ok);
const seatNo = word([0, 1]);

const person = word(Object.keys(PEOPLE));
const flyer = word(['bird', 'drone', 'plane']);
const personState = word(['walk', 'slip', 'angry', 'inside', 'search', 'call', 'flee', 'leave']);
const flyerState = word(['fly', 'film', 'fall', 'leave']);
const ROW = [(v) => int(v, 1e6), person, num, num, num, personState, num, num, (v) => typeof v === 'boolean', num, num, num, word([-1, 0, 1]), seatNo];
const FLY = [(v) => int(v, 1e6), flyer, num, num, num, num, flyerState, num, word([-1, 0, 1]), num, num];
const row = (shape) => (r) => Array.isArray(r) && r.length === shape.length && shape.every((ok, i) => ok(r[i]));

const EVENTS = ['throw', 'back', 'police', 'flight', 'filmed', 'pop', 'gift', 'miss', 'wall', 'save', 'level', 'block', 'hit', 'call', 'enter', 'caught', 'over', 'face', 'hurry', 'dodge', 'fooled'];
const kindOk = (v) => flyer(v) || person(v);
const event = (e) => e !== null && typeof e === 'object' && EVENTS.includes(e.type) && Object.entries(e).every(([k, v]) => k === 'type'
  || (k === 'seat' ? seatNo(v) : k === 'kind' || k === 'who' ? kindOk(v) : typeof v === 'boolean' || num(v)));
const PLAYER = ['eggsLeft', 'reload', 'gap', 'out', 'free', 'hits', 'saves', 'caught', 'points', 'faces', 'hurt', 'safe', 'floor', 'move'];
const player = (p) => p !== null && typeof p === 'object' && Object.keys(p).length === PLAYER.length && PLAYER.every((k) => num(p[k]) && p[k] >= -1) && seatNo(p.floor);

export const snapshotOk = (s) => num(s.t) && s.t >= 0 && int(s.score, 1e9) && int(s.level, 999) && s.level > 0 && int(s.levelHits, 1e4) && int(s.combos, 1e6) && int(s.ack, 1e6)
  && typeof s.over === 'boolean' && list(s.people, 80, row(ROW)) && list(s.air, 20, row(FLY)) && list(s.eggs, 80, (e) => Array.isArray(e) && e.length === 7 && e.every(num))
  && list(s.players, 2, player) && s.players.length === 2 && list(s.events, 120, event);
export const throwOk = (m) => num(m.angle) && num(m.power) && int(m.n, 1e6);
export const floorOk = (m) => seatNo(m.floor) && int(m.n, 1e6);
export const timeOk = (v) => typeof v === 'number' && v >= 0 && v < 1e10;
