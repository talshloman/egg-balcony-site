// Phones: the whole screen, sideways. Browser bars leave too little height.
// Where this is not allowed (iPhone, some browsers) the game plays in the page.
// Works only from a tap.
export async function fillPhone() {
  if (!matchMedia('(pointer: coarse)').matches || document.fullscreenElement) return;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await globalThis.screen.orientation.lock('landscape');
  } catch {
    /* not supported: keep playing in the page */
  }
}
