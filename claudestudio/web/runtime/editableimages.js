// An EditableImage shown where an image Content property holds it (Content.fromObject: ImageLabel.ImageContent,
// MeshPart.TextureContent, Decal.ColorMapContent ...): its pixels as an image URL for the renderers (runtime/gui.js,
// runtime/world.js), made again when they change. "Only a single EditableImage can be updated per frame on the display
// side" (classes/EditableImage.yaml): so here too, one re-made a frame; the others keep their last picture until their
// turn (pending tells the renderers to look again next frame). OURS: a new image's first picture isn't held back.
const cache = new WeakMap();
let canvas = null, frame = 0, usedAt = -1;
export const imageUrls = { pending: false };

/** A new frame: one image may be made again. */
export function imageFrame() { frame++; }
/** The EditableImage a Content property of inst holds, if any. */
export function objectImage(inst, key) {
  const o = inst && inst.contentObj && inst.contentObj[key];
  return o && o.ClassName === 'EditableImage' && !o.destroyed && o.pixels ? o : null;
}
/** img's pixels as a data URL (the last one made while it waits its turn). */
export function imageUrl(img) {
  const P = img.pixels;
  let c = cache.get(img);
  if (c && c.version === P.version) return c.url;
  if (c && usedAt === frame) { imageUrls.pending = true; return c.url; }
  if (c) usedAt = frame;
  const cv = canvas || (canvas = document.createElement('canvas'));
  cv.width = P.w; cv.height = P.h;
  cv.getContext('2d').putImageData(new ImageData(P.data, P.w, P.h), 0, 0);
  cache.set(img, c = { version: P.version, url: cv.toDataURL('image/png') });
  return c.url;
}
/** Is img's last picture its pixels as they are now? */
export function imageCurrent(img) { const c = cache.get(img); return !!c && !!img.pixels && c.version === img.pixels.version; }
/** The picture a temporary capture id ("rbxtemp://N", from CaptureService) shows: its URL, or '' when it's no
 *  screenshot of this session; null for any other URL. */
export function captureUrl(dm, u) {
  if (typeof u !== 'string' || !u.startsWith('rbxtemp://')) return null;
  const c = dm && dm.captures && dm.captures.get(u);
  return c && c.type === 'Screenshot' ? c.url : '';
}
/** The URL a Content property shows when it holds an EditableImage or a ScreenshotCapture ('' when it doesn't). */
export function objectImageUrl(inst, key) {
  const c = inst && inst.contentObj && inst.contentObj[key];
  if (c && c.ClassName === 'ScreenshotCapture') return captureUrl(inst.dm, c.props.LocalId) || '';
  const o = objectImage(inst, key); return o ? imageUrl(o) : '';
}
