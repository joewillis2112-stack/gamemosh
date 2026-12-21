// AnimatedImage content in the page (web/animatedimage.js; classes/AnimationPlayer.yaml): dm.hooks.loadAnimatedImage
// loads it by URI into frames (each a picture's URL) and clips:
// - an Aseprite sheet export (.json; its meta.image beside it): each frame cut out of the sheet; its frameTags the clips;
// - a GIF, animated WebP or APNG (decoded by the browser's ImageDecoder): frames "Frame1", "Frame2"... at their own
//   durations, in one clip (OURS: named "Default"; UNSURE how Roblox names a GIF's clip).
// Roblox's own asset ids aren't fetched (the asset gate); a load that fails gives nil (AnimationPlayer then shows nothing).
// An AnimationPlayer's parent ImageLabel draws its current frame (runtime/gui.js drawImage).
import { parseAseprite } from '../animatedimage.js';

const canvasUrl = (draw, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return c.toDataURL('image/png'); };
const loadImage = url => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('image ' + url)); i.src = url; });

export async function loadAnimatedImage(uri) {
  if (!uri || /^rbx/.test(uri)) return null;
  const url = new URL(/^(https?:|data:|blob:|\/)/.test(uri) ? uri : '../' + uri, location.href).href; // (as world.js resolveUrl: the page is web/play.html)
  try {
    if (/\.json(\?|$)/i.test(url)) {
      const json = await (await fetch(url)).json(), rec = parseAseprite(json);
      const sheet = rec.image ? await loadImage(new URL(rec.image, url).href) : null;
      for (const f of rec.frames) if (sheet && f.rect) { const { x, y, w, h } = f.rect; f.url = canvasUrl(g => g.drawImage(sheet, x, y, w, h, 0, 0, w, h), w, h); f.w = w; f.h = h; }
      return finish(rec);
    }
    if (typeof ImageDecoder === 'undefined') return null;
    // (the server's type when it names an image; a server may send a .gif as application/octet-stream)
    const res = await fetch(url), sent = (res.headers.get('content-type') || '').split(';')[0].trim();
    const type = /^image\//.test(sent) ? sent : /\.gif(\?|$)/i.test(url) ? 'image/gif' : /\.webp(\?|$)/i.test(url) ? 'image/webp' : 'image/png';
    const dec = new ImageDecoder({ data: await res.arrayBuffer(), type });
    await dec.tracks.ready;
    const n = dec.tracks.selectedTrack ? dec.tracks.selectedTrack.frameCount : 1, frames = [];
    for (let i = 0; i < n; i++) {
      const { image } = await dec.decode({ frameIndex: i }), w = image.displayWidth, h = image.displayHeight;
      frames.push({ name: 'Frame' + (i + 1), url: canvasUrl(g => g.drawImage(image, 0, 0), w, h), w, h, duration: (image.duration || 100000) / 1e6 });
      image.close();
    }
    dec.close();
    return finish({ frames, clips: new Map([['Default', frames.map(f => ({ FrameName: f.name, Duration: f.duration }))]]) });
  } catch (e) { console.warn('AnimatedImage:', e.message || e); return null; }
}
function finish(rec) { rec.byName = new Map(rec.frames.map(f => [f.name, f])); return rec; }
// The picture an ImageLabel shows for its AnimationPlayer child (its current frame), or null.
export function animatedFrameUrl(inst) {
  for (const c of inst.children) {
    if (c.ClassName !== 'AnimationPlayer' || !c.anim || !c.anim.record || !c.anim.frameName) continue;
    const f = c.anim.record.byName && c.anim.record.byName.get(c.anim.frameName);
    if (f && f.url) return f.url;
  }
  return null;
}
