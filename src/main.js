import './compat.js';
import { APP, RULES, WORLDS } from './config.js';
import { createGame, step, throwEgg, startReload, aimAtPoint, intruder, escapes, escape } from './engine.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { createAnalytics } from './analytics.js';
import { audio } from './audio.js';
import { readDuel, writeDuel, duelResult } from './duel.js';
import { T } from './strings.js';
import { keepOffline, installButton } from './install.js';

const $ = (id) => document.getElementById(id);
const KEY = 'egg-balcony:v1';
const STEP = 1 / 60;
const EASY_PACE = 0.65; // accessible mode: the whole street is slower

const saved = load();
const canvas = $('street');
const renderer = createRenderer(canvas);
let duel = readDuel(location.hash); // a friend's challenge, when the link carries one
const world = () => duel?.world ?? saved.world;
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
let game = createGame(newSeed(), world());
let screen = 'start'; // start | play | pause | over
let last = 0;
let pending = 0;
let toastT = 0;
let cheered = false; // passing the target was already celebrated in this round
let freeze = 0; // a blink of stillness when an egg lands, so hits feel heavy
let oldBest = 0; // the record when this round started
let target = 0; // the score to pass: the friend's in a duel, else the record
let beatT = 0; // seconds to the next heartbeat
let closeSaid = false;
let met = new Set(); // flying things already introduced in this round
const CLOSE = 0.8; // share of the target where the heartbeat starts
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
    if (code === 'KeyW') run('up');
    if (code === 'KeyS') run('down');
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
    bestEasy: points(d.bestEasy), // each world and mode has its own record
    bestMarket: points(d.bestMarket),
    bestMarketEasy: points(d.bestMarketEasy),
    world: Object.keys(WORLDS).includes(d.world) ? d.world : 'street',
    easy: d.easy === true,
    sound: d.sound !== false,
    stats: d.stats !== false,
  };
}
const bestKey = () => `best${world() === 'market' ? 'Market' : ''}${saved.easy ? 'Easy' : ''}`;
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

// Phones: the whole screen, sideways. Browser bars leave too little height.
// Where this is not allowed (iPhone, some browsers) the game plays in the page.
async function fillPhone() {
  if (!matchMedia('(pointer: coarse)').matches || document.fullscreenElement) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await globalThis.screen.orientation.lock('landscape');
  } catch {
    /* not supported: keep playing in the page */
  }
}

// Phones only: their own share sheet. Browsers without one get the text copied.
const canShare = () => matchMedia('(pointer: coarse)').matches && !!(navigator.share || navigator.clipboard);
async function share() {
  const result = duel && duelResult(game.score, duel.score).kind;
  const text = result ? T.duel.share[result](game.score, duel.score) : T.shareText(game.score, world(), game.rules.floor + 1);
  // A lost duel passes on the score that still stands.
  const dare = result === 'lost' ? duel : { world: world(), easy: saved.easy, seed: game.seed, score: game.score };
  const url = document.querySelector('link[rel=canonical]').href + writeDuel(dare);
  stats.event('egg_share', { world: world(), duel: !!duel });
  try {
    if (navigator.share) return await navigator.share({ text, url });
  } catch (e) {
    if (e.name === 'AbortError') return; // the player closed the sheet
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    $('btn-share').textContent = T.copied;
  } catch {
    $('btn-share').hidden = true; // neither way is allowed here
  }
}

function newRound() {
  audio.unlock();
  fillPhone();
  game = createGame(duel ? duel.seed : newSeed(), world());
  renderer.reset();
  pending = 0;
  freeze = 0;
  cheered = false;
  toastT = 0;
  oldBest = saved[bestKey()];
  target = duel ? duel.score : oldBest;
  beatT = 0;
  closeSaid = false;
  met = new Set();
  show('play');
  stats.event('egg_round_start', { world: world(), easy: saved.easy, duel: !!duel });
}
// Back to the usual game, on a new street each time.
function leaveDuel() {
  duel = null;
  history.replaceState(null, '', location.pathname + location.search);
  settings();
  if (screen === 'over') return newRound();
  game = createGame(newSeed(), world());
  renderer.reset();
  $('btn-play').focus({ preventScroll: true });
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
  const result = duel && duelResult(game.score, duel.score);
  $('over-title').textContent = result ? T.duel.title[result.kind] : T.caught[game.over.who];
  $('over-score').textContent = game.score;
  $('over-best').textContent = result ? `${T.duel.detail[result.kind](result.gap, duel.score)}${record ? `. ${T.record}` : ''}` : record ? T.record : oldBest ? T.missed(oldBest - game.score, oldBest) : '';
  $('over-accuracy').textContent = `${accuracy}%`;
  $('over-far').textContent = T.meters(Math.round(s.farthest / 20));
  $('over-calls').textContent = s.callsStopped;
  $('btn-share').textContent = T.share;
  $('btn-share').hidden = !game.score || !canShare();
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
    tricks: s.tricks,
    escapes: s.escapes,
    world: world(),
    easy: saved.easy,
    duel: result ? result.kind : 'none',
  });
}

