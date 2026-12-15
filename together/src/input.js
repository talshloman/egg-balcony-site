// Slingshot drag (mouse or touch) and keyboard aiming.
const MIN_ANGLE = (-86 * Math.PI) / 180;
const MAX_ANGLE = (84 * Math.PI) / 180;
const DEAD = 14; // px: a shorter drag is a tap, not a throw

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// dx, dy: drag in screen pixels from start to current point. Pull back to throw forward.
export function dragToAim(dx, dy, reach) {
  const len = Math.hypot(dx, dy);
  if (len < DEAD) return null;
  return {
    angle: clamp(Math.atan2(dy, Math.max(1, -dx)), MIN_ANGLE, MAX_ANGLE),
    power: clamp((len - DEAD) / reach, 0, 1),
  };
}

export function createInput(canvas, { onThrow, onTap, onKey, active }) {
  let drag = null;
  let keys = null; // keyboard aim, shown once an arrow key is used
  const reach = () => clamp(Math.min(canvas.clientWidth, canvas.clientHeight) * 0.42, 110, 260);
  const aimOf = (e) => dragToAim(e.clientX - drag.x, e.clientY - drag.y, reach());

  canvas.addEventListener('pointerdown', (e) => {
    if (drag || !active() || e.button > 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, aim: null };
    keys = null;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag?.id === e.pointerId) drag.aim = aimOf(e);
  });
  canvas.addEventListener('pointerup', (e) => {
    if (drag?.id !== e.pointerId) return;
    const aim = aimOf(e);
    drag = null;
    if (!active()) return;
    if (aim) onThrow(aim);
    else onTap(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointercancel', () => (drag = null));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const arrow = e.code.startsWith('Arrow');
    if (active() && (arrow || (e.code === 'Space' && e.target.tagName !== 'BUTTON'))) {
      e.preventDefault();
      keys ??= { angle: 0.2, power: 0.5 };
      if (e.code === 'ArrowUp') keys.angle = clamp(keys.angle + 0.05, MIN_ANGLE, MAX_ANGLE);
      if (e.code === 'ArrowDown') keys.angle = clamp(keys.angle - 0.05, MIN_ANGLE, MAX_ANGLE);
      if (e.code === 'ArrowRight') keys.power = clamp(keys.power + 0.04, 0, 1);
      if (e.code === 'ArrowLeft') keys.power = clamp(keys.power - 0.04, 0, 1);
      if (e.code === 'Space' && !e.repeat) onThrow({ ...keys });
    } else if (!e.repeat) onKey(e.code);
  });

  return {
    aim: () => (drag ? drag.aim : keys),
    cancel: () => (drag = null),
  };
}
