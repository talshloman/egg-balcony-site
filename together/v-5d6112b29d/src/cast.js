// The people: a small skeleton with knees and elbows, and the thrower.
// Poses follow the game state; springs and followers make them move like bodies.
import { PEOPLE, WORLD } from './config.js';
import { INK, YOLK, WHITE, clamp, lerp, easeOut, easeInOut, follow, spring, joint } from './pen.js';

const SHIRTS = ['#f0603a', '#2f93bd', '#8a68bb', '#3fae68', '#ea7fa4', '#f7ab3c'];
const SKINS = ['#f6cda6', '#dca377', '#a9713f', '#f2bd92'];
const HAIR = ['#3b2314', '#1d1a22', '#8a4b22', '#d09a42'];
const PANTS = ['#414c70', '#5a4a6e', '#3c6270'];
const TAU = Math.PI * 2;

// Where a foot is at moment u (0..1) of a step cycle. On the ground it moves back
// exactly as fast as the body moves forward, so feet never slide.
function foot(u, reach, lift) {
  const k = ((u % 1) + 1) % 1;
  if (k < 0.5) return [reach * (1 - 4 * k), 0];
  const s = (k - 0.5) * 2;
  return [reach * (-1 + 2 * easeInOut(s)), -lift * Math.sin(Math.PI * s)];
}

