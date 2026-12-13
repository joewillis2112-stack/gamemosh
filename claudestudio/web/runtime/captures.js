// CaptureService's device side (web/datamodel.js CaptureService; classes/CaptureService.yaml):
// - capture({ ui }): the 3D view as a PNG, read just after the second frame drawn from now (so what CaptureBegan's
//   handlers changed shows). With ui, the player's ScreenGuis are drawn over it (runtime/gui.js screenImages).
//   Gives { url, mime, w, h, blob }.
// - videoStart(limit, done): records the 3D view, a frame each time it's drawn (canvas.captureStream and MediaRecorder:
//   WebM, or MP4 where that's all there is) until videoStop or `limit` seconds. done(result, { url, mime, seconds, blob }), or done(result, null) if
//   nothing was recorded. Returns 'Success' or 'NoDeviceSupport'.
// - saveCaptures(items): each one downloaded. shareCapture(item, launchData): the device's share sheet with the file
//   (navigator.share, called inside the prompt's click so the browser allows it), else downloaded. Gives a promise of
//   whether it went.
export class Captures {
  constructor(dm, { canvas, scene, gui }) {
    Object.assign(this, { dm, canvas, scene, gui, rec: null, saved: [] });
    dm.hooks.capture = o => this.capture(o);
    dm.hooks.videoStart = (limit, done) => this.videoStart(limit, done);
    dm.hooks.videoStop = result => this.videoStop(result);
    dm.hooks.saveCaptures = items => items.forEach((c, i) => this.download(c, i));
    dm.hooks.shareCapture = (c, launchData) => this.share(c, launchData);
  }
  capture({ ui = false } = {}) {
    return new Promise((resolve, reject) => {
      let k = 0;
      const obs = this.scene.onAfterRenderObservable, o = obs.add(() => {
        if (++k < 2) return;
        obs.remove(o);
        try { // (inside the frame: the drawing buffer still holds it)
          const c = document.createElement('canvas');
          c.width = this.canvas.width; c.height = this.canvas.height;
          c.getContext('2d').drawImage(this.canvas, 0, 0);
          resolve(c);
        } catch (e) { reject(e); }
      });
    }).then(async c => {
      if (ui && this.gui.screenImages) {
        const r = this.canvas.getBoundingClientRect(), kx = c.width / r.width, ky = c.height / r.height, g = c.getContext('2d');
        for (const im of await this.gui.screenImages(kx)) g.drawImage(im.canvas, (im.x - r.left) * kx, (im.y - r.top) * ky, im.w * kx, im.h * ky);
      }
      const blob = await new Promise(res => c.toBlob(res, 'image/png'));
      return { url: URL.createObjectURL(blob), mime: 'image/png', w: c.width, h: c.height, blob };
    });
  }
  videoStart(limit, done) {
    if (typeof MediaRecorder === 'undefined' || !this.canvas.captureStream) return 'NoDeviceSupport';
    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(m => MediaRecorder.isTypeSupported(m));
    if (!mime) return 'NoDeviceSupport';
    // Each frame as it's drawn (a stream of rate 0 takes a frame when asked; asked after every render).
    let stream, rec, track;
    try { stream = this.canvas.captureStream(0); track = stream.getVideoTracks()[0]; rec = new MediaRecorder(stream, { mimeType: mime }); } catch { return 'NoDeviceSupport'; }
    const obs = this.scene.onAfterRenderObservable, drawn = obs.add(() => { if (track && track.requestFrame) track.requestFrame(); });
    const chunks = [], t0 = performance.now();
    let result = 'Success';
    const timer = setTimeout(() => { result = 'TimeLimitReached'; if (rec.state !== 'inactive') rec.stop(); }, limit * 1000);
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      clearTimeout(timer);
      obs.remove(drawn);
      for (const t of stream.getTracks()) t.stop();
      this.rec = null;
      const blob = new Blob(chunks, { type: mime.split(';')[0] });
      done(result, blob.size ? { url: URL.createObjectURL(blob), mime: blob.type, seconds: (performance.now() - t0) / 1000, blob } : null);
    };
    rec.start(250);
    this.rec = { rec, result: r => { result = r; } };
    return 'Success';
  }
  videoStop(result = 'Success') { if (this.rec && this.rec.rec.state !== 'inactive') { this.rec.result(result); this.rec.rec.stop(); } }
  name(c, i = 0) { return `capture-${new Date().toISOString().replace(/[:.]/g, '-')}${i ? '-' + i : ''}.${/png/.test(c.mime) ? 'png' : /mp4/.test(c.mime) ? 'mp4' : 'webm'}`; }
  download(c, i = 0) {
    const a = document.createElement('a');
    a.href = c.url; a.download = this.name(c, i);
    document.body.appendChild(a); a.click(); a.remove();
    this.saved.push(a.download);
  }
  share(c, launchData) {
    try {
      const file = new File([c.blob], this.name(c), { type: c.mime }), data = { files: [file], title: document.title };
      if (launchData) data.text = launchData;
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share(data).then(() => true, e => { if (e && e.name === 'AbortError') return false; this.download(c); return true; });
    } catch { /* (no File or share: downloaded below) */ }
    this.download(c);
    return Promise.resolve(true);
  }
  /** Tests: what was downloaded, and whether a recording runs. */
  state() { return { saved: this.saved.slice(), recording: !!this.rec }; }
}
