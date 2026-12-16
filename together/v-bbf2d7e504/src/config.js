// Build-time settings and every balance number of the game.

// umamiWebsiteId is public (visible in any page that uses Umami), not a secret.
// Empty = anonymous statistics are off. Never sent from http://localhost.
export const APP = Object.freeze({
  version: '0.1.0',
  umamiHost: 'https://cloud.umami.is',
  // One Umami website for both games: umamiPath and the egg_ names keep them apart.
  umamiWebsiteId: '3a2d3c02-2d85-4d75-89ab-e1fde1dded01',
  umamiPath: '/egg-balcony',
  // "Neighbours", two players at once. false hides the invitation button,
  // if the room server (server/room.js) ever has trouble.
  together: true,
  // The daily street. false: the build leaves it out of the public site; on this computer it can still be played.
  daily: true,
  rooms: 'wss://rooms.egg-balcony.workers.dev',
});

// World units: x grows away from the building, y grows up, the pavement is y=0.
export const WORLD = Object.freeze({
  doorX: 205, // a threat that gets here enters the building
  stairsX: 143, // inside the door
  droneX: 440, // where a drone stops to film
  handX: 250, // where eggs leave the hand
  handY: [195, 345, 495], // per floor
  viewW: [1150, 1400, 1700], // a higher floor shows more street
  gravity: 900,
  minThrow: 180,
  maxThrow: 1200,
  eggRadius: 9,
});

// Places to play. An awning shields whoever is under it, but an egg bounces off
// it once, and a hit after a bounce is worth double.
export const WORLDS = Object.freeze({
  street: { awnings: [] },
  market: {
    awnings: [[500, 610], [790, 910], [1090, 1210], [1400, 1520]].map(([x0, x1]) => ({ x0, x1, y: 152 })),
  },
});

export const RULES = Object.freeze({
  eggs: 6,
  reloadTime: 1.5,
  throwGap: 0.22,
  climbTime: 1.4,
  distanceStep: 250, // every step away from the hand adds 1 to the multiplier
  witnessRadius: 230, // who notices an egg landing
  maxCallers: 2,
  maxPeople: 11, // passers-by, police not counted
  maxPolice: 6, // on the street or on the way; more than this is hopeless, not hard
  callStopBonus: 25,
  trick: 2, // points multiplier for a hit after a bounce
  bounce: 0.55, // share of the fall speed an awning gives back
  policeDelay: 1.6,
  quietPatrol: 15, // seconds without a hit before an officer comes anyway, so waiting never wins
  policeSlip: 1.5,
  stairs: [3, 3.5, 4], // seconds from the door to each floor: the time left to run
  searchTime: 1, // looking around an empty balcony
  ropeTime: 0.8, // down is quicker than up
  ladderTime: 1.4,
  escapeCost: 100, // points for the first escape
  freeEggs: 6, // seconds of eggs without a limit, from the delivery plane
  spilled: 7, // eggs that fall from it over the street, and hit whoever is below
  escapeStep: 50, // and this much more each time, so running never replaces aiming
});

export const PEOPLE = Object.freeze({
  walker: { speed: 72, h: 92, w: 34, points: 10, calls: 1 },
  granny: { speed: 42, h: 80, w: 36, points: 30, calls: 1.6 }, // umbrella blocks the first egg
  suit: { speed: 95, h: 98, w: 34, points: 20, calls: 0.5, angrySpeed: 100, shock: 1.2, secondPoints: 30 }, // charges the door when hit
  police: { speed: 64, h: 98, w: 38, points: 10, lastPoints: 50, hits: 3 },
});

// What flies over the street. rx, ry: half the size an egg has to touch.
// low, high: where it flies, compared to the throwing hand.
export const AIR = Object.freeze({
  bird: { speed: 150, rx: 24, ry: 17, points: 25, low: -115, high: -45, sway: 14 }, // gets in the way
  drone: { speed: 170, rx: 32, ry: 18, points: 40, low: -95, high: -55, sway: 5 }, // films, then calls officers
  plane: { speed: 235, rx: 50, ry: 22, points: 60, low: -30, high: 5, sway: 8 }, // a hit makes it drop eggs
});

// The air fills up slowly: one new thing per level, then faster and less patient.
// Danger (the drone, level 3) comes before its remedy (the plane, level 4).
export function airRules(level) {
  return {
    every: Math.max(5.5, 10 - 0.6 * (level - 2)), // seconds between flights, on average
    speed: Math.min(1.4, 1 + 0.05 * Math.max(0, level - 3)),
    film: Math.max(3.5, 6 - 0.4 * Math.max(0, level - 3)), // seconds a drone films before it calls
    officers: level >= 7 ? 2 : 1,
    kinds: { bird: level >= 2 ? 4 : 0, drone: level >= 3 ? Math.min(4, 2 + 0.4 * (level - 3)) : 0, plane: level >= 4 ? 2 : 0 },
    fresh: { 2: 'bird', 3: 'drone', 4: 'plane' }[level] ?? null,
  };
}

// Difficulty of a level. Levels 1-3 are the three floors; later levels stay on
// the top floor and keep getting harder, so every round ends.
export function levelRules(level) {
  const n = level - 1;
  return {
    floor: Math.min(n, 2),
    air: airRules(level),
    quota: 6 + 3 * level, // hits needed to go up
    spawnEvery: Math.max(0.8, 1.9 - 0.2 * n),
    speed: Math.min(1.8, 1 + 0.08 * n),
    callChance: Math.min(0.65, 0.22 + 0.07 * n),
    callTime: Math.max(2.2, 4.2 - 0.25 * n),
    officers: 1 + (level >= 3 ? 1 : 0) + (level >= 6 ? 1 : 0),
    patrolEvery: level >= 3 ? Math.max(8, 26 - 3 * (level - 3)) : 0, // police without a call
    mix: { granny: level >= 2 ? 0.18 : 0.08, suit: Math.min(0.4, 0.15 + 0.05 * n) },
  };
}

// Daily streets: what is different today. Only numbers; daily.js picks the day's twist.
export const TWISTS = Object.freeze({
  wind: { wind: 130 }, // pushes eggs sideways, either way
  grannies: { granny: 0.5 },
  suits: { suit: 0.5 },
  rain: { umbrellas: 0.28 }, // share of people who carry one
  birds: { fly: { bird: 8 }, every: 0.5 },
  parcels: { fly: { plane: 4 }, every: 0.7 },
  rush: { spawn: 0.7, speed: 1.06, people: 3 },
  night: { calls: 0.5, patrol: 13 }, // fewer see you, more officers stroll by
});

// The rules of a level on a day with a twist.
export function rulesFor(level, twist) {
  const r = levelRules(level);
  if (!twist) return r;
  const kinds = { ...r.air.kinds };
  for (const [kind, share] of Object.entries(twist.fly ?? {})) kinds[kind] = Math.max(kinds[kind], share);
  return {
    ...r,
    spawnEvery: r.spawnEvery * (twist.spawn ?? 1),
    speed: r.speed * (twist.speed ?? 1),
    callChance: r.callChance * (twist.calls ?? 1),
    patrolEvery: twist.patrol ? Math.min(twist.patrol, r.patrolEvery || Infinity) : r.patrolEvery,
    mix: { granny: twist.granny ?? r.mix.granny, suit: twist.suit ?? Math.min(r.mix.suit, 1 - (twist.granny ?? 0)) },
    air: { ...r.air, kinds, every: r.air.every * (twist.every ?? 1), fresh: twist.fly?.[r.air.fresh] ? null : r.air.fresh },
  };
}