// Saved the moment it is beaten, so leaving in the middle of a round keeps it.
function keepBest() {
  const key = bestKey();
  if (target && !cheered && game.score > target) {
    cheered = true;
    toast(duel ? T.duel.ahead : T.record);
    audio.play('record');
    renderer.celebrate();
  }
  // Points spent on an escape are gone from the record too.
  const best = Math.max(oldBest, game.score);
  if (best !== saved[key]) {
    saved[key] = best;
    save();
  }
  return game.score > oldBest;
}

// The closer to the target, the faster the heart beats.
function heartbeat(dt) {
  const near = target ? game.score / target : 0;
  if (near < CLOSE || game.score > target) return;
  if (!closeSaid) {
    closeSaid = true;
    toast(duel ? T.duel.close : T.close);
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
  renderer.onEvent(e, game);
  audio.play(e.type);
  if (e.trick) audio.play('trick');
  if (e.type === 'hit' && !calm.matches) {
    freeze = e.last ? 0.09 : 0.045;
    $('score').animate([{ transform: 'scale(1.2)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  }
  if (e.stopped) audio.play('stopped');
  if (['hit', 'pop', 'escape'].includes(e.type)) keepBest();
  if (e.type === 'enter') $('say').textContent = T.alarm(e.who, escapes(game), game.escapeCost); // seen in the panel, heard by screen readers
  if (e.type === 'escape' || e.type === 'over') $('say').textContent = '';
  if (e.type === 'fooled') toast(T.fooled[e.who]);
  if (e.type === 'police') toast(T.police);
  if (e.type === 'flight') {
    audio.play(e.kind);
    if (e.kind === 'drone' || !met.has(e.kind)) toast(T.flight[e.kind]); // danger is announced every time
    met.add(e.kind);
  }
  if (e.type === 'filmed') toast(T.filmed);
  if (e.type === 'gift') toast(T.gift);
  if (e.type === 'level') toast(e.climbed ? T.climbed(e.floor + 1) : T.harder);
  if (e.type === 'over') finish();
}

// Write to the page only when the text really changed.
function put(id, text) {
  const el = $(id);
  if (el.textContent !== String(text)) el.textContent = text;
}
function hud() {
  put('score', game.score);
  put('floor', T.floor(game.rules.floor + 1, game.level));
  // The race to the friend's score or to the record, once there is one to beat.
  const beaten = target > 0 && game.score > target;
  $('race').hidden = !target;
  put('best', duel ? T.duel.toBeat(target - game.score) : beaten ? T.record : T.toBest(target - game.score));
  $('race-bar').style.transform = `scaleX(${target ? Math.min(1, game.score / target) : 0})`;
  $('box').classList.toggle('gold', beaten);
  put('goal', T.goal(Math.max(1, game.rules.quota - game.levelHits)));
  $('progress').style.transform = `scaleX(${Math.min(1, game.levelHits / game.rules.quota)})`;
  const box = $('carton');
  box.classList.toggle('free', game.free > 0);
  const label = game.free > 0 ? T.freeEggs : game.reload > 0 ? T.reloading : T.eggs(game.eggsLeft);
  if (box.getAttribute('aria-label') !== label) box.setAttribute('aria-label', label);
  [...box.children].forEach((el, i) => el.classList.toggle('used', i >= game.eggsLeft));
  box.classList.toggle('loading', game.reload > 0);
}

// The way out, shown only while somebody is on the stairs to our floor.
function run(way) {
  if (screen !== 'play' || !escape(game, way)) return;
  input.cancel();
  canvas.focus({ preventScroll: true });
}
function escapePanel() {
  const who = screen === 'play' ? intruder(game) : null;
  const ways = escapes(game);
  const open = !!who && (ways.up || ways.down);
  if (!open && $('escape').contains(document.activeElement)) canvas.focus({ preventScroll: true });
  $('escape').hidden = !open;
  if (!open) return;
  put('escape-title', T.inside[who.type]);
  $('escape-bar').style.transform = `scaleX(${Math.max(0, who.timer / RULES.stairs[who.goal])})`;
  for (const way of ['up', 'down']) {
    const b = $(`btn-${way}`);
    b.hidden = !ways[way];
    b.disabled = ways.missing > 0;
    const price = T.price(game.escapeCost, ways.missing);
    if (b.dataset.price === price) continue;
    b.dataset.price = price;
    const small = document.createElement('small');
    small.textContent = price;
    b.replaceChildren(T.escape[way], small);
  }
}

function toggle(name) {
  saved[name] = !saved[name];
  save();
  settings();
}
function settings() {
  document.querySelector(`[name=world][value=${saved.world}]`).checked = true;
  $('world-hint').hidden = world() !== 'market';
  $('start').classList.toggle('dared', !!duel);
  $('worlds').hidden = !!duel;
  $('dare').hidden = !duel;
  if (duel) $('btn-play').setAttribute('aria-describedby', 'dare');
  else $('btn-play').removeAttribute('aria-describedby');
  if (duel) $('dare-score').textContent = T.duel.dare(duel);
  for (const b of document.querySelectorAll('[data-solo]')) b.hidden = !duel;
  const best = saved[bestKey()];
  $('start-best').textContent = best && !duel ? T.best(best) : '';
  $('easy-hint').hidden = !saved.easy;
  $('install-hint').hidden = true;
  audio.setMuted(!saved.sound);
  for (const b of document.querySelectorAll('[data-toggle]')) b.textContent = T[b.dataset.toggle](saved[b.dataset.toggle]);
}

// People stroll by behind the first screen.
function liveStreet(dt) {
  step(game, dt);
  game.quiet = 0; // no police before the round starts
  game.events.length = 0;
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  if (screen === 'start' && !calm.matches) liveStreet(dt);
  freeze = Math.max(0, freeze - dt);
  if (screen === 'play' && freeze <= 0) {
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
  renderer.draw(game, screen === 'pause' || freeze > 0 ? 0 : dt, screen === 'play' ? input.aim() : null);
  if (screen !== 'start') hud();
  escapePanel();
  requestAnimationFrame(frame);
}

for (let i = 0; i < RULES.eggs; i++) $('carton').append(document.createElement('i'));
$('btn-play').addEventListener('click', newRound);
$('btn-again').addEventListener('click', newRound);
$('btn-share').addEventListener('click', share);
$('btn-restart').addEventListener('click', newRound);
for (const b of document.querySelectorAll('[data-solo]')) b.addEventListener('click', leaveDuel);
addEventListener('hashchange', () => location.reload()); // another challenge opened in this tab
$('btn-resume').addEventListener('click', resume);
$('btn-pause').addEventListener('click', pause);
$('btn-up').addEventListener('click', () => run('up'));
$('btn-down').addEventListener('click', () => run('down'));
$('carton').addEventListener('click', () => {
  if (screen !== 'play') return;
  startReload(game);
  canvas.focus({ preventScroll: true });
});
for (const r of document.querySelectorAll('[name=world]')) {
  r.addEventListener('change', () => {
    saved.world = r.value;
    save();
    settings();
    game = createGame(newSeed(), world());
    renderer.reset();
  });
}
for (const b of document.querySelectorAll('[data-toggle]')) b.addEventListener('click', () => toggle(b.dataset.toggle));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'play') pause();
});
// The frame around the street shows keyboard players where the focus is.
addEventListener('keydown', () => document.documentElement.classList.add('kb'));
addEventListener('pointerdown', () => document.documentElement.classList.remove('kb'));
new ResizeObserver(() => renderer.resize()).observe(canvas);

keepOffline(() => screen === 'start');
installButton($('btn-install'), (how) => {
  $('install-hint').textContent = T.install[how];
  for (const id of ['world-hint', 'easy-hint']) $(id).hidden = true; // one explanation at a time fits a phone
  $('install-hint').hidden = false;
});
settings();
renderer.resize();
show('start');
stats.pageview();
requestAnimationFrame(frame);

// Lets automated checks on this machine read and drive the round.
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  globalThis.__egg = {
    toScreen: renderer.toScreen,
    get game() {
      return game;
    },
  };
}
