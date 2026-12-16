import './src/compat.js';
import { APP, RULES } from './src/config.js';
import { createInput } from './src/input.js';
import { audio } from './src/audio.js';
import { fillPhone } from './src/fullscreen.js';
import { createTogether, createBot, NEIGHBOUR, RIVAL, VERSUS, step, coast, throwEgg, reload, canThrow, pack, unpack, spend, dodge, incoming, handYOf, handX } from './rules.js';
import { throwSpeed } from './src/engine.js';
import { createRenderer, mirror, mirrorEvent } from './render.js';
import { connect, newCode, CODE } from './net.js';
import { snapshotOk, throwOk, floorOk, timeOk } from './trust.js';

const $ = (id) => document.getElementById(id);
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
// Two windows on one computer have no real network, so one is pretended: ms each way.
const LAG = local ? Number(new URLSearchParams(location.search).get('lag') ?? 45) : 0;
const SERVER = local ? 'ws://127.0.0.1:8787/room/' : `${APP.rooms}/room/`;
const STEP = 1 / 60;
const SEND = 1 / 15;

const canvas = $('street');
const renderer = createRenderer(canvas);
let mode = ''; // 'bot' | 'net'
let versus = false; // one against the other
let seat = 0;
let g = createTogether(1, versus);
let bot = null;
let line = null;
let here = false; // the neighbour is on the line
let screen = 'start';
let last = 0;
let pending = 0;
let sendIn = 0;
let outbox = []; // events seat 1 has not heard about
let ack = 0;
let trip = 0.09; // seconds there and back, measured
let toastT = 0;

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
function show(name) {
  screen = name;
  for (const id of ['start', 'join', 'wait', 'over']) $(id).hidden = id !== name;
  $('hud').hidden = name === 'start' || name === 'join' || (name === 'wait' && !g.time);
  if (name === 'play') canvas.focus({ preventScroll: true });
  else $(name).querySelector('.primary:not([hidden])')?.focus({ preventScroll: true });
}
function toast(text) {
  $('toast').textContent = text;
  toastT = 1.7;
}

function begin(seed) {
  audio.unlock();
  g = createTogether(seed, versus);
  g.sent = 0;
  [pending, sendIn, outbox, ack, toastT, held] = [0, 0, [], 0, 0, null];
  renderer.reset();
  if (mode === 'bot') bot = createBot(1, { ...(versus ? RIVAL : NEIGHBOUR), seed });
  show('play');
}

// ---------- two players ----------
const linkOf = (code) => `${location.origin}${location.pathname}${location.search}#${versus ? 'vs' : 'room'}=${code}`;
function join(code) {
  mode = 'net';
  here = false;
  g = createTogether(1, versus);
  $('link').value = linkOf(code);
  waiting('מתחברים...', '', false);
  line = connect(SERVER + code, {
    seat(i, both) {
      seat = i;
      if (both) peer(true);
      else waiting('מחכים לחבר/ה', 'שלחו את הקישור והשאירו את המסך הזה פתוח. המשחק יתחיל לבד.', true);
    },
    peer,
    message,
    full: () => waiting('המשחק מלא', 'כבר יש שני שחקנים בקישור הזה.', false),
    lost: () => waiting('אין חיבור', 'לא הצלחנו להתחבר. בדקו את האינטרנט ונסו שוב עוד מעט.', false),
  }, LAG);
}
const canShare = () => matchMedia('(pointer: coarse)').matches && !!navigator.share;
function waiting(title, text, invite) {
  $('wait-title').textContent = title;
  $('wait-text').textContent = text;
  for (const id of ['link', 'btn-copy']) $(id).hidden = !invite;
  $('btn-copy').textContent = canShare() ? 'לשלוח את ההזמנה' : 'להעתיק קישור';
  show('wait');
}
function peer(on, ours) {
  here = on;
  if (!on) {
    if (screen !== 'play' && !(screen === 'wait' && g.time > 0)) return;
    if (ours) waiting('החיבור נפל', 'מתחברים מחדש...', false);
    else waiting('החבר התנתק', 'המשחק עצר ומחכה שהוא יחזור. אפשר לשלוח לו שוב את הקישור.', true);
    return;
  }
  line.send({ k: 'ping', at: performance.now() });
  if (document.hidden) line.send({ k: 'away', on: true });
  if (seat) return line.send({ k: 'hi' }); // tell seat 0 we are ready, also after a break
}
function message(m) {
  if (m.k === 'ping') return timeOk(m.at) && line.send({ k: 'pong', at: m.at });
  if (m.k === 'pong') {
    if (timeOk(m.at)) trip = Math.min(0.5, Math.max(0, (performance.now() - m.at) / 1000));
    return;
  }
  // The other phone went to another app: nobody plays against an empty balcony.
  if (m.k === 'away') {
    if (m.on && screen !== 'over') waiting('החבר יצא לרגע', 'המשחק עצר ויחזור יחד איתו.', false);
    else if (!m.on && screen === 'wait' && g.time > 0) show('play');
    return;
  }
  if (seat === 0) {
    if (m.k === 'hi') return g.time > 0 && !g.over ? show('play') : begin(newSeed());
    if (m.k === 'again' && g.over) return begin(newSeed());
    if (m.k === 'throw' && throwOk(m)) {
      ack = Math.max(ack, m.n);
      throwEgg(g, 1, m.angle, Math.min(1, Math.max(0, m.power)), m.n, Math.min(0.3, trip));
    }
    if (m.k === 'floor' && floorOk(m)) {
      ack = Math.max(ack, m.n);
      dodge(g, 1, m.floor, Math.min(0.3, trip));
    }
    if (m.k === 'reload') reload(g, 1);
    return;
  }
  if (m.k !== 's' || !snapshotOk(m)) return;
  if (m.t < g.time - 2 || screen === 'wait') {
    const keep = m.t > 1 ? g : null; // a break, not a new round
    if (!keep) begin(1);
    else show('play');
  }
  const was = g.over;
  if (was && !m.over) begin(1);
  unpack(g, m);
  for (const e of m.events) if (!(['throw', 'dodge'].includes(e.type) && e.seat === 1)) handle(mirrorEvent(e));
}

