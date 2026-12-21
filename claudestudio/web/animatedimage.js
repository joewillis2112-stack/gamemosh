// AnimatedImage content (Enum.AssetType.AnimatedImage; classes/AnimationPlayer.yaml, AnimationClipProvider.yaml): frames
// and the named clips that group them. Roblox makes one from an Aseprite file, a GIF or an image sequence; here a page
// can load (runtime/animatedimages.js) an Aseprite sheet export (its JSON, frames and frameTags, beside the sheet image)
// or a GIF / animated WebP / APNG (decoded by the browser). This module is the pure part (node tests load it):
// - parseAseprite: the export's JSON as { frames: [{ name, rect, duration }], clips: Map(name -> [{ FrameName, Duration }]) };
//   each frameTag a clip (forward, reverse or pingpong, as Aseprite plays them), and with none one clip of every frame
//   (OURS: named "Default");
// - clipLength, frameAt: a clip's length and the frame showing at a time (1-based, as AnimationPlayer's CurrentFrame).
export function parseAseprite(json) {
  const raw = Array.isArray(json.frames) ? json.frames.map(f => [f.filename, f]) : Object.entries(json.frames || {});
  const frames = raw.map(([name, f], i) => ({ name: String(name ?? 'Frame' + (i + 1)), rect: f.frame ? { x: f.frame.x, y: f.frame.y, w: f.frame.w, h: f.frame.h } : null, duration: (+f.duration || 100) / 1000 }));
  const clips = new Map(), tags = (json.meta && json.meta.frameTags) || [];
  const entry = i => ({ FrameName: frames[i].name, Duration: frames[i].duration });
  for (const t of tags) {
    const from = Math.max(0, t.from | 0), to = Math.min(frames.length - 1, t.to | 0), fwd = [];
    for (let i = from; i <= to; i++) fwd.push(entry(i));
    const dir = String(t.direction || 'forward').toLowerCase();
    clips.set(String(t.name), dir === 'reverse' ? fwd.reverse() : dir === 'pingpong' ? fwd.concat(fwd.slice(1, -1).reverse()) : fwd);
  }
  if (!clips.size && frames.length) clips.set('Default', frames.map((_, i) => entry(i)));
  return { frames, clips, image: json.meta && json.meta.image || null };
}
export function clipLength(clip) { return clip.reduce((s, f) => s + Math.max(0, +f.Duration || 0), 0); }
// The frame (1-based) a clip shows at time t (seconds from its start; clamped to the clip).
export function frameAt(clip, t) {
  if (!clip.length) return 0;
  let acc = 0;
  for (let i = 0; i < clip.length; i++) { acc += Math.max(0, +clip[i].Duration || 0); if (t < acc) return i + 1; }
  return clip.length;
}
// Where a frame (1-based) starts in a clip.
export function frameStart(clip, n) { let acc = 0; for (let i = 0; i < Math.min(clip.length, n - 1); i++) acc += Math.max(0, +clip[i].Duration || 0); return acc; }
