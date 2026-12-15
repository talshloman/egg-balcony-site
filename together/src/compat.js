// Fills in what older phone browsers miss (Mi Browser is often years behind Chrome).
const proto = globalThis.CanvasRenderingContext2D?.prototype;
if (proto && !proto.roundRect) {
  proto.roundRect = function roundRect(x, y, w, h, radii = 0) {
    const r = Array.isArray(radii) ? radii : [radii];
    const [tl, tr = tl, br = tl, bl = tr] = r;
    const k = Math.min(1, w / Math.max(1, tl + tr, bl + br), h / Math.max(1, tl + bl, tr + br));
    this.moveTo(x + tl * k, y);
    this.arcTo(x + w, y, x + w, y + h, tr * k);
    this.arcTo(x + w, y + h, x, y + h, br * k);
    this.arcTo(x, y + h, x, y, bl * k);
    this.arcTo(x, y, x + w, y, tl * k);
    this.closePath();
  };
}