// ---------- playing ----------
const input = createInput(canvas, {
  active: () => screen === 'play',
  onThrow: toss,
  onTap() {},
  onKey(code) {
    if (code === 'KeyR') openCarton();
    if (code === 'KeyW') jump(1);
    if (code === 'KeyS') jump(0);
  },
});
let held = null; // let go in the middle of a jump: thrown on landing
function toss(aim) {
  if (g.players[seat].move > 0) {
    held = aim;
    return;
  }
  if (seat === 0) return throwEgg(g, 0, aim.angle, aim.power);
  if (!canThrow(g.players[1])) return;
  // Ours flies at once; seat 0 decides what it hits.
  const v = throwSpeed(aim.power);
  const n = ++g.sent;
  g.eggs.push({ owner: 1, n, x: handX(1), y: handYOf(g.players[1]), vx: -Math.cos(aim.angle) * v, vy: Math.sin(aim.angle) * v, age: 0 });
  const me = g.players[1];
  spend(me);
  if (!me.eggsLeft) me.reload = RULES.reloadTime;
  line.send({ k: 'throw', angle: aim.angle, power: aim.power, n });
  handle({ type: 'throw', seat: 0 });
}
// To the other balcony, up (1) or down (0).
function jump(floor) {
  if (screen !== 'play' || !dodge(g, seat, floor)) return;
  if (seat === 0) return; // the event tells everybody
  g.events.length = 0; // ours shows at once; seat 0 hears about it
  line.send({ k: 'floor', floor, n: ++g.sent });
  handle({ type: 'dodge', seat: 0 });
}
const other = () => 1 - g.players[seat].floor;
// On touch, not on release: there is no time to lose.
$('btn-dodge').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  jump(other());
});
$('btn-dodge').addEventListener('click', (e) => {
  if (e.detail === 0) jump(other()); // by keyboard
  canvas.focus({ preventScroll: true });
});
function openCarton() {
  if (screen !== 'play') return;
  if (seat === 0) reload(g, 0);
  else line.send({ k: 'reload' });
  canvas.focus({ preventScroll: true });
}

