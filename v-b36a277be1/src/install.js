// The game as an app on the phone: the install button, and moving to a new
// version of the stored files.

// Runs only on the built site, whose page carries its version (data-offline).
// idle(): true when the page may reload without disturbing anybody.
export function keepOffline(idle) {
  const sw = navigator.serviceWorker;
  const mine = document.documentElement.dataset.offline;
  if (!sw || !mine) return;
  // Stored files newer than this page: start over with them, or, in the middle
  // of a round, leave it for the next time the game opens.
  const compare = (worker) => {
    if (!worker) return;
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => {
      if (data !== mine && idle() && !justMoved()) location.reload();
    };
    worker.postMessage('version', [port2]);
  };
  sw.addEventListener('controllerchange', () => compare(sw.controller));
  sw.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    compare(reg.active);
    // An installed game can stay open for days.
    document.addEventListener('visibilitychange', () => !document.hidden && reg.update().catch(() => {}));
  }).catch(() => {
    /* storage is blocked or full: the game keeps working online */
  });
}

// One reload a minute at most, whatever the server answers.
function justMoved() {
  try {
    const key = 'egg-balcony:moved';
    if (Date.now() - Number(sessionStorage.getItem(key)) < 60000) return true;
    sessionStorage.setItem(key, Date.now());
    return false;
  } catch {
    return true;
  }
}

const installed = () => navigator.standalone === true || ['fullscreen', 'standalone'].some((m) => matchMedia(`(display-mode: ${m})`).matches);
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// explain(how): 'apple' | 'menu', where the browser has no install window of its own.
export function installButton(button, explain) {
  if (installed()) return;
  let prompt = null;
  button.hidden = !matchMedia('(pointer: coarse)').matches; // on a computer only if the browser offers it
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // ours instead of the browser's own banner
    prompt = e;
    button.hidden = false;
  });
  addEventListener('appinstalled', () => (button.hidden = true));
  button.addEventListener('click', async () => {
    if (!prompt) return explain(isApple() ? 'apple' : 'menu');
    const ask = prompt;
    prompt = null; // works once; the browser sends another when it is allowed again
    await ask.prompt();
    if ((await ask.userChoice).outcome === 'accepted') button.hidden = true;
  });
}
