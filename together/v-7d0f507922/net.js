// The line between two players. Rejoins by itself after a short break.
// 16 letters and digits: a room cannot be found by guessing.
// room: together, vs: one against the other
export const CODE = /^#(room|vs)=([0-9a-z]{16})$/;
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => (b % 36).toString(36)).join('');

const SILENCE = 7000; // ms. Players talk all the time, so this long without a word means a dead line

// on: { seat(i, both), peer(isHere, ourLine), message(m), full(), lost(), expecting() }
// lag: pretend network delay each way in ms, so one computer feels like two phones
export function connect(url, on, lag = 0) {
  let ws = null;
  let closed = false;
  let tries = 0;
  let seated = false;
  let seat = '';
  let heard = 0;
  let tick = 0;
  const me = newCode(); // says "it is me again" after the line fell. Lives only as long as this page
  const later = (fn) => (lag ? setTimeout(fn, lag) : fn());
  function open() {
    const own = ws = new WebSocket(`${url}?me=${me}&seat=${seat}`);
    ws.onmessage = (e) => later(() => {
      if (closed || own !== ws) return;
      heard = performance.now();
      if (typeof e.data !== 'string') return;
      const server = e.data[0] === '!'; // only the room itself can start a message with this
      let m;
      try {
        m = JSON.parse(server ? e.data.slice(1) : e.data);
      } catch {
        return;
      }
      if (server && m.k === 'seat') {
        tries = 0;
        seated = true;
        seat = m.seat;
        on.seat(m.seat, m.both);
      } else if (server && m.k === 'peer') on.peer(m.on);
      else if (!server && m !== null && typeof m === 'object') on.message(m);
    });
    ws.onclose = (e) => {
      if (closed || own !== ws) return;
      if (e.code === 4001 && !seated) return on.full();
      on.peer(false, true); // it is our own line that fell
      if (!document.hidden && ++tries > (seated ? 60 : 4)) return on.lost(); // in the background there is no hurry
      setTimeout(() => closed || open(), tries > 10 ? 4000 : 1000);
    };
  }
  open();
  const watch = setInterval(() => {
    const now = performance.now();
    if (document.hidden || now - tick > 4000 || !on.expecting()) heard = now; // asleep or alone: silence is fine
    tick = now;
    if (ws.readyState !== 1 || now - heard < SILENCE) return;
    heard = now;
    const dead = ws;
    on.peer(false, true);
    open();
    dead.close();
  }, 1000);
  return {
    send(m) {
      const text = JSON.stringify(m);
      if (ws.readyState === 1) ws.send(text); // the delay is added where it arrives
    },
    close() {
      closed = true;
      clearInterval(watch);
      ws.close();
    },
  };
}
