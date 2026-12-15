// Browsers refuse to load the game's modules from a double-clicked file: say what to do instead.
if (location.protocol === 'file:') {
  document.getElementById('from-file').hidden = false;
  document.querySelector('main').hidden = true;
}
