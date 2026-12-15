// A duel travels inside the link itself: place, street number and the score to
// beat. Nothing about the player, and no server. It sits after the #, so the
// browser never sends it to the host. Example: #duel=s-1k3f9z-1250
const PLACES = { s: 'street', m: 'market' };

export function readDuel(hash) {
  const m = /^#duel=([sm])(e?)-([0-9a-z]{1,7})-([1-9]\d{0,6})$/.exec(hash || '');
  if (!m) return null;
  const seed = parseInt(m[3], 36);
  if (seed > 0xffffffff) return null;
  return { world: PLACES[m[1]], easy: m[2] === 'e', seed, score: Number(m[4]) };
}

export const writeDuel = ({ world, easy, seed, score }) => `#duel=${world === 'market' ? 'm' : 's'}${easy ? 'e' : ''}-${(seed >>> 0).toString(36)}-${score}`;

// won | tie | lost, and by how much
export const duelResult = (mine, theirs) => ({ kind: mine > theirs ? 'won' : mine === theirs ? 'tie' : 'lost', gap: Math.abs(mine - theirs) });
