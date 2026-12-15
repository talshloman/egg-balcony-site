import { APP, RULES } from './config.js';
import { createGame, step, throwEgg, startReload, aimAtPoint } from './engine.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { createAnalytics } from './analytics.js';
import { audio } from './audio.js';
import { T } from './strings.js';

const $ = (id) => document.getElementById(id);
const KEY = 'egg-balcony:v1';
const STEP = 1 / 60;
const EASY_PACE = 0.65; // accessible mode: the whole street is slower

const saved = load();
const canvas = $('street');
const renderer = createRenderer(canvas);
let game = createGame(Date.now());
let screen = 'start'; // start | play | pause | over
let last = 0;
let pending = 0;
let toastT = 0;
let oldBest = 0; // the record when this round started
let beatT = 0; // seconds to the next heartbeat
let closeSaid = false;
const CLOSE = 0.8; // share of the record where the heartbeat starts
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const stats = createAnalytics({
  config: APP,
  protocol: () => location.protocol,
  hostname: () => location.hostname,
  enabled: () => saved.stats,
  lang: () => 'he',
  screen: () => `${window.screen.width}x${window.screen.height}`,
});

const input = createInput(canvas, {
  active: () => screen === 'play',
  onThrow: (aim) => throwEgg(game, aim.angle, aim.power),
  // Accessible mode: a tap on a spot throws there, no dragging needed.
  onTap(x, y) {
    if (!saved.easy) return;
    const at = renderer.toWorld(x, y);
    const aim = aimAtPoint(game, at.x, at.y);
    throwEgg(game, aim.angle, aim.power);
  },
  onKey(code) {
    if (code === 'KeyP' || code === 'Escape') {
      if (screen === 'play') pause();
      else if (screen === 'pause') resume();
    }
    if (code === 'KeyR' && screen === 'play') startReload(game);
    if (code === 'KeyM') toggle('sound');
  },
});

function load() {
  let d = {};
  try {
    d = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    /* damaged or blocked storage: start fresh */
  }
  const points = (n) => (Number.isSafeInteger(n) && n > 0 ? n : 0);
  return {
    best: points(d.best),
    bestEasy: points(d.bestEasy), // its own record, so neither mode spoils the other
    easy: d.easy === true,
    sound: d.sound !== false,
    stats: d.stats !== false,
  };
}
const bestKey = () => (saved.easy ? 'bestEasy' : 'best');
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* private mode: play without saving */
  }
}

function show(name) {
  screen = name;
  for (const id of ['start', 'pause', 'over']) $(id).hidden = id !== name;
  $('hud').hidden = name === 'start';
  $('btn-pause').hidden = name !== 'play';
  $('hud').inert = name !== 'play';
  if (name === 'play') canvas.focus({ preventScroll: true });
  else $(name).querySelector('.primary').focus({ preventScroll: true });
}

function newRound() {
  audio.unlock();
  game = createGame(Date.now());
  renderer.reset();
  pending = 0;
  toastT = 0;
  oldBest = saved[bestKey()];
  beatT = 0;
  closeSaid = false;
  show('play');
  stats.event('egg_round_start', { easy: saved.easy });
}
function pause() {
  input.cancel();
  show('pause');
}
function resume() {
  audio.unlock();
  show('play');
}

function finish() {
  input.cancel();
  const s = game.stats;
  const record = keepBest();
  const accuracy = s.thrown ? Math.round((100 * (s.hits + s.blocked)) / s.thrown) : 0;
  $('over-title').textContent = T.caught[game.over.who];
  $('over-score').textContent = game.score;
  $('over-best').textContent = record ? T.record : oldBest ? T.missed(oldBest - game.score, oldBest) : '';
  $('over-accuracy').textContent = `${accuracy}%`;
  $('over-far').textContent = T.meters(Math.round(s.farthest / 20));
  $('over-calls').textContent = s.callsStopped;
  show('over');
  stats.event('egg_round_end', {
    score: game.score,
    level: game.level,
    seconds: Math.round(game.time),
    lostTo: game.over.who,
    accuracy,
    calls: s.calls,
    callsStopped: s.callsStopped,
    policeBeaten: s.police,
    record,
    easy: saved.easy,
  });
}

// Saved the moment it is beaten, so leaving in the middle of a round keeps it.
function keepBest() {
  const key = bestKey();
  if (game.score > saved[key]) {
    if (oldBest && saved[key] === oldBest) {
      toast(T.record);
      audio.play('record');
      renderer.celebrate();
    }
    saved[key] = game.score;
    save();
  }
  return game.score > oldBest;
}