// e is from my side: seat 0 is me, seat 1 is the neighbour
function handle(e) {
  renderer.onEvent(e, view());
  const sound = { save: 'record', wall: 'miss', caught: 'over', back: 'escape', dodge: 'escape', face: 'hit', hurry: 'record', flight: e.kind }[e.type] ?? e.type;
  if (e.type !== 'over') audio.play(sound);
  if (e.type === 'hit' && e.combo) audio.play('trick');
  if (g.vs) return handleVersus(e);
  if (e.type === 'enter') toast(e.seat ? 'עולים אל החבר! זרקו על העיגול!' : 'עולים אליך! רק החבר יכול להציל');
  if (e.type === 'save') toast(e.seat ? 'החבר הציל אותך!' : 'הצלת את החבר!');
  if (e.type === 'flight' && e.kind === 'drone') {
    toast(e.seat ? 'רחפן משטרה בדרך אל החבר! הפילו אותו' : 'רחפן משטרה בדרך אליך! הפילו אותו');
  }
  if (e.type === 'filmed') toast('הרחפן הזעיק שוטרים!');
  if (e.type === 'gift') toast('משלוח! ביצים בלי הגבלה לשניכם');
  if (e.type === 'caught') toast(e.seat ? 'תפסו את החבר! להחזיק 8 שניות' : 'תפסו אותך! החבר מחזיק לבד');
  if (e.type === 'back') toast(e.seat ? 'החבר חזר!' : 'חזרת למרפסת!');
  if (e.type === 'level') toast(`שלב ${e.level}! נהיה חם ברחוב`);
  if (e.type === 'over') finish();
}
function handleVersus(e) {
  if (e.type === 'enter' && !e.seat) toast('עולים אליך! אין מי שיציל');
  if (e.type === 'flight' && e.kind === 'drone' && !e.seat) toast('רחפן משטרה בדרך אליך! הפילו אותו');
  if (e.type === 'filmed' && !e.seat) toast('הרחפן הזעיק שוטרים!');
  if (e.type === 'gift') toast(e.seat ? 'היריב קיבל ביצים בלי הגבלה' : 'משלוח! ביצים בלי הגבלה');
  if (e.type === 'caught') toast(e.seat ? 'תפסו את היריב! זה הזמן לצבור' : `תפסו אותך! חוזרים בעוד ${VERSUS.away} שניות`);
  if (e.type === 'back' && !e.seat) toast('חזרת למרפסת!');
  if (e.type === 'face' && e.points) toast(e.seat ? 'חטפת ביצה בפנים!' : 'ביצה בפנים של היריב!');
  if (e.type === 'hurry') toast(`${VERSUS.hurry} שניות אחרונות!`);
  if (e.type === 'over') finish();
}
function finish() {
  const [me, other] = view().players;
  const lead = me.points - other.points;
  const facts = g.vs
    ? [['היריב', other.points], ['ביצים בפנים', me.faces], ['תפסו אותך', me.caught]]
    : [['הצלת את החבר', me.saves], ['החבר הציל אותך', other.saves], ['פגיעות ביחד', g.combos]];
  $('over-title').textContent = !g.vs ? 'תפסו את שניכם' : lead > 0 ? 'ניצחת!' : lead < 0 ? 'היריב ניצח' : 'תיקו!';
  $('over-score').textContent = g.vs ? me.points : g.score;
  [...document.querySelectorAll('#over dl > div')].forEach((row, i) => [row.children[0].textContent, row.children[1].textContent] = facts[i]);
  input.cancel();
  show('over');
}
const view = () => (seat ? mirror(g) : g);

