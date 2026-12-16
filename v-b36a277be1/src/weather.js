// How a daily twist looks. Behind the people, so they and the eggs stay easy to see.

export function createWeather(c, pen) {
  // Screen pixels, right after the sky.
  function sky(twist, w, h, s, T) {
    if (twist?.name === 'night') {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#141a45');
      g.addColorStop(1, '#4b4a86');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff';
      for (let i = 0; i < 46; i++) {
        c.globalAlpha = 0.45 + 0.4 * Math.sin(T * 1.3 + i * 2.1);
        pen.circle(((i * 197) % 1000) / 1000 * w, ((i * 331) % 560) / 1000 * h, (i % 3 ? 1.3 : 2.1) * Math.max(0.7, s));
      }
      c.globalAlpha = 1;
      const [x, y, r] = [w * 0.83, h * 0.19, 40 * s];
      c.fillStyle = '#fdf3c4';
      pen.circle(x, y, r);
      c.fillStyle = '#1d2352';
      pen.circle(x - r * 0.42, y - r * 0.16, r * 0.86);
    }
    if (twist?.name === 'rain') {
      c.fillStyle = 'rgba(92,108,134,.62)';
      c.fillRect(0, 0, w, h);
    }
  }

  // Street units, over the houses.
  function shade(twist, view) {
    const color = { night: 'rgba(22,24,78,.5)', rain: 'rgba(58,74,104,.24)' }[twist?.name];
    if (!color) return;
    c.fillStyle = color;
    c.fillRect(-60, -1400, view + 900, 1600);
  }

  // Screen pixels, over everything.
  function front(twist, w, h, s, T) {
    if (twist?.name === 'rain') {
      c.strokeStyle = 'rgba(225,238,255,.5)';
      c.lineWidth = 1.6;
      c.beginPath();
      for (let i = 0; i < 90; i++) {
        const x = (((i * 137) % 1000) / 1000) * (w + 60) - 10;
        const y = ((((i * 383) % 1000) / 1000) * h + T * (620 + (i % 5) * 60)) % (h + 30) - 20;
        c.moveTo(x, y);
        c.lineTo(x - 4, y + 17);
      }
      c.stroke();
    }
    if (twist?.wind) {
      const dir = Math.sign(twist.wind);
      c.strokeStyle = 'rgba(255,255,255,.75)';
      c.lineWidth = Math.max(2, 3.4 * s);
      c.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const span = w + 260;
        const along = (((i * 271) % 1000) / 1000 * span + T * (210 + (i % 3) * 70)) % span;
        const x = dir > 0 ? along - 130 : w + 130 - along;
        const y = h * (0.2 + ((i * 37) % 48) / 100) + Math.sin(T * 1.4 + i) * 7;
        const len = (70 + (i % 3) * 26) * Math.max(0.6, s) * dir;
        c.beginPath();
        c.moveTo(x - len, y);
        c.bezierCurveTo(x - len * 0.6, y - 9, x - len * 0.3, y + 9, x, y);
        if (i % 2) c.arc(x, y - 7 * s, 7 * s, Math.PI / 2, dir > 0 ? -Math.PI * 0.9 : Math.PI * 1.9, dir > 0);
        c.stroke();
      }
    }
  }

  return { sky, shade, front };
}
