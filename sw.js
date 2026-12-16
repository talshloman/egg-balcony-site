// Keeps the game on the device, so it opens without a connection.
// tools/build-web.mjs fills in the list: every file with its SHA-256.
// A version is stored complete or not at all, so old and new files never mix.
const FILES = {
 "version": "c1ebcd14d001",
 "list": {
  "index.html": "sha256-KWQzkQvC/fHIsqENPqdHa5R1YxrdNbEKi6Wf2DpFjWM=",
  "play.html": "sha256-6T9Hnd3hLlkOv0dQyNlE0hm7l9wg84lPXa/joGEe4gE=",
  "guide.html": "sha256-KFk0HFdnr/uIwBdfLHBIdKIg8HkEK+zcW0BwruSr+kc=",
  "two-players.html": "sha256-4Ub0SfcEligjgjz2pG+Ur6GMKVOVbAwWxtD4mmvOBcc=",
  "en.html": "sha256-qlzk5L3OyoyTh1U8qzwQ7lsLXK0mjTbDt0ImOWmjlEg=",
  "privacy.html": "sha256-6nrwSTUCNdubebPUg3nV1PvfGBvGql2PIzCy356DVDE=",
  "styles.css": "sha256-pwE4ruDz4GepfzwnETu3N5nn9cwU1bB67iIZjSlximo=",
  "guide.css": "sha256-TWW0WvHc+nyc8NJ2X5wZ2tATrOaFAZHCV07z09ArCSY=",
  "site.webmanifest": "sha256-BYDkbpuTejPMrdS7XAtGP3KvEPrpBIjopPRaTJdEqeU=",
  "play.webmanifest": "sha256-gdcWFws2AuT6LxFxdx2e7TuH83gVfFnJGKx42GrO/jE=",
  "icon.svg": "sha256-XB/2dsUR5q5JlEG07mcZaMfosficMwa4o0d8lAI5ad0=",
  "icon-192.png": "sha256-q9MpKCslLY1EteHgNlTIHw6OT+yKrPs7txzBXJyjmQY=",
  "icon-512.png": "sha256-pnChDhAEYefCy3Vxcc3HM1Ezayd708Ix28h/VQ/Yjh8=",
  "icon-maskable.png": "sha256-ce1SBTDcHHPve/M7X9dag1DwzWpTUOF6YKaJhjcDi5c=",
  "apple-touch-icon.png": "sha256-k5YnOcymBbz8/YPHpabp0TQ06bTdF9LuaChqJjCR0Ek=",
  "img/escape.jpg": "sha256-alnmIZlu8mvwY5OFNvuYMEicmQGjNlEPv0xTy2XUci8=",
  "img/market.jpg": "sha256-LVbTRCnfGeqBj5QhfeRJALqcTziiOt2XX0/f0ELM+/s=",
  "img/two.jpg": "sha256-IrTiuWW0X7i50IrJnILSczC1KLBqsomWmkEpgs/Ybek=",
  "src/air.js": "sha256-hO0tDc1Ph34Ft4lXs7b6SUEprUnBPR7wLBDVm6zEnAw=",
  "src/analytics.js": "sha256-yredUEtpIPTt/cDWfIu5PLB7YpPp6sh8TwgS/BnKBkA=",
  "src/audio.js": "sha256-sLmT2yZVH7wIKrNBP+xKyRzDk9xxYCvQlfa+kjh8bfM=",
  "src/cast.js": "sha256-/HugjJ6v81SCbiUD/5CiDOH09fF1B1fzhslR8Jt0JlQ=",
  "src/compat.js": "sha256-8B4chuBcOAwq4KhPt3g+WmZLHH+iIcDoddzF+stwJqw=",
  "src/config.js": "sha256-a20H7RedJgmeSQiGeIlfGcX+QfcgZfjaRLY6+PtnD0o=",
  "src/daily.js": "sha256-xTIC33JxCQ7OfZ4ENTuRGDcarWDPK8LmQpR0mK119so=",
  "src/duel.js": "sha256-cX85y7MFBJ49nNAgLnSEj5n0yC2Px+QEOuYE20G7dBc=",
  "src/engine.js": "sha256-h343x9+vQpXNlDErpLNYe4+Q22PG/ZYmHzcQf5QMnag=",
  "src/flyers.js": "sha256-tP46gJ8nuEGuf9tkzNrJLOJjLlSq6oL7YIt8VIsIGSo=",
  "src/from-file.js": "sha256-bfu2YLKI5hm/gvyUdky+0qfeWrhdoMR5gsEt0ew/pdA=",
  "src/fullscreen.js": "sha256-aKxpB8nbwB8Ro11fCaLXioNOIrtlMgw/Dxw26CljNpM=",
  "src/input.js": "sha256-TvEoOMVv+1yzSOc61l1ReDRe5gs3/ggkIkYltBP5X6U=",
  "src/install.js": "sha256-QzreazjNlMdPqnpGiiCjDhNB7mH7zilmEfo+vlXH/Z0=",
  "src/main.js": "sha256-NGywIKzbJsOjpCK51f5kFz1IkXuBjvO2NVYruNImpmA=",
  "src/pen.js": "sha256-g/7iNEdulUUNG8+ckSKbLJcNBgLYcqU/5EsqxGBAkXo=",
  "src/render.js": "sha256-NDaoPrY6nHk4a0C/M3Ur6oa53dP/EOVjwDTvYT8dxUw=",
  "src/scenery.js": "sha256-DNuDSItDHiC2NUSZadsfov4RW12hlYzpO4NofMam8MY=",
  "src/strings.js": "sha256-byld6kkKb/rM+SFYa2lLqYg3HcnkqXC6StnFhX0U25M=",
  "src/weather.js": "sha256-AHc7OIjRYpSKlR19hrhlLvFdfI8zBlMk8e2nS3/yCMI="
 }
};
const NAME = 'egg-balcony-'; // this address is shared with other games: touch only our own
const CACHE = `${NAME}${FILES.version}`;

// Takes over at once. An open page is not disturbed: it has already loaded all
// its files. Waiting for a message from the page instead is not reliable: Chrome
// sometimes never lets the waiting version in.
self.addEventListener('install', (event) => event.waitUntil(store().then(() => self.skipWaiting())));
async function store() {
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(
      // A file that does not match its fingerprint fails here, and the old version stays.
      Object.entries(FILES.list).map(async ([path, integrity]) => cache.put(path, await fetch(new Request(path, { cache: 'reload', integrity })))),
    );
  } catch (e) {
    await caches.delete(CACHE);
    throw e;
  }
}

self.addEventListener('activate', (event) =>
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(NAME) && k !== CACHE).map((k) => caches.delete(k))))),
);

// Asked by the page, which reloads itself when its own version is older.
self.addEventListener('message', (event) => event.data === 'version' && event.ports[0]?.postMessage(FILES.version));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const home = new URL('./', self.location.href);
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== home.origin || !url.pathname.startsWith(home.pathname)) return;
  const path = url.pathname.slice(home.pathname.length) || 'index.html';
  if (!Object.prototype.hasOwnProperty.call(FILES.list, path)) return;
  event.respondWith(caches.open(CACHE).then((c) => c.match(path)).then((hit) => hit || fetch(request)));
});