function put(id, text) {
  if ($(id).textContent !== String(text)) $(id).textContent = text;
}
function hud(me) {
  if (g.vs) {
    const [mine, theirs] = view().players.map((p) => p.points);
    const left = Math.max(0, Math.ceil(VERSUS.time - g.time));
    put('score', mine);
    put('level', `היריב ${theirs}`);
    put('goal', `נשארו ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    $('progress').style.transform = `scaleX(${left / VERSUS.time})`;
    $('box').classList.toggle('gold', mine > theirs);
    put('btn-dodge', me.floor ? '▼ למטה' : '▲ למעלה');
    $('btn-dodge').disabled = me.out > 0;
    $('btn-dodge').classList.toggle('now', !!incoming(view(), 0) && !(me.move > 0));
    return carton(me);
  }
  $('box').classList.remove('gold');
  put('score', g.score);
  put('level', `שלב ${g.level}`);
  const left = Math.max(1, g.rules.quota - g.levelHits);
  put('goal', left === 1 ? 'עוד פגיעה אחת' : `עוד ${left} פגיעות ביחד`);
  $('progress').style.transform = `scaleX(${Math.min(1, g.levelHits / g.rules.quota)})`;
  carton(me);
}
function carton(me) {
  $('carton').classList.toggle('free', me.free > 0);
  const label = me.free > 0 ? 'ביצים בלי הגבלה' : me.reload > 0 ? 'פותח תבנית חדשה' : `נשארו ${me.eggsLeft} ביצים. לחיצה פותחת תבנית חדשה`;
  if ($('carton').getAttribute('aria-label') !== label) $('carton').setAttribute('aria-label', label);
  [...$('carton').children].forEach((el, i) => el.classList.toggle('used', i >= me.eggsLeft));
  $('carton').classList.toggle('loading', me.reload > 0);
}

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  if (held && !(g.players[seat].move > 0)) {
    if (screen === 'play') toss(held);
    held = null;
  }
  if (screen === 'play' && !document.hidden) {
    if (seat) coast(g, dt);
    else {
      pending += dt;
      while (pending >= STEP) {
        if (bot) bot(g, STEP);
        step(g, STEP);
        pending -= STEP;
      }
      const events = g.events.splice(0);
      if (mode === 'net') {
        outbox.push(...events);
        sendIn -= dt;
        if (sendIn <= 0 || g.over) {
          sendIn = SEND;
          line.send(pack(g, outbox, ack));
          outbox = [];
        }
      }
      for (const e of events) handle(e);
    }
  }
  toastT = Math.max(0, toastT - dt);
  $('toast').classList.toggle('on', toastT > 0 && screen === 'play');
  const v = view();
  const me = v.players[0];
  $('btn-dodge').hidden = !v.vs || screen !== 'play';
  renderer.draw(v, screen === 'play' ? dt : 0, screen === 'play' && !me.out ? input.aim() : null);
  if (screen !== 'start') hud(me);
  requestAnimationFrame(frame);
}

function home() {
  line?.close();
  [line, bot, mode, seat] = [null, null, '', 0];
  history.replaceState(null, '', location.pathname + location.search);
  g = createTogether(1, versus);
  show('start');
}

for (let i = 0; i < RULES.eggs; i++) $('carton').append(document.createElement('i'));
$('carton').addEventListener('click', openCarton);
function invite() {
  const code = newCode();
  history.replaceState(null, '', linkOf(code));
  join(code);
}
$('btn-invite').addEventListener('click', invite);
addEventListener('pointerdown', () => audio.unlock()); // whoever came from the game's own button has not tapped here yet
$('btn-bot').addEventListener('click', () => {
  fillPhone();
  mode = 'bot';
  begin(newSeed());
});
$('btn-join').addEventListener('click', () => {
  audio.unlock();
  fillPhone();
  join(CODE.exec(location.hash)[2]);
});
document.addEventListener('visibilitychange', () => here && line?.send({ k: 'away', on: document.hidden }));
canvas.addEventListener('pointerup', () => screen === 'play' && fillPhone()); // whoever invited has not tapped since the friend came
$('btn-copy').addEventListener('click', async () => {
  try {
    if (canShare()) return await navigator.share({ text: versus ? 'אני מאתגר אותך לקרב ביצים! שתי דקות, אני במרפסת ממול.' : 'בואו נזרוק ביצים ביחד! אני במרפסת ממול.', url: $('link').value });
  } catch (e) {
    if (e.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText($('link').value);
    $('btn-copy').textContent = 'הועתק';
  } catch {
    $('link').select();
  }
});
$('btn-leave').addEventListener('click', home);
$('btn-home').addEventListener('click', home);
$('btn-again').addEventListener('click', () => {
  if (mode === 'net' && !here) {
    g = createTogether(1, versus);
    waiting('החבר כבר יצא', 'אפשר לשלוח שוב את הקישור. המשחק יתחיל כשיצטרפו.', true);
  } else if (mode === 'bot' || seat === 0) begin(newSeed());
  else line.send({ k: 'again' });
});
setInterval(() => here && line?.send({ k: 'ping', at: performance.now() }), 3000);
new ResizeObserver(() => renderer.resize()).observe(canvas);
renderer.resize();
for (const id of ['btn-invite', 'btn-bot', 'btn-join']) $(id).disabled = false; // a tap before this point would be lost
show('start');
// The two ways to play: on the first screen, and for whoever opens an invitation.
function setVersus(on) {
  versus = on;
  document.querySelector(`[name=way][value=${on ? 'vs' : 'room'}]`).checked = true;
  for (const el of document.querySelectorAll('[data-way]')) el.hidden = (el.dataset.way === 'vs') !== on;
}
for (const input of document.querySelectorAll('[name=way]')) input.addEventListener('change', () => setVersus(input.value === 'vs'));
const invitation = CODE.exec(location.hash);
setVersus(invitation ? invitation[1] === 'vs' : document.querySelector('[name=way]:checked').value === 'vs');
if (invitation) show('join');
addEventListener('hashchange', () => location.reload()); // another invitation opened in this tab
requestAnimationFrame(frame);

// For the checks on this computer only.
if (local) globalThis.__together = { get g() { return g; }, get seat() { return seat; }, get here() { return here; }, get trip() { return trip; }, view };
