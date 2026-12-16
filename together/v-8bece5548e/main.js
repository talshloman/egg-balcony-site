import './src/compat.js';
import { APP, RULES } from './src/config.js';
import { createInput } from './src/input.js';
import { audio } from './src/audio.js';
import { fillPhone } from './src/fullscreen.js';
import { createTogether, createBot, NEIGHBOUR, RIVAL, VERSUS, step, coast, throwEgg, reload, canThrow, pack, unpack, spend, dodge, incoming, hunted, handYOf, handX } from './rules.js';
import { throwSpeed } from './src/engine.js';
import { createRenderer, mirror, mirrorEvent } from './render.js';
import { connect, newCode, CODE } from './net.js';
import { snapshotOk, throwOk, floorOk, timeOk } from './trust.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
// Two windows on one computer have no real network, so one is pretended: ms each way.
const LAG = local ? Number(new URLSearchParams(location.search).get('lag') ?? 45) : 0;
const SERVER = local ? 'ws://127.0.0.1:8787/room/' : `${APP.rooms}/room/`;
const VERSION = /\/v-(\w+)\//.exec(import.meta.url)?.[1] ?? 'source'; // the build puts every version in a folder of its own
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
let gone = false; // but looking at another app
let want = false; // I asked for another round and the neighbour is not here yet
let asked = false; // the neighbour asked, and waits for my answer
let room = null; // the last room, to go back to the same neighbour: { code, versus }
let hints = 3; // how many more times to say where to run
let lead = 0; // who is ahead: 1 me, -1 the rival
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
  [pending, sendIn, outbox, ack, toastT, held, lead, want, asked] = [0, 0, [], 0, 0, null, 0, false, false];
  renderer.reset();
  if (mode === 'bot') bot = createBot(1, { ...(versus ? RIVAL : NEIGHBOUR), seed });
  show('play');
  if (versus) toast('ביצה או שוטר בדרך אליך? הכפתור "לברוח" משמאל');
}

