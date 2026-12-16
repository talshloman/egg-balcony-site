// Places: the pink building, and what stands around it in each world.
import { WORLD, WORLDS, RULES } from './config.js';
import { INK, YOLK, clamp, spring } from './pen.js';

const SKY = {
  street: ['#4fb8de', '#a9def0', '#e6f7ee'],
  market: ['#f7a35c', '#ffd08a', '#fff0cf'],
};
const FAR = {
  street: { wall: '#a6d4dd', light: '#c6e7e8', roof: '#8fc2cc', haze: '#bfe3e6' },
  market: { wall: '#e7bd84', light: '#f8dcab', roof: '#d3a267', haze: '#f3d3a0' },
};
const BLOCKS = [[330, 150, 190], [500, 120, 270], [640, 170, 165], [830, 130, 240], [980, 180, 180], [1180, 130, 290], [1330, 170, 200], [1520, 150, 250], [1690, 180, 175]];
const CLOTH = [['#e8483f', '#fff6e6'], ['#1f8a8c', '#fff6e6'], ['#f2a11f', '#fff6e6'], ['#6a55b0', '#fff6e6']];
const FRUIT = [['#e8483f', '#f7932c', '#8bbf3f'], ['#f7c331', '#7d4fa0', '#e8483f'], ['#8bbf3f', '#f7932c', '#f7c331'], ['#7d4fa0', '#8bbf3f', '#e8483f']];

