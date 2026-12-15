// Draws birds, the police drone and the delivery plane, and what is left of them.
import { airY } from './air.js';
import { INK, YOLK, WHITE, clamp } from './pen.js';

export function createFlyers(c, pen, calm) {
  let bits = []; // feathers, falling eggs, a wrecked drone

  // hands: balconies that get eggs from the plane. span: how wide the street is.
  function onEvent(e, hands, span) {
    if (e.type === 'pop' && e.kind === 'bird') {
      for (let i = 0; i < 7; i++) bits.push({ kind: 'feather', x: e.x, y: e.y, vx: Math.random() * 180 - 90, vy: 40 + Math.random() * 90, size: 5 + Math.random() * 4, rot: Math.random() * 6, t: 0, life: 1.6 });
    }
    if (e.type === 'pop' && e.kind === 'drone') bits.push({ kind: 'wreck', x: e.x, y: e.y, vx: e.from * 60, vy: 120, rot: 0, t: 0, life: 1.5 });
    if (e.type === 'gift' && !calm.matches) {
      for (let i = 0; i < 26; i++) bits.push({ kind: 'egg', x: 200 + Math.random() * (span - 400), y: hands[0].y + 55 + Math.random() * 60, vx: 0, vy: -20, t: 0, life: 1.8 });
    }
  }

  function draw(air, T, dt) {
    for (const a of air) flyer(a, T);
    for (const f of bits) bit(f, T, dt);
    c.globalAlpha = 1;
    bits = bits.filter((f) => f.t < f.life);
  }

  function bit(f, T, dt) {
    f.t += dt;
    c.globalAlpha = clamp((f.life - f.t) * 4);
    c.save();
    if (f.kind === 'egg') {
      f.vy -= 500 * dt;
      f.y += f.vy * dt;
      pen.egg(f.x, -f.y, Math.PI / 2, 1);
    } else if (f.kind === 'feather') {
      f.x += (f.vx * Math.exp(-2 * f.t) + Math.sin(f.t * 7 + f.rot) * 40) * dt;
      f.vy = Math.max(-50, f.vy - 150 * dt);
      f.y += f.vy * dt;
      c.translate(f.x, -f.y);
      c.rotate(Math.sin(f.t * 7 + f.rot));
      pen.shape('#dfe5f0', () => c.ellipse(0, 0, f.size, f.size * 0.36, 0, 0, 7), 1.6);
    } else {
      f.x += f.vx * dt;
      f.y = Math.max(14, f.y + f.vy * dt);
      f.vy -= 900 * dt;
      if (f.y > 14) f.rot += 8 * dt;
      c.translate(f.x, -f.y);
      c.rotate(f.rot);
      drone(false, T);
    }
    c.restore();
  }

  function flyer(a, T) {
    c.save();
    c.translate(a.x, -airY(a));
    if (a.type === 'drone') {
      c.rotate(a.state === 'film' ? Math.sin(T * 3) * 0.05 : a.dir * 0.14);
      drone(a.state === 'film', T);
      c.restore();
      if (a.state === 'film') {
        // how long until it calls: the same ring as a phone call
        const left = clamp(a.timer / a.film);
        pen.line('#fff', 9, () => c.arc(a.x, -airY(a), 46, 0, 7));
        pen.line('#e0334a', 6, () => c.arc(a.x, -airY(a), 46, -Math.PI / 2, -Math.PI / 2 + (1 - left) * Math.PI * 2));
      }
      return;
    }
    c.scale(a.dir, 1);
    if (a.type === 'bird') pigeon(a);
    else plane(a, T);
    c.restore();
  }
  function pigeon(a) {
    const flap = calm.matches ? -0.5 : Math.sin(a.age * (a.state === 'leave' ? 30 : 17) + a.id);
    const wing = (color) => pen.shape(color, () => {
      c.moveTo(-9, -2);
      c.quadraticCurveTo(-12, -26 * flap - 4, -24, -30 * flap - 2);
      c.quadraticCurveTo(2, -24 * flap, 9, -2);
      c.closePath();
    }, 2.2);
    wing('#7f8aa3');
    pen.shape('#8e99b3', () => {
      c.moveTo(-16, -3);
      c.lineTo(-33, -7);
      c.lineTo(-32, 5);
      c.closePath();
    }, 2.2);
    pen.shape('#a9b3c9', () => c.ellipse(0, 1, 20, 11, -0.08, 0, 7), 2.4);
    pen.shape('#5fa08f', () => c.ellipse(16, -8, 9, 9, 0, 0, 7), 2.4);
    pen.shape(YOLK, () => {
      c.moveTo(24, -10);
      c.lineTo(34, -6);
      c.lineTo(24, -4);
      c.closePath();
    }, 1.8);
    c.fillStyle = '#fff';
    pen.circle(18, -10, 3.4);
    c.fillStyle = INK;
    pen.circle(19, -10, 1.7);
    c.save();
    c.translate(0, 2);
    wing('#c3cbdc');
    c.restore();
  }
  function drone(on, T) {
    const spin = calm.matches ? 1 : Math.abs(Math.sin(T * 40)) * 0.8 + 0.2;
    for (const x of [-27, 27]) {
      pen.line(INK, 4, () => {
        c.moveTo(0, -2);
        c.lineTo(x, -9);
        c.lineTo(x, -14);
      });
      c.fillStyle = 'rgba(43,37,64,.55)';
      pen.ellipse(x, -15, 17 * spin, 3);
    }
    pen.shape('#2f63b8', () => c.roundRect(-18, -11, 36, 19, 8), 2.6);
    c.fillStyle = '#fff';
    c.fillRect(-16, -3, 32, 4);
    const blink = Math.floor(T * 6) % 2;
    c.fillStyle = blink ? '#ff4d4d' : '#4aa3ff';
    pen.circle(-7, -12, 3.6);
    c.fillStyle = blink ? '#4aa3ff' : '#ff4d4d';
    pen.circle(7, -12, 3.6);
    pen.shape('#1d1a22', () => c.arc(0, 11, 7, 0, 7), 2);
    c.fillStyle = on && blink ? '#ff4d4d' : '#9fd8ff';
    pen.circle(0, 11, 3);
  }
  function plane(a, T) {
    c.rotate(a.state === 'leave' ? -0.2 : Math.sin(a.age * 3 + a.id) * 0.05);
    pen.shape('#e8483f', () => { // tail
      c.moveTo(-40, -4);
      c.lineTo(-54, -24);
      c.lineTo(-40, -24);
      c.lineTo(-26, -6);
      c.closePath();
    });
    pen.shape('#f7c331', () => {
      c.moveTo(-46, 2);
      c.quadraticCurveTo(-30, -15, 12, -15);
      c.quadraticCurveTo(42, -14, 44, 0);
      c.quadraticCurveTo(40, 13, 6, 13);
      c.quadraticCurveTo(-30, 12, -46, 2);
    });
    pen.shape('#bfe9ea', () => c.arc(8, -14, 11, Math.PI, 0), 2.4);
    pen.shape('#e8483f', () => c.roundRect(-20, 0, 40, 8, 4));
    const prop = calm.matches ? 18 : 20 * Math.abs(Math.cos(T * 34)) + 3;
    pen.line(INK, 4, () => {
      c.moveTo(47, -prop);
      c.lineTo(47, prop);
    });
    c.fillStyle = INK;
    pen.circle(46, 0, 4);
    if (a.state === 'leave') return;
    for (const x of [-9, 11]) { // the load
      pen.line(INK, 2, () => {
        c.moveTo(x, 13);
        c.lineTo(x * 0.8, 22);
      });
    }
    pen.shape('#b9c7a5', () => c.roundRect(-16, 22, 34, 14, 4), 2.4);
    for (const x of [-8, 1, 10]) pen.shape(WHITE, () => c.ellipse(x, 22, 4, 5.4, 0, 0, 7), 1.6);
  }

  return { draw, onEvent, reset: () => (bits = []) };
}