// The closer to the record, the faster the heart beats.
function heartbeat(dt) {
  const near = oldBest ? game.score / oldBest : 0;
  if (near < CLOSE || game.score > oldBest) return;
  if (!closeSaid) {
    closeSaid = true;
    toast(T.close);
  }
  beatT -= dt;
  if (beatT > 0) return;
  beatT = 1 - 0.55 * Math.min(1, (near - CLOSE) / (1 - CLOSE));
  audio.play('heart');
  if (!calm.matches) $('box').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], 260);
}

function toast(text) {
  $('toast').textContent = text;
  toastT = 1.8;
}

function handle(e) {
  renderer.onEvent(e);
  audio.play(e.type);
  if (e.stopped) audio.play('stopped');
  if (e.type === 'hit') keepBest();
  if (e.type === 'police') toast(T.police);
  if (e.type === 'level') toast(e.climbed ? T.climbed(e.level) : T.harder);
  if (e.type === 'over') finish();
}

// Write to the page only when the text really changed.
function put(id, text) {
  const el = $(id);
  if (el.textContent !== String(text)) el.textContent = text;
}
function hud() {
  put('score', game.score);
  put('floor', T.floor(game.level));
  // The race to the record, once there is one to beat.
  const beaten = oldBest > 0 && game.score > oldBest;
  $('race').hidden = !oldBest;
  put('best', beaten ? T.record : T.toBest(oldBest - game.score));
  $('race-bar').style.transform = `scaleX(${oldBest ? Math.min(1, game.score / oldBest) : 0})`;
  $('box').classList.toggle('gold', beaten);
  put('goal', T.goal(Math.max(1, game.rules.quota - game.levelHits)));
  $('progress').style.transform = `scaleX(${Math.min(1, game.levelHits / game.rules.quota)})`;
  const box = $('carton');
  const label = game.reload > 0 ? T.reloading : T.eggs(game.eggsLeft);
  if (box.getAttribute('aria-label') !== label) box.setAttribute('aria-label', label);
  [...box.children].forEach((el, i) => el.classList.toggle('used', i >= game.eggsLeft));
  box.classList.toggle('loading', game.reload > 0);
}

function toggle(name) {
  saved[name] = !saved[name];
  save();
  settings();
}
function settings() {
  const best = saved[bestKey()];
  $('start-best').textContent = best ? T.best(best) : '';
  $('easy-hint').hidden = !saved.easy;
  audio.setMuted(!saved.sound);
  for (const b of document.querySelectorAll('[data-toggle]')) b.textContent = T[b.dataset.toggle](saved[b.dataset.toggle]);
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  if (screen === 'play') {
    pending += dt * (saved.easy ? EASY_PACE : 1);
    while (pending >= STEP && !game.over) {
      step(game, STEP);
      pending -= STEP;
    }
    for (const e of game.events.splice(0)) handle(e);
    if (screen === 'play') heartbeat(dt);
  }
  if (screen !== 'pause') toastT = Math.max(0, toastT - dt);
  $('toast').classList.toggle('on', toastT > 0 && screen === 'play');
  renderer.draw(game, screen === 'pause' ? 0 : dt, screen === 'play' ? input.aim() : null);
  if (screen !== 'start') hud();
  requestAnimationFrame(frame);
}

for (let i = 0; i < RULES.eggs; i++) $('carton').append(document.createElement('i'));
$('btn-play').addEventListener('click', newRound);
$('btn-again').addEventListener('click', newRound);
$('btn-restart').addEventListener('click', newRound);
$('btn-resume').addEventListener('click', resume);
$('btn-pause').addEventListener('click', pause);
$('carton').addEventListener('click', () => {
  if (screen !== 'play') return;
  startReload(game);
  canvas.focus({ preventScroll: true });
});
for (const b of document.querySelectorAll('[data-toggle]')) b.addEventListener('click', () => toggle(b.dataset.toggle));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'play') pause();
});
// The frame around the street shows keyboard players where the focus is.
addEventListener('keydown', () => document.documentElement.classList.add('kb'));
addEventListener('pointerdown', () => document.documentElement.classList.remove('kb'));
new ResizeObserver(() => renderer.resize()).observe(canvas);

settings();
renderer.resize();
show('start');
stats.pageview();
requestAnimationFrame(frame);

// Lets automated checks on this machine read and drive the round.
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  globalThis.__egg = {
    get game() {
      return game;
    },
  };
}