export function createScenery(c, pen, sprites) {
  const dents = WORLDS.market.awnings.map(() => ({ s: spring(190, 9), x: 0 }));

  function dent(x, strength) {
    const i = WORLDS.market.awnings.findIndex((a) => x >= a.x0 && x <= a.x1);
    if (i < 0) return;
    dents[i].x = x;
    dents[i].s.v = strength;
  }

  function sky(world, w, h, s, T) {
    const [a, b, d] = SKY[world];
    const grad = c.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, a);
    grad.addColorStop(0.55, b);
    grad.addColorStop(1, d);
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);
    const [sx, sy, r] = [w * 0.83, h * 0.19, 46 * s];
    const glow = c.createRadialGradient(sx, sy, r * 0.5, sx, sy, r * 4);
    glow.addColorStop(0, 'rgba(255,247,207,.75)');
    glow.addColorStop(1, 'rgba(255,247,207,0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff7cf';
    pen.circle(sx, sy, r);
    c.fillStyle = 'rgba(255,255,255,.8)';
    for (const [x, y, size, v] of [[0.3, 0.13, 26, 5], [0.62, 0.25, 19, 8], [0.95, 0.36, 23, 6]]) {
      const span = w + 240 * s;
      const cx = ((x * w + T * v * s) % span) - 60 * s;
      const q = size * s;
      c.beginPath();
      c.roundRect(cx - q * 1.9, h * y, q * 3.8, q * 0.95, q * 0.5);
      c.fill();
      pen.circle(cx - q * 0.6, h * y, q * 0.8);
      pen.circle(cx + q * 0.5, h * y - q * 0.15, q);
    }
  }

  // Far houses move less than the street when the camera pulls back: depth.
  function backdrop(world, view, T) {
    const col = FAR[world];
    const slide = (view - WORLD.viewW[0]) * 0.05;
    c.fillStyle = col.haze;
    for (let x = 200; x < 1900; x += 150) c.fillRect(x - slide * 1.6, -150 - ((x * 7) % 130), 120, 300);
    c.save();
    c.translate(-slide, 0);
    sprites.draw(`blocks${world}`, 320, -320, 1560, 320, (k) => blocks(k, world, col));
    c.restore();
    if (world === 'street') for (const x of [440, 790, 1130, 1470]) tree(x, T);
    else lights(T);
  }
  function blocks(c, world, col) {
    for (const [x, bw, bh] of BLOCKS) {
      c.fillStyle = col.wall;
      c.beginPath();
      c.roundRect(x, -bh, bw, bh, [world === 'market' ? 26 : 5, world === 'market' ? 26 : 5, 0, 0]);
      c.fill();
      c.fillStyle = col.light;
      for (let wy = -bh + 24; wy < -55; wy += 42) {
        for (let wx = x + 16; wx < x + bw - 20; wx += 34) {
          c.beginPath();
          c.roundRect(wx, wy, 16, 22, world === 'market' ? [8, 8, 0, 0] : 3);
          c.fill();
        }
      }
      if (world === 'street') {
        c.fillStyle = col.roof;
        c.fillRect(x + bw * 0.6, -bh - 15, 26, 10);
        c.fillRect(x + bw * 0.6 + 3, -bh - 6, 4, 6);
      }
    }
  }

  function tree(x, T) {
    const sway = Math.sin(T * 0.9 + x) * 3;
    pen.line('#7a5a3f', 11, () => {
      c.moveTo(x, 0);
      c.quadraticCurveTo(x, -50, x + sway * 0.5, -84);
    });
    const leaf = (dx, dy, r, k) => pen.circle(x + dx + sway * k, dy, r);
    c.fillStyle = '#3f9160';
    leaf(0, -106, 42, 0.8);
    leaf(-33, -90, 27, 0.6);
    leaf(33, -92, 28, 0.7);
    c.fillStyle = '#58b179';
    leaf(-7, -116, 30, 1);
    leaf(24, -100, 18, 0.9);
    c.fillStyle = '#7bcb94';
    leaf(-14, -126, 13, 1.15);
  }

  // String lights over the market.
  function lights(T) {
    for (let x = 190; x < 1800; x += 230) {
      const sag = 34 + Math.sin(T * 1.1 + x) * 3;
      const at = (k) => [x + 230 * k, -262 + 4 * sag * k * (1 - k)];
      pen.line('rgba(43,37,64,.55)', 2, () => {
        c.moveTo(x, -262);
        c.quadraticCurveTo(x + 115, -262 + sag * 2, x + 230, -262);
      });
      for (let i = 1; i < 7; i++) {
        const [lx, ly] = at(i / 7);
        c.fillStyle = 'rgba(255,214,110,.35)';
        pen.circle(lx, ly + 7, 11);
        c.fillStyle = ['#ffe08a', '#ff9f6e', '#9fe0c8'][(i + x) % 3];
        pen.circle(lx, ly + 7, 4.6);
      }
    }
  }

  function street(world) {
    const market = world === 'market';
    c.fillStyle = market ? '#ecd2a2' : '#d8dde2';
    c.fillRect(-50, 0, 3000, 28);
    c.fillStyle = market ? '#d9b67e' : '#b9c1c9';
    for (let x = 0; x < 2900; x += 60) c.fillRect(x, 0, 2, 24);
    if (market) for (let x = 30; x < 1900; x += 60) c.fillRect(x, 12, 2, 14);
    for (let i = 0; i < 40; i++) {
      c.fillStyle = market ? (i % 2 ? '#cfa066' : '#e0b87c') : i % 2 ? '#f5f5f0' : '#3f7cac';
      c.fillRect(-50 + i * 80, 21, 80, 9);
    }
    c.fillStyle = market ? '#8a6f63' : '#565d70';
    c.fillRect(-50, 30, 3000, 200);
    c.fillStyle = 'rgba(43,37,64,.2)';
    c.fillRect(-50, 30, 3000, 5);
    c.fillStyle = market ? 'rgba(255,240,207,.25)' : '#e9e6d8';
    for (let x = 10; x < 2900; x += 110) {
      c.beginPath();
      c.roundRect(x, 60, 56, 5, 2.5);
      c.fill();
    }
  }

  function distanceMarks(view) {
    for (let m = 2; m <= 6; m++) {
      const x = WORLD.handX + (m - 1) * RULES.distanceStep;
      if (x > view - 25) break;
      c.fillStyle = YOLK;
      c.fillRect(x - 2, 0, 4, 21);
      pen.label(`×${m}`, x, 54, 24, YOLK);
    }
  }

  // Market stalls: posts and crates behind the people, cloth in front of them.
  const stalls = () => sprites.draw('stalls', 490, -160, 1040, 165, paintStalls);
  function paintStalls(c, pen) {
    WORLDS.market.awnings.forEach((a, i) => {
      const w = a.x1 - a.x0;
      pen.line(INK, 7, () => {
        for (const x of [a.x0 + 7, a.x1 - 7]) {
          c.moveTo(x, 0);
          c.lineTo(x, -a.y);
        }
      });
      pen.line('#b98a55', 3.4, () => {
        for (const x of [a.x0 + 7, a.x1 - 7]) {
          c.moveTo(x, 0);
          c.lineTo(x, -a.y);
        }
      });
      FRUIT[i].forEach((color, k) => {
        const x = a.x0 + 8 + (k * (w - 16)) / 3;
        const cw = (w - 22) / 3;
        for (let n = 0; n < 4; n++) {
          pen.shape(color, () => c.arc(x + 6 + (n * (cw - 12)) / 3, -54 - (n % 2) * 5, 7, 0, 7), 1.8);
        }
        pen.shape('#c48d52', () => c.roundRect(x, -52, cw, 20, 3), 2.2);
      });
      pen.shape('#a8703f', () => c.roundRect(a.x0 + 4, -33, w - 8, 33, 3), 2.4);
      c.fillStyle = 'rgba(43,37,64,.15)';
      c.fillRect(a.x0 + 6, -16, w - 12, 3);
    });
  }
  function awnings(dt, T) {
    WORLDS.market.awnings.forEach((a, i) => {
      const d = dents[i];
      const sag = clamp(d.s.step(dt), -16, 26);
      const n = 6;
      const step = (a.x1 - a.x0) / n;
      const x = (k) => a.x0 - 8 + (k * (a.x1 - a.x0 + 16)) / n;
      // the cloth sinks where the egg landed
      const y = (k) => -a.y + sag * Math.exp(-(((x(k) - d.x) / 42) ** 2));
      const back = (k) => a.x0 + 8 + (k * (a.x1 - a.x0 - 16)) / n;
      const hem = (k) => 15 + Math.sin(T * 2 + k + i) * 1.5;
      for (let k = 0; k < n; k++) {
        pen.shape(CLOTH[i][k % 2], () => {
          c.moveTo(back(k), -a.y - 24 + sag * 0.15);
          c.lineTo(back(k + 1), -a.y - 24 + sag * 0.15);
          c.lineTo(x(k + 1), y(k + 1));
          c.lineTo(x(k + 1), y(k + 1) + hem(k) - 6);
          c.quadraticCurveTo(x(k) + step / 2, y(k) + hem(k) + 8, x(k), y(k) + hem(k) - 6);
          c.lineTo(x(k), y(k));
          c.closePath();
        }, 2);
        c.fillStyle = 'rgba(43,37,64,.12)';
        pen.poly(x(k), y(k), x(k + 1), y(k + 1), x(k + 1), y(k + 1) + hem(k) - 6, x(k), y(k) + hem(k) - 6);
      }
    });
  }

  // ---------- the cute building ----------
  // The building at the far corner, seen only on very wide, short screens.
  const corner = (view) => {
    c.save();
    c.translate(view, 0);
    sprites.draw('corner', -12, -700, 1000, 704, (k, pen) => {
      pen.shape('#f3d9a4', () => k.rect(0, -680, 1100, 680), 4);
      k.fillStyle = 'rgba(255,255,255,.22)';
      for (let y = -600; y < -20; y += 74) for (let x = 24; x < 1000; x += 84) k.fillRect(x + (y % 5), y, 15, 4);
      pen.shape('#fff3ea', () => k.rect(-9, -694, 1100, 16), 3);
      for (const y of [-92, ...WORLD.handY.map((hand) => -hand - 28)]) {
        for (let x = 44; x < 1000; x += 112) flowerWindow(k, pen, x, y, (x + y) % 3 === 0);
      }
    });
    c.restore();
  };
  function building(floor, T) {
    sprites.draw(`building${floor}`, -62, -660, 310, 664, (k, own) => paintBuilding(k, own, floor));
    for (const y of [-92, ...WORLD.handY.map((hand) => -hand - 28)]) flowers(y === -92 ? 30 : 28, y, T + y);
    laundry(-WORLD.handY[0] + 46, T);
    cat(116, -WORLD.handY[2] + 9, T);
  }
  // The stairwell windows light up floor by floor as somebody climbs.
  function stairwell(p, T, peek) {
    const rows = [-92, ...WORLD.handY.map((hand) => -hand - 28)];
    const k = p.state === 'search' ? 1 : clamp(1 - p.timer / RULES.stairs[p.goal]);
    const y = rows[0] + (rows[p.goal + 1] - rows[0]) * k;
    rows.forEach((row, i) => {
      if (p.x > WORLD.stairsX || y > row + 60 || y < row - 24) return; // gone once the head is above the window
      const x = i ? 28 : 30;
      c.save();
      c.beginPath();
      c.roundRect(x + 1.5, row + 1.5, 43, 47, 4);
      c.clip();
      c.fillStyle = '#ffe9a8';
      c.fillRect(x, row, 46, 50);
      peek(p, x + 23, y + 45, T);
      c.restore();
    });
    if (p.state === 'search') pen.label('?', 51, rows[p.goal + 1] - 12 - Math.abs(Math.sin(T * 6)) * 5, 38, '#fff');
  }
  function openDoor() {
    pen.shape('#3a2f4d', () => c.roundRect(116, -92, 54, 92, [24, 24, 0, 0]), 3);
  }
  function flowers(x, y, T) {
    for (let i = 0; i < 4; i++) {
      const fx = x + 5 + i * 12 + Math.sin(T * 1.7 + i) * 1.2;
      c.fillStyle = i % 2 ? '#ff6b8b' : '#fff';
      pen.circle(fx, y + 44, 6);
      c.fillStyle = YOLK;
      pen.circle(fx, y + 44, 2);
    }
  }
  function paintBuilding(c, pen, floor) {
    const W = 200;
    const H = 600;
    const wall = c.createLinearGradient(0, 0, W, 0);
    wall.addColorStop(0, '#fbaabd');
    wall.addColorStop(0.8, '#f48da6');
    wall.addColorStop(1, '#dd718d');
    pen.shape(wall, () => c.rect(-60, -H, W + 60, H), 3);
    c.fillStyle = 'rgba(255,255,255,.16)';
    for (let y = -H + 60; y < -20; y += 74) for (const x of [4, 88]) c.fillRect(x + (y % 5), y, 15, 4);
    pen.shape('#fff3ea', () => c.roundRect(-60, -H - 14, W + 70, 16, 4), 3);
    pen.shape('#f4f4f0', () => c.roundRect(40, -H - 50, 74, 24, 12), 3); // solar water heater
    pen.shape('#345c7d', () => {
      c.moveTo(118, -H - 16);
      c.lineTo(160, -H - 50);
      c.lineTo(170, -H - 50);
      c.lineTo(150, -H - 16);
      c.closePath();
    }, 3);
    pen.shape('#fff3ea', () => c.roundRect(108, -100, 70, 100, [30, 30, 0, 0]), 3); // door
    pen.shape('#1f8a8c', () => c.roundRect(116, -92, 54, 92, [24, 24, 0, 0]), 3);
    c.fillStyle = 'rgba(255,255,255,.16)';
    c.beginPath();
    c.roundRect(123, -82, 17, 34, [10, 2, 2, 2]);
    c.roundRect(145, -82, 17, 34, [2, 10, 2, 2]);
    c.fill();
    c.fillStyle = YOLK;
    pen.circle(161, -38, 4);
    flowerWindow(c, pen, 30, -92, false);
    for (let f = 0; f < 3; f++) {
      const y = -WORLD.handY[f];
      flowerWindow(c, pen, 28, y - 28, f === floor);
      pen.shape(f === floor ? '#ffe9a8' : '#7fd1cf', () => c.roundRect(106, y - 62, 72, 108, [10, 10, 0, 0]), 3); // balcony door
      c.fillStyle = 'rgba(255,255,255,.3)';
      pen.poly(112, y - 8, 134, y - 56, 142, y - 56, 112, y + 12);
      c.fillStyle = 'rgba(43,37,64,.25)';
      c.fillRect(140, y - 60, 3, 104);
      pen.shape('#fff3ea', () => c.roundRect(92, y + 46, 150, 13, 4), 3);
      c.fillStyle = 'rgba(43,37,64,.16)';
      c.fillRect(100, y + 60, 98, 7);
      rail(98, 238, y + 46, c, pen);
    }
  }
  function flowerWindow(c, pen, x, y, lit) {
    pen.shape(lit ? '#ffe9a8' : '#bfe9ea', () => c.roundRect(x, y, 46, 50, 5));
    c.fillStyle = 'rgba(255,255,255,.5)';
    pen.poly(x + 5, y + 30, x + 22, y + 4, x + 30, y + 4, x + 5, y + 42);
    for (const sx of [x - 14, x + 47]) {
      pen.shape('#1f8a8c', () => c.roundRect(sx, y, 13, 50, 2));
      c.fillStyle = 'rgba(255,255,255,.2)';
      for (let i = 7; i < 46; i += 8) c.fillRect(sx + 3, y + i, 7, 2);
    }
    pen.shape('#c9673f', () => c.roundRect(x - 4, y + 50, 54, 9, 2));
  }
  function rail(from, to, y, k = c, own = pen) {
    own.line(INK, 3, () => {
      k.moveTo(from, y - 36);
      k.lineTo(to, y - 36);
      for (let x = from; x <= to; x += 14) {
        k.moveTo(x, y - 36);
        k.lineTo(x, y);
      }
    });
  }
  function laundry(y, T) {
    ['#ffd166', '#5bb5e0', '#ff8fa3'].forEach((col, i) => {
      c.save();
      c.translate(114 + i * 25, y - 36);
      c.rotate(Math.sin(T * 1.8 + i * 0.8) * 0.09);
      pen.shape(col, () => c.roundRect(-10, 0, 20, 27, 3), 2.2);
      c.restore();
    });
  }
  function cat(x, y, T) {
    const swish = Math.sin(T * 1.6) * 9;
    pen.line('#f08a3c', 4.4, () => {
      c.moveTo(x - 10, y - 5);
      c.quadraticCurveTo(x - 22, y + 6, x - 15 + swish, y + 20);
    });
    c.fillStyle = '#f08a3c';
    pen.ellipse(x, y - 8 - Math.sin(T * 2) * 0.5, 13, 9);
    pen.circle(x + 12, y - 18, 8);
    const ear = T % 4 < 0.14 ? 3 : 0; // twitch
    pen.poly(x + 5, y - 22, x + 8 - ear, y - 32 + ear, x + 12, y - 25);
    pen.poly(x + 12, y - 25, x + 17, y - 32, x + 19, y - 21);
    c.fillStyle = INK;
    if ((T + 2) % 5 < 0.2) c.fillRect(x + 12, y - 19, 4, 1.4);
    else pen.circle(x + 14, y - 19, 1.5);
  }

  return { sky, backdrop, street, distanceMarks, stalls, awnings, corner, building, stairwell, openDoor, rail, dent };
}