// ---------- two players ----------
const linkOf = (code) => `${location.origin}${location.pathname}${location.search}#${versus ? 'vs' : 'room'}=${code}`;
function join(code) {
  mode = 'net';
  room = { code, versus };
  here = gone = want = asked = false;
  g = createTogether(1, versus);
  $('link').value = linkOf(code);
  waiting('מתחברים...', '', false);
  line = connect(SERVER + code, {
    seat(i, both) {
      if (seat !== i && g.time > 0) g = createTogether(1, versus); // somebody else runs the game now
      seat = i;
      if (both) peer(true);
      else if (screen === 'over' || want) {
        presence(false);
        if (want) asking();
      }
      else if (g.time > 0) peer(false);
      else waiting('מחכים לחבר/ה', 'שלחו את הקישור והשאירו את המסך הזה פתוח. המשחק יתחיל לבד.', true);
    },
    peer,
    message,
    expecting: () => here && !gone,
    full: () => waiting('המשחק מלא', 'כבר יש שני שחקנים בקישור הזה.', false, false),
    lost() {
      want = false;
      waiting('אין חיבור', 'לא הצלחנו להתחבר. בדקו את האינטרנט ונסו שוב עוד מעט.', false, false);
    },
  }, LAG);
}
const canShare = () => matchMedia('(pointer: coarse)').matches && !!navigator.share;
function waiting(title, text, invite, busy = true) {
  $('wait-title').textContent = title;
  $('wait-text').textContent = text;
  for (const id of ['link', 'btn-copy']) $(id).hidden = !invite;
  $('loader').hidden = !busy;
  $('btn-leave').textContent = want ? 'ביטול' : 'חזרה';
  $('btn-copy').textContent = canShare() ? 'לשלוח את ההזמנה' : 'להעתיק קישור';
  show('wait');
}
function presence(on) {
  here = on;
  gone = asked = false;
  note();
}
// ---------- another round: one asks, the other says yes or no ----------
const who = () => (versus ? 'היריב' : 'החבר');
function note(text) {
  $('over-note').hidden = mode !== 'net';
  $('over-note').classList.toggle('asked', asked);
  $('over-note').textContent = text ?? (asked ? `${who()} רוצה עוד סיבוב!` : here && !gone ? `${who()} עדיין כאן` : `${who()} יצא לרגע`);
  $('btn-again').textContent = asked ? 'יאללה!' : 'עוד סיבוב';
  $('btn-no').hidden = !asked;
  $('btn-home').hidden = asked;
}
function again() {
  if (mode === 'bot') return begin(newSeed());
  if (!asked) return ask();
  if (seat === 0) return begin(newSeed());
  want = true;
  line.send({ k: 'yes' });
}
function ask() {
  want = true;
  if (here) line.send({ k: 'ask' });
  asking();
}
function asking() {
  if (here && !gone) waiting(versus ? 'מחכים לתשובה של היריב' : 'מחכים לתשובה של החבר/ה', 'הסיבוב יתחיל ברגע שיגיע אישור.', false);
  else waiting(versus ? 'מחכים שהיריב יחזור' : 'מחכים לחבר/ה', 'הבקשה תישלח ברגע החזרה. נסגר שם המשחק? אותו קישור עדיין עובד.', true);
}
// Back to the results: I changed my mind, or the answer was no.
function results(text) {
  want = false;
  if (!g.over) return waiting(text, 'אפשר להישאר כאן. אם תגיע בקשה לסיבוב, הוא יתחיל לבד.', false, false); // nothing played here yet
  show('over');
  note(text);
}
function onAsk() {
  if (g.time && !g.over) return;
  if (want || !g.time) return seat === 0 ? begin(newSeed()) : line.send({ k: 'yes' }); // both want it
  if (!asked) audio.play('gift');
  asked = true;
  note();
}
function peer(on, ours) {
  presence(on);
  if (!on) {
    if (want) return asking();
    if ((screen !== 'play' && !(screen === 'wait' && g.time > 0))) return;
    if (ours) waiting('החיבור נפל', 'מתחברים מחדש...', false);
    else waiting('החבר התנתק', 'המשחק עצר ומחכה שהוא יחזור. אפשר לשלוח לו שוב את הקישור.', true);
    return;
  }
  line.send({ k: 'version', v: VERSION });
  line.send({ k: 'ping', at: performance.now() });
  if (document.hidden) line.send({ k: 'away', on: true });
  if (want) asking();
  if (!seat) return want && line.send({ k: 'ask' });
  line.send({ k: 'hi', again: want || !g.time, mid: g.time > 0 && !g.over }); // tell seat 0 we are ready, also after a break
}
function message(m) {
  if (m.k === 'ping') return timeOk(m.at) && line.send({ k: 'pong', at: m.at });
  if (m.k === 'pong') {
    if (timeOk(m.at)) trip = Math.min(0.5, Math.max(0, (performance.now() - m.at) / 1000));
    return;
  }
  if (m.k === 'version') {
    if (m.v === VERSION) return;
    line.close();
    here = want = false;
    return waiting('הגרסאות לא זהות', 'יצא עדכון למשחק. רעננו את הדף בשני המכשירים, והמשחק ימשיך באותו קישור.', false, false);
  }
  // The other phone went to another app: nobody plays against an empty balcony.
  if (m.k === 'away') {
    gone = m.on === true;
    if (want) {
      if (!gone) line.send({ k: 'ask' });
      return asking();
    }
    note();
    if (m.on && screen !== 'over') waiting('החבר יצא לרגע', 'המשחק עצר ויחזור יחד איתו.', false);
    else if (!m.on && screen === 'wait' && g.time > 0) show('play');
    return;
  }
  if (m.k === 'ask') return onAsk();
  if (m.k === 'never') {
    asked = false;
    return note();
  }
  if (m.k === 'no') return want && results(`${who()} לא רוצה עוד סיבוב עכשיו`);
  if (seat === 0) {
    if (m.k === 'hi') {
      if (!g.time) return m.again || m.mid ? begin(newSeed()) : ask(); // I came back, they are still looking at the results
      if (!g.over) return show('play');
      if (m.again) {
        if (!want) line.send({ k: 'hold' });
        return onAsk();
      }
      return m.mid && line.send(pack(g, [{ type: 'over' }], ack)); // their line fell just before the end
    }
    if (m.k === 'yes' && want) return begin(newSeed());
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
  if (m.k === 'hold' && screen === 'wait') {
    want = true;
    return asking();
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
  const sound = { save: 'record', wall: 'miss', caught: 'over', back: 'escape', dodge: 'escape', fooled: 'record', face: 'hit', hurry: 'record', flight: e.kind }[e.type] ?? e.type;
  if (e.type !== 'over') audio.play(sound);
  if (e.type === 'hit' && e.combo) audio.play('trick');
  if (g.vs) return handleVersus(e);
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
  if (e.type === 'enter' && !e.seat) toast('עולים אליך! לברוח לקומה אחרת!');
  if (e.type === 'fooled' && !e.seat) toast('ברחת! מחפשים אותך בקומה הלא נכונה');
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
  note();
  show('over');
}
const view = () => (seat ? mirror(g) : g);

function put(id, text) {
  if ($(id).textContent !== String(text)) $(id).textContent = text;
}
// A score that jumps when it grows, so it is noticed from the corner of the eye.
function count(id, points) {
  const grew = points > Number($(id).textContent);
  put(id, points);
  if (grew && !calm.matches) $(id).animate([{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.23, 1, .32, 1)' });
}
function hud(me) {
  $('duel').hidden = !g.vs;
  for (const el of document.querySelectorAll('#box > :not(#duel)')) el.hidden = g.vs;
  if (g.vs) {
    const [mine, theirs] = view().players.map((p) => p.points);
    const left = Math.max(0, Math.ceil(VERSUS.time - g.time));
    count('mine', mine);
    count('theirs', theirs);
    put('clock', `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
    $('clock').classList.toggle('late', left <= VERSUS.hurry);
    $('tug').style.transform = `scaleX(${(mine + 150) / (mine + theirs + 300)})`; // starts in the middle and moves gently
    const now = Math.sign(mine - theirs);
    $('duel').dataset.lead = now;
    if (now && now !== lead) {
      if (lead && toastT <= 0) toast(now > 0 ? 'עברת את היריב!' : 'היריב עבר אותך!');
      lead = now;
    }
    put('dodge-way', me.floor ? '▼' : '▲');
    const egg = !!incoming(view(), 0);
    const danger = !(me.move > 0) && !(me.out > 0) && (egg || hunted(view(), 0));
    if (egg && danger && hints > 0 && toastT <= 0) {
      hints -= 1;
      toast('ביצה בדרך אליך! לברוח!');
    }
    $('btn-dodge').disabled = me.out > 0;
    $('btn-dodge').classList.toggle('now', danger);
    return carton(me);
  }
  put('score', g.score);
  put('level', `שלב ${g.level}`);
  const left = Math.max(1, g.rules.quota - g.levelHits);
  put('goal', left === 1 ? 'עוד פגיעה אחת' : `עוד ${left} פגיעות ביחד`);
  $('progress').style.transform = `scaleX(${Math.min(1, g.levelHits / g.rules.quota)})`;
  carton(me);
}
// Friends: what to do about whoever is on the stairs, for as long as it can still be done.
function rescue(v) {
  if (v.vs || screen !== 'play' || v.players[0].out > 0) return '';
  const at = (seat) => v.people.some((p) => p.state === 'inside' && p.target === seat);
  if (at(1)) return 'עולים אל החבר! זרקו על העיגול!';
  if (!at(0)) return '';
  return v.players[1].out > 0 ? 'עולים אליך, והחבר עוד לא חזר!' : 'עולים אליך! רק החבר יכול להציל';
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
  put('sign', rescue(v));
  requestAnimationFrame(frame);
}

function home() {
  line?.close();
  [line, bot, mode, seat, here, want, asked] = [null, null, '', 0, false, false, false];
  history.replaceState(null, '', location.pathname + location.search);
  g = createTogether(1, versus);
  $('btn-back').hidden = !room;
  $('btn-invite').classList.toggle('primary', !room);
  $('btn-invite').textContent = room ? 'להזמין מישהו אחר' : 'להזמין חבר/ה';
  $('start').querySelector('.links').hidden = !!room;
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
$('btn-back').addEventListener('click', () => {
  fillPhone();
  setVersus(room.versus);
  history.replaceState(null, '', linkOf(room.code));
  join(room.code);
});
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
$('btn-leave').addEventListener('click', () => {
  if (!want || !g.over) return home();
  line.send({ k: 'never' });
  results();
});
$('btn-no').addEventListener('click', () => {
  asked = false;
  line.send({ k: 'no' });
  note();
});
$('btn-home').addEventListener('click', home);
$('btn-again').addEventListener('click', again);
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