export function createCast(c, pen, calm, sprites) {
  let moods = new Map(); // how each body moves right now, by person id
  const hero = { arm: 0, sway: spring(180, 15), recoil: spring(240, 13), power: 0, duck: 0, thrown: 9, pop: 1 };

  function reset() {
    moods = new Map();
    hero.thrown = 9;
  }

  function mood(p) {
    let m = moods.get(p.id);
    if (!m) {
      m = { face: p.dir, lean: 0, squash: spring(320, 15), tilt: spring(150, 11), hf: null, hb: null, slipT: 0, ages: [], hair: spring(120, 9), state: p.state };
      moods.set(p.id, m);
    }
    return m;
  }

  // An egg just landed on this person, flying in direction from (-1 or 1).
  function onHit(p, from) {
    if (calm.matches) return;
    const m = mood(p);
    m.squash.v = -5.5;
    m.tilt.v = from * 4.2;
    m.hair.v = 14;
  }

  // ---------- people ----------
  // eye: the nearest egg in the air, or null
  function person(p, g, dt, T, eye) {
    const H = PEOPLE[p.type].h;
    const m = mood(p);
    const stunned = p.state === 'angry' && p.timer > 0;
    const run = p.state === 'flee' || (p.state === 'angry' && !stunned);
    const moving = run || ['walk', 'leave', 'inside'].includes(p.state);
    const speed = p.speed || 0;
    if (m.state !== p.state) {
      if (p.state === 'slip') m.slipT = 0;
      m.state = p.state;
    }
    m.slipT += dt;
    while (m.ages.length < p.splats) m.ages.push(0);
    m.ages = m.ages.map((a) => a + dt);
    m.face = follow(m.face, p.dir, 14, dt);
    m.lean = follow(m.lean, run ? 0.26 : moving && speed ? 0.05 : 0, 9, dt);
    const squash = clamp(m.squash.step(dt), -0.3, 0.25);
    const tilt = m.tilt.step(dt);
    const hair = m.hair.step(dt, moving && speed ? -2 : 0);

    const reach = run ? 25 : p.type === 'granny' ? 9 : 15;
    const u = p.walked / (reach * 4) + (p.look % 10) / 10;
    const walk = moving && speed > 0;
    const bob = walk ? Math.abs(Math.cos(u * TAU)) * (run ? 5 : 2.2) : Math.sin(T * 2.2 + p.look) * 0.7;

    // Falling: both feet fly up, the body drops on its back, bounces, then gets up.
    let fall = 0;
    let air = 0;
    if (p.state === 'slip') {
      fall = Math.min(easeInOut(m.slipT / 0.34), easeInOut(p.timer / 0.36));
      if (m.slipT < 0.34) air = Math.sin((m.slipT / 0.34) * Math.PI) * 26;
      else if (m.slipT < 0.56) air = Math.sin(((m.slipT - 0.34) / 0.22) * Math.PI) * 7;
      if (calm.matches) [fall, air] = [1, 0];
    }

    const lane = (p.look % 4) * 3.4; // people walk at slightly different depths
    c.save();
    c.translate(p.x, 5 + lane);
    c.fillStyle = 'rgba(43,37,64,.2)';
    pen.ellipse(fall * 12 * -p.dir, 1, lerp(19, 40, fall) * (1 - air / 60), 4.5);
    c.translate(0, -air - fall * 11);
    const face = Math.abs(m.face) < 0.16 ? 0.16 * Math.sign(m.face || 1) : m.face;
    c.rotate(tilt * (1 - fall) * 0.6);
    c.scale(face * (1 - squash), 1 + squash);
    if (fall) {
      c.translate(H * 0.42 * fall, 0);
      c.rotate((-Math.PI / 2) * fall);
    }
    if (stunned && !calm.matches) c.translate(Math.sin(p.timer * 55) * 1.6, 0);

    const legs = { walker: PANTS[p.look % PANTS.length], granny: '#8b6f9c', suit: '#353d58', police: '#1f3363' }[p.type];
    const body = { walker: SHIRTS[p.look % SHIRTS.length], granny: '#b98ed0', suit: '#4d567a', police: '#2f63b8' }[p.type];
    const skin = SKINS[(p.look >> 1) % SKINS.length];
    const shoes = p.type === 'walker' ? WHITE : INK;
    const hip = -H * 0.38;
    const bone = H * 0.182;

    // legs
    const feet = [0, 0.5].map((half) => {
      if (walk) return foot(u + half, reach, run ? 17 : 8);
      if (fall) return [half ? 9 : -5, half ? Math.sin(m.slipT * 16) * 5 * fall - 6 : Math.cos(m.slipT * 14) * 5 * fall];
      return [half ? -6 : 6, 0];
    });
    const leg = ([x, y]) => {
      const len = Math.max(bone, Math.hypot(x, y - 4 - hip) * 0.505);
      const [kx, ky] = joint(0, hip - bob * 0.5, x, y - 4, len, len, -1);
      pen.limb([0, hip, kx, ky, x, y - 4], legs, 8);
      c.save();
      c.translate(x, y);
      sprites.draw(`shoe${shoes}`, -8, -10, 20, 13, (k, own) => own.shape(shoes, () => k.roundRect(-5, -7, 14, 7, [4, 5, 2, 2]), 2));
      c.restore();
    };
    leg(feet[1]);

    c.translate(0, -bob);
    c.translate(0, hip);
    c.rotate(m.lean);
    c.translate(0, -hip);
    const neck = -H * 0.68;
    const shoulder = neck + 8;

    // hands: where each one wants to be
    const swing = walk ? feet[0][0] * 0.75 : 0;
    let front = [5 - swing, hip + 1 - Math.abs(swing) * 0.25];
    let back = [-3 + swing, hip + 1 - Math.abs(swing) * 0.25];
    if (p.state === 'flee') {
      front = [15 + Math.sin(T * 19 + p.look) * 5, neck - 28];
      back = [-13 + Math.cos(T * 19 + p.look) * 5, neck - 28];
    } else if (p.state === 'angry') front = [27, neck - 8 + Math.sin(T * 24) * 6];
    else if (p.state === 'call') front = [-4, neck - 9]; // phone at the ear
    else if (fall) [front, back] = [[17, neck - 14], [-18, neck - 8]];
    else if (p.umbrella) front = [15, neck + 8];
    else if (p.type === 'police') {
      front = [12 - swing * 0.7, neck + 22];
      back = [2 + swing * 0.7, neck + 24];
    }
    for (const [key, to] of [['hf', front], ['hb', back]]) {
      m[key] ??= [...to];
      m[key] = [follow(m[key][0], to[0], 22, dt), follow(m[key][1], to[1], 22, dt)];
    }
    const arm = (hand, x) => {
      // elbows point back when the hand is down, and away from the face when it is up
      const bend = hand[1] < shoulder && hand[0] < x - 4 ? -1 : 1;
      const len = Math.max(H * 0.125, Math.hypot(hand[0] - x, hand[1] - shoulder) * 0.53);
      const [ex, ey] = joint(x, shoulder, hand[0], hand[1], len, len, bend);
      pen.limb([x, shoulder, ex, ey, hand[0], hand[1]], body, 7);
      c.fillStyle = skin;
      pen.circle(hand[0], hand[1], 3.8);
    };
    arm(m.hb, -5);

    const kind = p.type === 'walker' ? p.look % SHIRTS.length : '';
    sprites.draw(`torso${p.type}${kind}`, -24, neck - 6, 48, hip - neck + 32, (k, own) => torso(k, own, p, body, neck, hip));
    if (p.type !== 'granny') {
      c.save(); // the near leg goes over the shirt hem
      c.translate(0, hip);
      c.rotate(-m.lean);
      c.translate(0, -hip + bob);
      leg(feet[0]);
      c.restore();
    }
    head(p, g, m, neck, skin, hair, T, eye, run || !!fall);

    if (p.state === 'call') pen.shape('#2c2c34', () => c.roundRect(m.hf[0] - 3, m.hf[1] - 11, 7, 16, 2), 1.6);
    if (p.type === 'suit' && p.state === 'walk') {
      const [x, y] = m.hf;
      c.save();
      c.translate(x, y);
      sprites.draw('case', -16, 1, 32, 23, (k, own) => {
        own.shape('#a9683c', () => k.roundRect(-13, 4, 26, 17, 3), 2.2);
        k.fillStyle = YOLK;
        k.fillRect(-2, 9, 4, 4);
      });
      c.restore();
    }
    arm(m.hf, 6);
    if (p.umbrella) umbrella(m.hf[0], m.hf[1], H, Math.sin(u * TAU * 2) * 0.03);
    m.ages.forEach((age, i) => splat([4, -2, 6][i % 3], [neck + 12, neck - 12, neck + 22][i % 3], age));
    c.restore();
    if (fall > 0.95) stars(p.x - p.dir * H * 0.34, -26 + lane, T);
  }

  // Head and shoulders of somebody on the stairs, seen through a window.
  function peek(p, x, y, T) {
    const skin = SKINS[(p.look >> 1) % SKINS.length];
    const neck = -PEOPLE[p.type].h * 0.68;
    c.save();
    c.translate(x, y - neck + 2);
    pen.shape(p.type === 'police' ? '#2f63b8' : '#4d567a', () => c.roundRect(-15, neck - 1, 30, 40, [11, 11, 0, 0]));
    head(p, null, mood(p), neck, skin, 0, T, null, false);
    c.restore();
  }

  function torso(c, pen, p, body, neck, hip) {
    const shape = () => {
      if (p.type === 'granny') {
        c.moveTo(-10, neck + 1);
        c.quadraticCurveTo(0, neck - 3, 10, neck + 1);
        c.quadraticCurveTo(15, hip, 18, hip + 15);
        c.quadraticCurveTo(0, hip + 20, -18, hip + 15);
        c.quadraticCurveTo(-15, hip, -10, neck + 1);
      } else c.roundRect(-13, neck, 27, hip - neck + 5, [11, 11, 5, 5]);
    };
    pen.shape(body, shape);
    c.save();
    c.beginPath();
    shape();
    c.clip();
    c.fillStyle = 'rgba(43,37,64,.14)'; // soft shadow on the far side
    c.fillRect(-20, neck - 4, 13, 70);
    if (p.type === 'walker' && p.look % 3 === 0) {
      c.fillStyle = 'rgba(255,255,255,.6)';
      for (let y = neck + 9; y < hip; y += 9) c.fillRect(-14, y, 30, 3.4);
    }
    if (p.type === 'suit') {
      c.fillStyle = '#fff';
      pen.poly(-2, neck, 13, neck, 7, neck + 17);
      c.fillStyle = '#e0334a';
      pen.poly(4, neck + 3, 9, neck + 3, 7.5, neck + 20);
    }
    if (p.type === 'police') {
      c.fillStyle = '#16203f';
      c.fillRect(-14, hip - 2, 30, 5);
      c.fillStyle = YOLK;
      pen.circle(6, neck + 10, 3.6);
    }
    if (p.type === 'granny') {
      c.fillStyle = 'rgba(255,255,255,.45)';
      for (const [x, y] of [[-6, 12], [6, 18], [-2, 27], [9, 32], [-10, 34]]) pen.circle(x, neck + y, 2);
    }
    c.restore();
  }

  function head(p, g, m, neck, skin, hair, T, eye, shock) {
    const y = neck - 14;
    const tone = p.type === 'granny' ? '#eceaf2' : HAIR[(p.look >> 2) % HAIR.length];
    if (p.type === 'walker' && p.look % 2) {
      // ponytail that swings behind the steps
      c.save();
      c.translate(-13, y - 4);
      c.rotate(0.5 + hair * 0.06 + Math.sin(T * 7 + p.look) * 0.1);
      pen.shape(tone, () => c.ellipse(-5, 5, 5, 11, 0.5, 0, 7), 2.2);
      c.restore();
    }
    sprites.draw(`head${p.type}${p.look % 16}`, -24, y - 28, 52, 50, (k, own) => face(k, own, p, y, skin, tone));
    expression(p, y, T, eye, shock);
  }
  // The part of a head that never changes.
  function face(c, pen, p, y, skin, tone) {
    pen.shape(skin, () => c.ellipse(0, y, 16, 16.5, 0, 0, 7));
    c.fillStyle = 'rgba(240,96,90,.28)';
    pen.circle(9, y + 6, 3.6);
    if (p.type === 'police') {
      pen.shape('#1f3363', () => c.roundRect(-17, y - 21, 33, 13, [11, 11, 3, 3]));
      pen.shape(INK, () => c.roundRect(5, y - 10, 19, 4, 2), 0);
      c.fillStyle = YOLK;
      pen.circle(3, y - 14, 3);
    } else {
      pen.shape(tone, () => {
        c.arc(-1, y - 3, 16.6, Math.PI * 0.86, Math.PI * 1.84);
        c.quadraticCurveTo(2, y - 8, -16, y + 4);
      }, 2.2);
      if (p.type === 'granny') pen.shape(tone, () => c.arc(-11, y - 16, 7.5, 0, 7), 2.2);
    }
  }
  // Eyes and mouth. The eyes follow an egg in the air.
  function expression(p, y, T, eye, shock) {
    let lookX = 1.6;
    let lookY = 0.3;
    let worried = false;
    if (eye && p.state !== 'flee') {
      const dx = (eye.x - p.x) * p.dir;
      const dy = eye.y - 80;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 420) {
        lookX = (dx / d) * 2;
        lookY = -(dy / d) * 2;
        worried = d < 210;
      }
    }
    const blink = (T + p.look * 0.37) % 3.4 < 0.11;
    const mad = p.state === 'angry' || p.type === 'police';
    eyes(6, y - 1, lookX, lookY, blink, mad, worried);
    c.fillStyle = INK;
    if (shock || worried) pen.ellipse(8, y + 9, 3, shock ? 4.2 : 2.6);
    else {
      pen.line(INK, 2, () => {
        if (mad) {
          c.moveTo(4, y + 10);
          c.lineTo(12, y + 8.5);
        } else c.arc(7.5, y + 5.5, 4.2, 0.3, 2.4);
      });
    }
  }

  function eyes(x, y, lookX, lookY, blink, mad, wide) {
    const r = wide ? 5 : 4.3;
    if (blink) {
      pen.line(INK, 2, () => {
        c.moveTo(x - 7, y);
        c.lineTo(x - 2, y);
        c.moveTo(x + 3, y);
        c.lineTo(x + 8, y);
      });
    } else {
      c.fillStyle = '#fff';
      pen.circle(x - 4, y, r);
      pen.circle(x + 5, y, r);
      c.fillStyle = INK;
      pen.circle(x - 4 + lookX, y + lookY, 2.2);
      pen.circle(x + 5 + lookX, y + lookY, 2.2);
      c.fillStyle = '#fff';
      pen.circle(x - 3.4 + lookX, y - 0.7 + lookY, 0.7);
      pen.circle(x + 5.6 + lookX, y - 0.7 + lookY, 0.7);
    }
    if (mad) {
      pen.line(INK, 2.6, () => {
        c.moveTo(x - 9, y - 8);
        c.lineTo(x - 1, y - 4.8);
        c.moveTo(x + 10, y - 8);
        c.lineTo(x + 3, y - 4.8);
      });
    }
  }

  function umbrella(x, y, H, turn) {
    const top = -H - 25;
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.translate(-x, -y);
    pen.line(INK, 3, () => {
      c.moveTo(x, y + 4);
      c.lineTo(x, top);
    });
    c.translate(x, 0);
    sprites.draw(`umbrella${H}`, -54, top - 22, 108, 54, (k, own) => canopy(k, own, 0, top, -H));
    c.restore();
  }
  function canopy(c, pen, x, top, edge) {
    pen.shape('#f0603a', () => {
      c.moveTo(x - 48, edge);
      c.quadraticCurveTo(x - 12, top - 36, x + 24, edge);
      for (const k of [12, 0, -12, -24, -36, -48].map((d) => x + d)) c.quadraticCurveTo(k + 6, edge - 6, k, edge);
    });
    c.fillStyle = 'rgba(255,255,255,.28)';
    c.beginPath();
    c.moveTo(x - 24, edge - 4);
    c.quadraticCurveTo(x - 14, top - 14, x - 10, top - 16);
    c.quadraticCurveTo(x - 6, top - 8, x - 4, edge - 4);
    c.fill();
  }

  // An egg on somebody: pops out, then slowly runs down.
  function splat(x, y, age) {
    const pop = calm.matches ? 1 : age < 0.3 ? 0.6 + easeOut(age / 0.3) * 0.5 - clamp((age - 0.12) / 0.18) * 0.1 : 1;
    const drip = easeOut(age / 2.4) * 15;
    c.save();
    c.translate(x, y);
    c.scale(pop, pop);
    c.fillStyle = WHITE;
    pen.circle(0, 0, 9);
    pen.circle(-8, 4, 5);
    pen.circle(7, 6, 4.4);
    pen.circle(5, -7, 4);
    for (const [dx, width, k] of [[-5, 5, 0.75], [4, 5.5, 1]]) {
      c.beginPath();
      c.roundRect(dx - width / 2, 0, width, 7 + drip * k, width / 2);
      c.fill();
    }
    c.fillStyle = YOLK;
    pen.circle(0, drip * 0.25, 4.8);
    c.fillStyle = 'rgba(255,255,255,.75)';
    pen.circle(-1.6, drip * 0.25 - 1.8, 1.3);
    c.restore();
  }

  function stars(x, y, T) {
    for (let i = 0; i < 3; i++) {
      const a = T * (calm.matches ? 0 : 5) + (i * TAU) / 3;
      const sx = x + Math.cos(a) * 19;
      const sy = y - 13 + Math.sin(a) * 6;
      c.save();
      c.translate(sx, sy);
      sprites.draw('star', -8, -8, 16, 16, (own, ownPen) => ownPen.shape(YOLK, () => {
        for (let k = 0; k < 10; k++) {
          const r = k % 2 ? 2.4 : 5.6;
          const t = (k * Math.PI) / 5 - Math.PI / 2;
          own.lineTo(Math.cos(t) * r, Math.sin(t) * r);
        }
        own.closePath();
      }, 1.4));
      c.restore();
    }
  }

  // ---------- our hero ----------
  const RELEASE = 0.13; // seconds of the forward swing
  function onThrow() {
    hero.thrown = 0;
    if (!calm.matches) hero.recoil.v = 3.4;
  }

  // Draws on the balcony at height y (up is negative), and returns where the hand is.
  function thrower(g, aim, dt, T, y, eye) {
    const kind = g.climb > 0 ? g.move.kind : '';
    const p = kind ? 1 - g.climb / g.move.time : 1;
    if ((kind === 'rope' || kind === 'ladder') && !calm.matches) return climber(g, kind, p, y, T);
    const inside = kind ? (p < 0.35 ? easeInOut(p / 0.35) : p > 0.65 ? easeInOut((1 - p) / 0.35) : 1) : 0;
    if (inside >= 0.98) return;
    hero.thrown += dt;
    hero.power = follow(hero.power, aim ? 0.35 + aim.power * 0.65 : 0, 20, dt);
    hero.duck = follow(hero.duck, g.reload > 0 ? 1 : 0, g.reload > 0 ? 12 : 16, dt);
    hero.pop = follow(hero.pop, g.eggsLeft > 0 && hero.thrown > 0.16 ? 1 : 0, 26, dt);
    const recoil = hero.recoil.step(dt);
    const lean = hero.sway.step(dt, -hero.power * 0.24) + recoil * 0.5;
    const breath = Math.sin(T * 2.4) * 1.1;

    c.save();
    c.translate(212 - inside * 70, y + 46);
    c.globalAlpha = 1 - clamp((inside - 0.6) / 0.38);
    c.translate(0, hero.duck * 24 + (inside ? -Math.abs(Math.sin(p * 30)) * 5 : 0));
    c.rotate(lean);
    c.translate(0, -46);
    // far arm rests on the rail
    pen.limb([-12, -2, -18, 14, 4, 22 - hero.duck * 18], '#e3a97b', 9);
    const shirt = () => c.roundRect(-20, -14 - breath, 41, 66, [16, 16, 8, 8]);
    pen.shape('#fbfbf7', shirt);
    c.save();
    c.beginPath();
    shirt();
    c.clip();
    c.fillStyle = 'rgba(43,37,64,.1)';
    c.fillRect(-22, -20, 15, 80);
    c.fillStyle = '#f1b98d';
    pen.ellipse(6, -14 - breath, 11, 9);
    c.restore();

    // head
    c.save();
    c.translate(0, -16 - breath);
    c.rotate(-lean * 0.55);
    pen.shape('#f1b98d', () => c.ellipse(1, -19, 22, 22.5, 0, 0, 7));
    c.fillStyle = 'rgba(240,96,90,.3)';
    pen.circle(13, -11, 4.5);
    pen.shape('#3b2314', () => {
      c.arc(0, -23, 23, Math.PI * 0.9, Math.PI * 1.86);
      c.quadraticCurveTo(6, -32, -22, -14);
    }, 2.4);
    const aimX = aim ? Math.cos(aim.angle) * 2 : eye ? 2 : 1.6;
    const aimY = aim ? -Math.sin(aim.angle) * 2 : eye ? clamp((-y - eye.y) / 160, -1.8, 2) : 0.6;
    eyes(8, -22, aimX, aimY, !aim && (T + 1) % 3.9 < 0.11, !!aim, false);
    c.save();
    c.translate(12, -10);
    c.rotate(hero.thrown < 0.35 ? -0.16 : 0.04);
    c.fillStyle = '#3b2314';
    pen.ellipse(-4, 0, 7, 3.6);
    pen.ellipse(6, 0, 7, 3.6);
    c.restore();
    if (hero.thrown < 0.4) {
      c.fillStyle = INK;
      pen.ellipse(11, -4, 4, 3.4);
    }
    c.restore();

    // throwing arm: pulled back while aiming, whips over the top on release
    const rest = 0.4;
    const back = aim ? Math.PI + aim.angle * 0.8 + 0.25 : rest;
    if (hero.thrown < RELEASE) hero.arm = lerp(hero.from ?? 2.6, -0.35, easeOut(hero.thrown / RELEASE));
    else if (hero.thrown < 0.3) hero.arm = follow(hero.arm, -0.2, 20, dt);
    else hero.arm = follow(hero.arm, back, 16, dt);
    if (hero.thrown >= RELEASE) hero.from = clamp(hero.arm, 1.6, 3.2);
    const reach = lerp(29, 25 + hero.power * 11, aim ? 1 : 0);
    const hx = 8 + Math.cos(hero.arm) * reach;
    const hy = -3 - Math.sin(hero.arm) * reach;
    const [ex, ey] = joint(8, -3, hx, hy, 19, 19, 1);
    pen.limb([8, -3, ex, ey, hx, hy], '#f1b98d', 10);
    if (hero.pop > 0.05) pen.egg(hx, hy - 6, Math.PI / 2, 1, hero.pop);
    c.restore();
  }

  // Over the rail: down a rope or up a ladder, outside the building.
  function climber(g, kind, p, y, T) {
    const from = -WORLD.handY[g.move.from];
    const top = Math.min(from, y);
    const bottom = Math.max(from, y) + 46;
    const x = 222;
    if (kind === 'rope') {
      const sway = Math.sin(T * 6) * 5 * (1 - p);
      pen.line(INK, 7, () => {
        c.moveTo(x + 10, top + 8);
        c.quadraticCurveTo(x + 10 + sway, (top + bottom) / 2, x + 10 - sway, bottom - 12);
      });
      pen.line('#e3c08a', 3.4, () => {
        c.moveTo(x + 10, top + 8);
        c.quadraticCurveTo(x + 10 + sway, (top + bottom) / 2, x + 10 - sway, bottom - 12);
      });
    } else {
      for (const [color, width] of [[INK, 8], ['#c48d52', 3.6]]) {
        pen.line(color, width, () => {
          for (const side of [-8, 20]) {
            c.moveTo(x + side, top - 6);
            c.lineTo(x + side, bottom);
          }
          for (let r = bottom - 14; r > top; r -= 20) {
            c.moveTo(x - 8, r);
            c.lineTo(x + 20, r);
          }
        });
      }
    }
    const step = Math.sin(p * (kind === 'rope' ? 16 : 26));
    c.save();
    c.translate(x - 6, lerp(from, y, easeInOut(p)));
    c.rotate(kind === 'rope' ? 0.07 * step : 0.04 * step);
    pen.limb([-4, 42, 8, 54 + step * 7, 12, 68 + step * 7], '#4a78ad', 10);
    pen.limb([4, 42, 14, 54 - step * 7, 16, 68 - step * 7], '#4a78ad', 10);
    pen.limb([-8, -4, 4, -16, 14, -34 - step * 8], '#e3a97b', 9);
    pen.shape('#fbfbf7', () => c.roundRect(-19, -14, 38, 60, [16, 16, 8, 8]));
    pen.shape('#f1b98d', () => c.ellipse(0, -35, 22, 22.5, 0, 0, 7));
    pen.shape('#3b2314', () => {
      c.arc(-1, -39, 23, Math.PI * 0.9, Math.PI * 1.86);
      c.quadraticCurveTo(5, -48, -23, -30);
    }, 2.4);
    eyes(8, -38, 1.6, kind === 'rope' ? 1.8 : -1.6, false, false, true);
    c.fillStyle = '#3b2314';
    pen.ellipse(8, -26, 7, 3.6);
    pen.ellipse(17, -26, 5, 3.4);
    pen.limb([8, -2, 18, -14, 16, -28 + step * 8], '#f1b98d', 10);
    c.restore();
  }

  return { reset, person, peek, onHit, onThrow, thrower, umbrella, forget: (id) => moods.delete(id) };
}
