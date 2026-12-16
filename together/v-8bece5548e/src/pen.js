// Small drawing helpers shared by the scenery and the characters.
export const INK = '#2b2540';
export const YOLK = '#ffb703';
export const WHITE = '#fffdf2';

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeOut = (t) => 1 - (1 - clamp(t)) ** 4;
export const easeInOut = (t) => {
  const k = clamp(t);
  return k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
};
// Same feel at any frame rate.
export const follow = (from, to, rate, dt) => lerp(from, to, 1 - Math.exp(-rate * dt));

// A value that swings to its target and settles.
export function spring(stiffness = 260, damping = 16) {
  return {
    x: 0,
    v: 0,
    step(dt, target = 0) {
      for (let left = dt; left > 0; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        this.v += ((target - this.x) * stiffness - this.v * damping) * h;
        this.x += this.v * h;
      }
      return this.x;
    },
  };
}

// Middle joint (knee or elbow) of a limb from a to b. bend: 1 or -1.
export function joint(ax, ay, bx, by, upper, lower, bend) {
  const dx = bx - ax;
  const dy = by - ay;
  const d = clamp(Math.hypot(dx, dy), 0.01, upper + lower - 0.01);
  const along = (upper * upper - lower * lower + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along)) * bend;
  const ux = dx / Math.hypot(dx, dy || 0.001);
  const uy = dy / Math.hypot(dx || 0.001, dy);
  return [ax + ux * along - uy * out, ay + uy * along + ux * out];
}

// Parts that never change are painted once and reused: outlines are the slowest
// thing to draw, and a full street has hundreds of them.
export function createSprites(c) {
  const cache = new Map();
  let quality = 0;
  return {
    // Pixels per world unit. Repaints only when it changes by a real step.
    scale(s) {
      const q = Math.ceil(s * 4) / 4;
      if (q !== quality) cache.clear();
      quality = q;
    },
    // paint gets its own canvas and pen, in the same coordinates as the caller
    draw(key, x, y, w, h, paint) {
      let image = cache.get(key);
      if (!image) {
        image = document.createElement('canvas');
        image.width = Math.ceil(w * quality);
        image.height = Math.ceil(h * quality);
        const own = image.getContext('2d');
        own.scale(quality, quality);
        own.translate(-x, -y);
        paint(own, createPen(own));
        cache.set(key, image);
      }
      c.drawImage(image, x, y, image.width / quality, image.height / quality);
    },
  };
}

export function createPen(c) {
  const pen = {
    shape(fill, path, width = 2.6) {
      c.beginPath();
      path();
      c.fillStyle = fill;
      c.fill();
      if (!width) return;
      c.strokeStyle = INK;
      c.lineWidth = width;
      c.lineJoin = 'round';
      c.stroke();
    },
    // A bent limb through three points, with an outline.
    limb(points, color, width) {
      c.lineCap = 'round';
      c.lineJoin = 'round';
      for (const [col, lw] of [[INK, width + 4.6], [color, width]]) {
        c.strokeStyle = col;
        c.lineWidth = lw;
        c.beginPath();
        c.moveTo(points[0], points[1]);
        for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
        c.stroke();
      }
    },
    line(color, width, path) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.lineCap = 'round';
      c.beginPath();
      path();
      c.stroke();
    },
    ellipse(x, y, rx, ry) {
      c.beginPath();
      c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, 7);
      c.fill();
    },
    circle: (x, y, r) => pen.ellipse(x, y, r, r),
    poly(...p) {
      c.beginPath();
      c.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
      c.fill();
    },
    // stretch > 1 makes the egg long in the direction it flies
    egg(x, y, rot = 0, stretch = 1, size = 1) {
      c.save();
      c.translate(x, y);
      c.rotate(rot);
      c.scale(size * stretch, size / stretch);
      pen.shape('#fffaf0', () => c.ellipse(0, 0, 10.5, 8, 0, 0, 7), 2.3);
      c.fillStyle = 'rgba(43,37,64,.1)';
      pen.ellipse(0, 3.4, 8, 3.2);
      c.restore();
    },
    label(str, x, y, size, color) {
      const hebrew = /[\u0590-\u05ff]/.test(str);
      c.font = `${hebrew ? 700 : 900} ${size}px system-ui, "Segoe UI", sans-serif`;
      c.textAlign = 'center';
      c.direction = hebrew ? 'rtl' : 'ltr';
      c.lineJoin = 'round';
      c.strokeStyle = INK;
      c.lineWidth = size / 4.5;
      c.strokeText(str, x, y);
      c.fillStyle = color;
      c.fillText(str, x, y);
    },
  };
  return pen;
}
