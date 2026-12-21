// Play a place: the shared look, Havok physics, the DataModel drawn by World,
// the place's scripts in Luau, and the player: character, camera, controls.
import { Vector3, Matrix } from '@babylonjs/core/Maths/math.js';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js';
import '@babylonjs/core/Physics/v2/physicsEngineComponent.js';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent.js';
import HavokPhysics from '@babylonjs/havok';
import { createRenderer, createSkybox } from './render.js';
import { DataModel, baseplateLighting, C3, V3, Rect, endWalk, checkPaths, statsTick, menuToggled, BODY_SCALES, keepDescription, Instance } from './datamodel.js';
import { walkStep } from './runtime/walk.js';
import { Npcs } from './runtime/npcs.js';
import { loadPlace } from './placefile.js';
import { startLuau } from './luau.js';
import { Output } from './runtime/output.js';
import createLuau from './luau.mjs';
import { World } from './runtime/world.js';
import { LocalLights } from './runtime/locallights.js';
import { Particles } from './runtime/particles.js';
import { Highlights } from './runtime/highlights.js';
import { Styles } from './runtime/styles.js';
import { Character } from './runtime/character.js';
import { FollowCamera, CameraSync, viewHalfHeight } from './runtime/camera.js';
import { Controls } from './runtime/controls.js';
import { Players } from './runtime/players.js';
import { characterOf } from './runtime/charforces.js';
import { BODY_PRESETS, describedBody, bodyColors, makeBody, bodyFile as makeBodyFile } from './runtime/bodygen.js';
import { Rigs } from './runtime/rigs.js';
import { animatedJoints } from './animation.js';
import { Gui } from './runtime/gui.js';
import { Surfaces } from './runtime/surfaces.js';
import { ConstraintDrawing } from './runtime/constraintdraw.js';
import { Adornments } from './runtime/adornments.js';
import { Dialogs } from './runtime/dialogs.js';
import { Viewports } from './runtime/viewports.js';
import { Particles2D } from './runtime/particles2d.js';
import { loadAnimatedImage } from './runtime/animatedimages.js';
import { DragDetectors } from './runtime/dragdetectors.js';
import { Tools } from './runtime/tools.js';
import { Accessories } from './runtime/accessories.js';
import { PlayerMouse } from './runtime/mouse.js';
import { Input } from './runtime/input.js';
import { VirtualInputs } from './runtime/virtualinput.js';
import { InputActions } from './inputactions.js';
import { UIDragDetectors } from './runtime/uidragdetectors.js';
import { HandleSet } from './runtime/handles.js';
import { SoundPlayer } from './runtime/soundplayer.js';
import { AudioGraph } from './runtime/audiograph.js';
import { ExplosionDrawing } from './runtime/explosions.js';
import { Ribbons } from './runtime/ribbons.js';
import { LegacyEffects } from './runtime/legacyeffects.js';
import { Prompts } from './runtime/prompts.js';
import { PromptUI } from './runtime/promptui.js';
import { Overhead } from './runtime/overhead.js';
import { ChatUI } from './runtime/chat.js';
import { MicButton } from './runtime/mic.js';
import SETCORE_SCRIPT from './corescripts/setcore.js';
import { Notifications } from './runtime/notifications.js';
import { Messages } from './runtime/messages.js';
import { VehicleHud } from './runtime/vehiclehud.js';
import { PartTouches } from './runtime/touches.js';
import { CollisionSummaries } from './runtime/collisionsummaries.js';
import { imageFrame } from './runtime/editableimages.js';
import { GuiNavigator } from './runtime/guinav.js';
import { ScreenOrientationSync } from './runtime/orientation.js';
import { Purchases } from './runtime/purchases.js';
import { Captures } from './runtime/captures.js';
import { VideoFrames } from './runtime/videoframes.js';
import { VideoPlayers } from './runtime/videoplayers.js';
import { Haptics } from './runtime/haptics.js';
import { Disconnect } from './runtime/disconnect.js';
import { LightingController } from './runtime/lighting.js';
import { Graphics } from './runtime/graphics.js';
import { Menu } from './runtime/menu.js';
import { Sky } from './runtime/sky.js';
import { CloudLayer } from './runtime/clouds.js';
import { Audio } from './runtime/audio.js';
import { CharacterSounds } from './runtime/charsounds.js';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
// The tier: the page's ?quality= if given (tests), else the player's graphics setting (runtime/graphics.js).
const R = createRenderer(canvas, { quality: q.get('quality') || 'high', preserveDrawingBuffer: !!q.get('test'), dynamicSky: true });
const { scene, engine } = R;

const GRAVITY = 196.2; // studs/s², Roblox's default

async function main() {
  const havok = await HavokPhysics({ locateFile: () => '../build/web/HavokPhysics.wasm' });
  scene.enablePhysics(new Vector3(0, -GRAVITY, 0), new HavokPlugin(true, havok));
  // Havok caps speed at 200 per second (a part falling from 100 studs reached it, and the cap shrank its sideways speed
  // too); Roblox has no such cap. Ours: high enough that nothing in a place meets it.
  scene.getPhysicsEngine().getPhysicsPlugin().setVelocityLimits(10000, 1000);

  const dm = new DataModel();
  const graphics = new Graphics(R, dm, q.get('quality'));
  const quality = graphics.tier;
  // Played from the editor: Studio's Output window shows every print, warn and error.
  const output = q.get('from') === 'editor' ? new Output() : null;
  const log = (s, lvl) => { (lvl === 2 ? console.error : console.log)('[luau] ' + s); if (output) output.add(s, lvl); };
  const vm = await startLuau(createLuau, dm, log);
  if (output) dm.hooks.clearOutput = () => output.clear(); // (LogService:ClearOutput)
  const world = new World(scene, dm, R.shadows, { quality });
  // The place: a Luau script that builds it, or a place file (.json, or 'session':
  // the one the editor just handed over for Play).
  const placeSrc = q.get('place') || '../places/baseplate.luau';
  // DataStoreService's records (web/datamodel.js): this browser's localStorage, one namespace per place (OURS: Roblox's are
  // the game's, on its servers). A page that can't use localStorage keeps them in memory.
  try {
    const ns = 'cs-ds:' + placeSrc + ':', ls = window.localStorage; ls.getItem(ns);
    dm.hooks.storage = { get: k => ls.getItem(ns + k), set: (k, v) => ls.setItem(ns + k, v), remove: k => ls.removeItem(ns + k), keys: () => Object.keys(ls).filter(k => k.startsWith(ns)).map(k => k.slice(ns.length)) };
  } catch { /* (no storage: in memory) */ }
  dm.hooks.locale = () => navigator.language; // (LocalizationService, Player.LocaleId)
  if (placeSrc === 'session' || placeSrc.endsWith('.json')) {
    const file = placeSrc === 'session' ? JSON.parse(sessionStorage.getItem('studio.place') || 'null') : await (await fetch(placeSrc)).json();
    for (const w of loadPlace(dm, file)) console.warn(w); // its Lighting children are in the file
  } else {
    baseplateLighting(dm); // a new place's Lighting children, before the place's scripts can change them
    vm.run('place', await (await fetch(placeSrc)).text());
  }

  // The player joins after the place's scripts (as in Roblox) and spawns on a SpawnLocation.
  // The character: the blocky default, or another rigged to its nodes (character maker stage 2).
  // 'session': the one the maker just handed over (a data URL in sessionStorage).
  let charSrc = q.get('character') || '../assets/characters/character-a.glb';
  if (charSrc === 'session') {
    const d = sessionStorage.getItem('studio.character');
    if (!d) throw new Error('no character was handed over');
    charSrc = new File([await (await fetch(d)).blob()], 'character.glb', { type: 'model/gltf-binary' });
  }
  // ?body=<preset> or ?body=<JSON of parameters>: an R15 body generated here (runtime/bodygen.js), its
  // shape adjustable, playing Roblox's R15 clips.
  let params = null;
  if (q.get('body')) {
    // (session: the parameters the character maker's body panel handed over.)
    const b = q.get('body') === 'session' ? sessionStorage.getItem('studio.body') || '{}' : q.get('body');
    params = b.trim().startsWith('{') ? JSON.parse(b) : (BODY_PRESETS[b] || BODY_PRESETS.studio);
  }
  // The place's body: a HumanoidDescription in StarterPlayer (datamodel.js, Bodies). Its BodyShape child
  // is the shape (else the player's ?body=, else our studio body); its scales and colours apply over it.
  const desc = dm.service('StarterPlayer').children.find(c => c.ClassName === 'HumanoidDescription');
  if (desc) { const shape = desc.children.find(c => c.ClassName === 'BodyShape'); params = describedBody(desc.props, shape && shape.props, params || BODY_PRESETS.studio); }
  // A generated body's file: its mesh detail from the fidelity tier (rounder, smoother parts on higher
  // tiers); on high and ultra one smooth skinned mesh (it bends at the joints), below a rigid mesh per part.
  let bodyTier = quality; // (the tier the body was last built for: Graphics' systems are told each change)
  const bodyFile = p => makeBodyFile(p, bodyTier);
  if (params) charSrc = bodyFile(params);
  const player = await Character.load(scene, charSrc, R.shadows, Vector3.Zero());
  if (params) { player.bodyParams = params; player.colors = bodyColors(params); }
  // A skin from the character maker: a URL, or 'session' for the one it just handed over.
  let skin = q.get('skin');
  if (skin === 'session') { try { skin = sessionStorage.getItem('studio.skin'); } catch (e) { skin = null; } }
  if (skin) await player.setSkin(skin);
  const players = new Players(dm, world, player, GRAVITY);
  if (q.get('spawnff') === '0') players.noSpawnForceField = true; // (the test runner's default: tools/play.mjs --spawnff)
  // A generated body rebuilt where it stands (one at a time): its R15 parts and joints resized
  // (charbody.js reshape), its colours kept.
  let rebuilding = Promise.resolve();
  const posedWaiters = []; // (dm.hooks.posed)
  const rebody = p => (rebuilding = rebuilding.then(async () => {
    const r = await Character.loadRes(scene, bodyFile(p));
    player.setBody(r.res, r);
    player.bodyParams = p;
    if (players.body) players.body.reshape();
  }));
  // Humanoid:ApplyDescriptionAsync on the player's generated body: the description's BodyShape (else the
  // body's own shape), scales and colours. Only colours changed: recoloured in place (through BodyColors).
  dm.hooks.applyDescription = async (hum, desc) => {
    if (hum !== players.humanoid || !player.bodyParams || !players.body) return; // (other bodies, and a StarterCharacter, keep theirs: OURS)
    const shape = desc.children.find(c => c.ClassName === 'BodyShape');
    const next = describedBody(desc.props, shape && shape.props, player.bodyParams), { colors, ...form } = next, { colors: was, ...old } = player.bodyParams;
    if (JSON.stringify(form) !== JSON.stringify(old)) await rebody(next);
    if (hum !== players.humanoid || hum.destroyed) return; // respawned meanwhile
    const bc = players.body.bodyColors;
    for (const [g, c] of Object.entries(bodyColors(next))) if (bc && !bc.destroyed) dm.set(bc, g + 'Color3', new C3(...c)); else player.setColors({ [g]: c }); // (BodyColors recolours the body: players.js)
    syncScales(hum, desc); // (its body scale values follow the description)
  };
  // After the next frame's physics, once the bodies' parts are where their rigs are (a rebuilt body's parts are posed
  // the frame after: AvatarRules measure the body from them, datamodel.js applyAvatarRules).
  dm.hooks.posed = () => new Promise(r => posedWaiters.push(r));
  // The player's body's height for a description (AvatarRules' CustomScale: datamodel.js applyAvatarRules).
  dm.hooks.bodyHeight = (hum, desc) => {
    if (hum !== players.humanoid || !player.bodyParams) return 0;
    const shape = desc.children.find(c => c.ClassName === 'BodyShape');
    return makeBody(describedBody(desc.props, shape && shape.props, player.bodyParams)).height;
  };
  // The player's body scale values (datamodel.js BODY_SCALES): kept in step with what's applied, and a script's change
  // to one re-applies the description with it (once for all a script's changes in one run), unless
  // AutomaticScalingEnabled is off.
  let syncing = false, rescale = false;
  const scaleValue = (hum, n) => hum.children.find(c => c.ClassName === 'NumberValue' && c.props.Name === n);
  function syncScales(hum, desc) {
    syncing = true;
    try { for (const [n, k] of Object.entries(BODY_SCALES)) { const v = scaleValue(hum, n); if (v && v.props.Value !== desc.props[k]) dm.set(v, 'Value', desc.props[k]); } } finally { syncing = false; }
  }
  // A script setting a character part's AssemblyLinearVelocity (or Velocity) sets the character's (runtime/charforces.js).
  dm.watch((inst, key) => {
    if (key !== 'AssemblyLinearVelocity' && key !== 'AssemblyAngularVelocity') return;
    const ch = characterOf(inst);
    if (ch) { if (key === 'AssemblyLinearVelocity') ch.setVelocity(inst.props[key]); else ch.setAngular(inst.props[key]); }
  });
  dm.watch((inst, key) => {
    const hum = players.humanoid;
    if (syncing || rescale || key !== 'Value' || !hum || inst.parent !== hum || inst.ClassName !== 'NumberValue' || !(inst.props.Name in BODY_SCALES)) return;
    rescale = true;
    queueMicrotask(async () => {
      rescale = false;
      if (hum !== players.humanoid || hum.destroyed || hum.props.AutomaticScalingEnabled === false) return;
      const cur = hum.children.find(c => c.ClassName === 'HumanoidDescription'), d = cur ? dm.clone(cur) : new Instance(dm, 'HumanoidDescription');
      for (const [n, k] of Object.entries(BODY_SCALES)) { const v = scaleValue(hum, n); if (v) d.props[k] = v.props.Value; }
      await dm.hooks.applyDescription(hum, d);
      if (!hum.destroyed) keepDescription(hum, d);
    });
  });
  // A respawned character is the place's body again (Roblox loads it afresh; what was applied is gone).
  const spawnBody = params;
  players.beforeSpawn = () => {
    if (!spawnBody || player.bodyParams === spawnBody) return;
    const { colors: a, ...now } = player.bodyParams, { colors: b, ...was } = spawnBody;
    player.setColors(bodyColors(spawnBody)); // (before the new character's BodyColors are made from them)
    if (JSON.stringify(now) !== JSON.stringify(was)) rebody(spawnBody); else player.bodyParams = spawnBody;
  };
  // A tier change rebuilds a generated body at the new tier's detail.
  graphics.add({ setTier: t => { bodyTier = t; if (player.bodyParams) rebody(player.bodyParams); } });
  // How much Terrain water a point is in (runtime/character.js swims in it), for the player and NPCs.
  const waterAt = (x, y, z) => { const T = dm.workspace.children.find(c => c.ClassName === 'Terrain'); return T && T.voxels ? T.voxels.waterAt(x, y, z) : 0; };
  player.water = waterAt;
  // The camera's look vector (the player swims where it looks).
  player.look = () => { const c = dm.workspace.props.CurrentCamera, f = c && c.props.CFrame; return f ? [-f.m[5], -f.m[8], -f.m[11]] : null; };
  // The character's AnimationTracks (its Humanoid's Animator) pose it over its own clips.
  // Humanoid:GetRelativeVelocityAtFloor: the floor's velocity under the character (when airborne, the one it left).
  dm.hooks.floorVelocity = hum => { if (hum !== players.humanoid) return null; const v = player.grounded ? player.floorVel : player.carried; return v ? [v.x, v.y, v.z] : null; };
  player.joints = () => { const h = players.humanoid, a = h && !h.destroyed && h.children.find(c => c.ClassName === 'Animator'), j = a ? animatedJoints(a) : new Map(); return dm.hooks.toolPose && players.hasCharacter ? dm.hooks.toolPose(players.model, j) : j; };
  const rigs = new Rigs(scene, dm, R.shadows, { quality });
  graphics.add(rigs);
  const npcs = new Npcs({ scene, dm, world, shadows: R.shadows, gravity: GRAVITY, quality }); // rigs with unanchored roots walk
  npcs.water = waterAt;
  graphics.add(npcs);
  // Characters touch characters: the player's body and the NPCs' (runtime/humevents.js).
  players.others = () => npcs.bodies();
  npcs.player = () => players.hasCharacter && !players.dead ? [{ root: players.root, char: player }] : [];
  await rigs.load();
  players.join();
  const gui = new Gui(dm, players);
  // BillboardGuis' view of the world (runtime/gui.js): where a point draws on the page, how many page pixels a stud
  // is at a distance, and whether something stands between the camera and a point.
  gui.view = {
    project(p) {
      const cam = scene.activeCamera, W = engine.getRenderWidth(), H = engine.getRenderHeight(), r = canvas.getBoundingClientRect();
      const T = cam.getViewMatrix(true).multiply(cam.getProjectionMatrix(true)); // (this frame's camera: the scene's matrix is last frame's until it renders)
      const v = Vector3.Project(new Vector3(p[0], p[1], p[2]), Matrix.IdentityReadOnly, T, cam.viewport.toGlobal(W, H));
      return v.z > 0 && v.z < 1 ? { x: r.left + v.x * r.width / W, y: r.top + v.y * r.height / H } : null;
    },
    perStud(d) { const r = canvas.getBoundingClientRect(); return (r.height / 2) / viewHalfHeight(scene.activeCamera, d); },
    // A homogeneous world point [x, y, z, w]'s page position as [X, Y, W] (page px = X/W, Y/W; W > 0 in front of
    // the camera), linear in the point: SurfaceGuis' CSS 3D transform.
    homog(p) {
      const cam = scene.activeCamera, r = canvas.getBoundingClientRect(), T = cam.getViewMatrix(true).multiply(cam.getProjectionMatrix(true)).m;
      const c = [0, 1, 2, 3].map(j => p[0] * T[j] + p[1] * T[4 + j] + p[2] * T[8 + j] + p[3] * T[12 + j]);
      return [r.left * c[3] + (c[0] + c[3]) / 2 * r.width, r.top * c[3] + (c[3] - c[1]) / 2 * r.height, c[3]];
    },
    eye() { const cam = scene.activeCamera; cam.getViewMatrix(true); const p = cam.globalPosition; return [p.x, p.y, p.z]; }, // (this frame's camera, as project)
    occluded(from, to, ignore) {
      const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], len = Math.hypot(...d);
      const hit = dm.raycast(new V3(...from), new V3(...d), { filter: ignore });
      return hit.length > 0 && hit[4] < len - 0.05;
    },
  };
  gui.setTier(quality); graphics.add(gui);
  const surfaces = new Surfaces(scene, world, gui); // SurfaceGuis on their faces
  const constraintDrawing = new ConstraintDrawing(scene, dm, world); // Visible ropes, rods and springs
  const adornments = new Adornments(scene, dm); // SelectionBox, SelectionSphere, the HandleAdornments
  const handleSet = new HandleSet(scene, dm, canvas); // Handles and ArcHandles (runtime/handles.js)
  const camera = new FollowCamera(scene, player);
  camera.characterModel = () => players.model && !players.model.destroyed ? players.model : null; // (Poppercam ignores the character's own parts)
  camera.ugs = dm.userGameSettings(); // (UserGameSettings.RotationType: runtime/camera.js)
  // UserGameSettings:InFullScreen and FullscreenChanged: the page's full screen.
  dm.hooks.fullscreen = () => !!document.fullscreenElement;
  document.addEventListener('fullscreenchange', () => dm.fire(dm.userGameSettings(), 'FullscreenChanged', [!!document.fullscreenElement]));
  scene.activeCamera = camera.cam;
  R.attachCamera(camera.cam);
  const camSync = new CameraSync(dm, camera, canvas, world);
  const sky = new Sky(scene, '../assets/sky/sky_1k_nosun.hdr', { quality });
  sky.attach(createSkybox(scene, sky.env)); // the same cube you see is the one that lights the scene
  const lighting = new LightingController(R, scene, dm, camera.cam, sky, quality);
  const clouds = new CloudLayer(dm, scene, sky); // a Clouds under the Terrain (runtime/clouds.js)
  lighting.update();
  const localLights = new LocalLights(scene, dm, world, { quality, sunShadows: R.shadows });
  localLights.update();
  const particles = new Particles(scene, dm, world, { quality, localLights });
  graphics.add(lighting, localLights, particles, world);
  const styles = new Styles(scene, dm, camera.cam, { sun: R.sun });
  const highlights = new Highlights(scene, dm, world, { rigs, localCharacter: () => { const h = players.humanoid; return h && !h.destroyed && h.parent ? { model: h.parent, meshes: player.meshes } : null; } });
  await lighting.settled(); // the sky drawn into the environment for the starting time
  const controls = new Controls(canvas, camera);
  const tools = new Tools(dm, world, players); // Tools held, picked up, dropped and used (runtime/tools.js)
  const accessories = new Accessories(dm, world); // Accessories worn (runtime/accessories.js)
  const mouse = new PlayerMouse(dm, canvas, players); // Player:GetMouse()
  const dragDetectors = new DragDetectors(dm, players, controls, canvas); // DragDetectors dragged by mouse or finger (runtime/dragdetectors.js)
  tools.mouseFor = model => (players.hasCharacter && model === players.model && players.player ? dm.mouseOf(players.player) : null); // (Tool.Equipped's argument: the player's Mouse; an NPC's tool gets nil)
  controls.onActivate = (down, x, y, touch) => { if (touch) mouse.touch(down, x, y); tools.activate(null, down); }; controls.onDrop = () => tools.drop();
  dm.hooks.toolPose = (model, joints) => tools.withPose(model, joints); // the hold pose and toolanim under scripts' tracks
  const menu = new Menu(gui.root, graphics); // Esc or the top-left button: Graphics Mode and Quality
  menu.onOpen = () => controls.keys.clear();
  gui.onFocus = () => controls.keys.clear(); // a TextBox took the keyboard: held movement keys let go
  gui.small = controls.isTouch;
  const input = new Input(dm, { canvas, controls, camera, camSync, gui, menu, mouse }); // UserInputService's events and InputObjects (runtime/input.js)
  const virtualInputs = new VirtualInputs(dm, { canvas, gui }); // UserInputService:CreateVirtualInput's input (runtime/virtualinput.js)
  const inputActions = new InputActions(dm); // InputContext / InputAction / InputBinding (web/inputactions.js), fed by runtime/input.js and runtime/gui.js
  const uiDragDetectors = new UIDragDetectors(dm, gui); // UIDragDetector (runtime/uidragdetectors.js)
  // The active gamepad's buttons the default scripts use (mashup-research/ROBLOX_GAMEPAD_2026-12-07.md): ButtonR2 activates
  // the held tool (Roblox's BindActivate), L1 / R1 move along the hotbar; ButtonStart opens and closes the menu (OURS:
  // the button Roblox uses isn't in the scripts read). Not while the page's UI or an action took the press.
  const guiNav = new GuiNavigator(dm, gui.root); // gamepad GUI selection (runtime/guinav.js)
  const orientation = new ScreenOrientationSync(dm); // PlayerGui.ScreenOrientation / CurrentScreenOrientation
  // GuiService.ReducedMotionEnabled: the device's reduced-motion setting (the browser's prefers-reduced-motion).
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const syncMotion = () => dm.set(dm.service('GuiService'), 'ReducedMotionEnabled', reducedMotion.matches);
  syncMotion(); reducedMotion.addEventListener('change', syncMotion);
  input.navActive = () => !!guiNav.selected();
  input.onPadStick = stick => guiNav.stick(stick, dm.clock || 0);
  dm.hooks.guiFirst = under => guiNav.first(under); // (GuiService:Select)
  input.onPadButton = (kc, down, taken) => {
    if (guiNav.press(kc, down)) return; // (the selection's buttons first: ButtonSelect, ButtonB, the DPad, ButtonA)
    if (down && kc === 'ButtonStart') { if (!input.casSunk.has('ButtonStart')) menu.toggle(); return; } // (closes it too)
    if (taken && down) return;
    if (kc === 'ButtonR2') tools.activate(null, down);
    else if (down && gui.hotbar) gui.hotbar.padButton(kc); // (L1, R1)
  };
  controls.padSensitivity = () => Math.max(0, +dm.userGameSettings().props.GamepadCameraSensitivity || 0);
  controls.lockTurning = () => input.turnsCamera();
  players.onSpawn = () => camera.snapBehind();
  camSync.pre(); camera.update(0); camSync.write(); // the Camera's properties before the first frame
  const audio = new Audio();
  await audio.load();
  const soundPlayer = new SoundPlayer(dm, audio); // Sound instances heard (runtime/soundplayer.js)
  const audioGraph = new AudioGraph(dm, audio, soundPlayer); // the audio API heard: AudioPlayer, Wire, emitters (runtime/audiograph.js)
  const explosions = new ExplosionDrawing(scene, dm, { particles, localLights }); // Explosion fireballs (runtime/explosions.js)
  const ribbons = new Ribbons(scene, dm, { world, particles }); // Beams and Trails (runtime/ribbons.js)
  const legacyEffects = new LegacyEffects(dm, particles); // Fire, Smoke, Sparkles (runtime/legacyeffects.js)
  const prompts = new Prompts(dm, players, { isTouch: controls.isTouch }); // ProximityPrompts shown, held, triggered (runtime/prompts.js)
  const promptUI = new PromptUI(prompts, gui, gui.root); // their default look: Claude Studio's own (runtime/promptui.js)
  const dialogs = new Dialogs(dm, players, gui, gui.root); // NPC Dialogs: badges and conversations, our own look (runtime/dialogs.js)
  const viewports = new Viewports(dm, gui, { quality: 'low' }); // ViewportFrames' pictures, each a scene of its own (runtime/viewports.js)
  const particles2d = new Particles2D(dm, gui); // ParticleEmitter2D's particles over their GuiObjects
  dm.hooks.loadAnimatedImage = loadAnimatedImage; // (AnimatedImage content: AnimationPlayer, AnimationClipProvider)
  const overhead = new Overhead(dm, players, gui); // each Humanoid's name and health over its Head (runtime/overhead.js)
  // StarterGui:SetCore's entries (web/corescripts/setcore.js); SendNotification drawn by runtime/notifications.js.
  const notifications = new Notifications(dm, gui.root);
  const messages = new Messages(dm, gui.root); // Message and Hint (deprecated, still shown: runtime/messages.js)
  const partTouches = new PartTouches(dm, world); // Touched / TouchEnded between parts (runtime/touches.js; the character's are humevents')
  const collisionSummaries = new CollisionSummaries(dm, world, partTouches); // BasePart:BindToCollisionSummaries
  const vehicleHud = new VehicleHud(dm, players, gui.root); // VehicleSeat.HeadsUpDisplay's speed bar (runtime/vehiclehud.js)
  const purchases = new Purchases(dm, gui.root); // MarketplaceService's purchase prompts (runtime/purchases.js)
  const captures = new Captures(dm, { canvas, scene, gui }); // CaptureService's screenshots and video (runtime/captures.js)
  const videoFrames = new VideoFrames(dm, gui); // VideoFrames' <video> elements (runtime/videoframes.js)
  const videoPlayers = new VideoPlayers(dm, gui, videoFrames); // VideoPlayers' <video> elements, drawn on wired VideoDisplays (runtime/videoplayers.js)
  audioGraph.videos = videoPlayers; // (a VideoPlayer wired to the audio instances: its sound through them)
  const haptics = new Haptics(dm, input.pads); // HapticEffects on pads and phones (runtime/haptics.js)
  const disconnect = new Disconnect(dm, gui.root); // Player:Kick's notice; the game stops (runtime/disconnect.js)
  // Input marks the player active (Player.Idled, runtime/players.js); the page going away ends the session (BindToClose).
  for (const ev of ['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart']) addEventListener(ev, () => { dm.lastActive = dm.clock || 0; }, { passive: true, capture: true });
  addEventListener('pagehide', () => { dm.close('Unknown'); vm.flush(); });
  vm.run('SetCore', SETCORE_SCRIPT);
  // The chat: TextChatService's default channels and commands start (luau/lib_chat.h), before the place's scripts;
  // the window, input bar and bubbles (runtime/chat.js).
  const chat = new ChatUI(dm, gui.root, { gui, players, touch: controls.isTouch });
  const mic = new MicButton(dm, gui.root, audioGraph); // (AudioDeviceInput: the local player's microphone, runtime/mic.js)
  chat.onFocus = () => controls.keys.clear();
  dm.hooks.memoryBytes = () => (performance.memory && performance.memory.usedJSHeapSize) || 0; // (Stats:GetTotalMemoryUsageMb; Chromium tells)
  dm.hooks.chatConsole = () => { if (output && output.el) { output.el.classList.remove('closed'); } };
  vm.run('Chat', 'game:GetService("TextChatService"):__ChatStart()');
  // GuiService (web/datamodel.js): the menu's state; the view's size; the top bar's free area, right of the menu and chat
  // buttons; the display size; TouchControlsEnabled turning the touch controls off and on.
  menu.onToggle = open => menuToggled(dm, open);
  dm.hooks.viewport = () => [innerWidth, innerHeight];
  const guiService = () => {
    const g = dm.services.GuiService; if (!g) return;
    const right = [menu.button, chat.button].filter(b => b.style.display !== 'none').reduce((m, b) => Math.max(m, b.getBoundingClientRect().right), 0);
    const r = new Rect(right ? right + 8 : 0, 0, innerWidth, 58), now = g.props.TopbarInset;
    if (!(now instanceof Rect && now.equals(r))) dm.set(g, 'TopbarInset', r);
    const size = controls.isTouch && Math.min(innerWidth, innerHeight) < 600 ? 'Small' : 'Medium';
    if (((g.props.ViewportDisplaySize && g.props.ViewportDisplaySize.name) || g.props.ViewportDisplaySize) !== size) dm.set(g, 'ViewportDisplaySize', size);
  };
  dm.onEvent((inst, ev, args) => { if (ev === 'ServiceAdded' && args[0] && args[0].ClassName === 'GuiService') guiService(); });
  addEventListener('resize', guiService);
  dm.watch((inst, key) => {
    if (key === 'CoreGui' || key === 'CoreSettings') guiService();
    if (inst && ((inst.ClassName === 'GuiService' && key === 'TouchControlsEnabled') || (inst.ClassName === 'UserInputService' && key === 'ModalEnabled'))) { // (ModalEnabled: the deprecated switch)
      const gs = dm.services.GuiService, uis = dm.services.UserInputService;
      controls.setTouchEnabled(!(gs && gs.props.TouchControlsEnabled === false) && !(uis && uis.props.ModalEnabled));
    }
  });
  dm.watch((inst, key) => { if (key === 'CoreSettings') { menu.button.style.display = dm.coreSettings.TopbarEnabled === false ? 'none' : ''; menu.setResetEnabled(dm.coreSettings.ResetEnabled !== false); } });
  // The menu's Reset Character (ResetCharacter.lua's onResetFunction): ResetButtonCallback true sets the Humanoid's Health
  // to 0; a BindableEvent is fired instead.
  menu.onReset = () => {
    const cb = dm.coreSettings.ResetButtonCallback;
    if (cb === true) { const ch = players.model, hum = ch && ch.children.find(c => c.ClassName === 'Humanoid'); if (hum) dm.set(hum, 'Health', 0); }
    else if (cb && cb.ClassName === 'BindableEvent') dm.fire(cb, 'Event', []);
  };
  const sounds = new CharacterSounds(audio, player, camera);
  players.onDied = () => sounds.died();

  // One clock for scripts, physics, the player and animation. Tests step it at a fixed 1/60 s.
  // A frame, in Roblox's order (RunService's docs): PreAnimation and
  // PreSimulation/Stepped, then physics (Havok, then the character), then
  // PostSimulation/Heartbeat, then waiting threads resume (task.wait), then
  // the camera (Roblox's camera scripts, bound at render priority Camera),
  // PreRender/RenderStepped, and the frame is drawn.
  let t = 0;
  const fixed = !!q.get('test');
  const frameDt = () => fixed ? 1 / 60 : Math.min(engine.getDeltaTime() / 1000, 1 / 20);
  const run = dm.service('RunService');
  const fire = (ev, args) => { dm.fire(run, ev, args); vm.flush(); };
  // Workspace.Gravity (studs/s², down; classes/Workspace.yaml): the parts' (Havok), the characters' falls and their
  // JumpHeight's take-off speed, and the constraints' (runtime/constraints.js reads it). Read each frame.
  let G = GRAVITY;
  const syncGravity = () => {
    const g = +dm.workspace.props.Gravity;
    if (!Number.isFinite(g) || g === G) return;
    G = g; players.gravity = npcs.gravity = g;
    scene.getPhysicsEngine().setGravity(new Vector3(0, -g, 0));
  };
  const beforePhysics = dt => {
    syncGravity();
    fire('__Collections', []); // (CreateCollection's collections: members join and leave, luau/lib_callbacks.h)
    fire('PreAnimation', [dt]); fire('__Animation', [dt]); // (BindToAnimation's fixed steps, before the animators)
    dm.stepAnimations(dt); // AnimationTracks advance (their events queue for the scripts)
    dm.stepMotors(dt); // (classic Motors turn toward their DesiredAngle)
    dm.stepAnimationPlayers(dt); // (AnimationPlayers' frames: their ImageLabels redraw)
    dm.stepVideo(dt); // (VideoPlayers' clocks: runtime/videoplayers.js follows them)
    fire('PreSimulation', [dt]); fire('Stepped', [t, dt]); fire('__Simulation', [dt]); // (BindToSimulation's fixed steps)
    dm.stepClock(dt); // Debris
    dm.stepTweens(dt); vm.flush(); // tweens move parts before physics sees them
    world.trackMotion(dt); // how anchored parts moved this frame, so moving floors carry
    world.prePhysics(); // the joint graph current, welded assemblies' bodies built
    dragDetectors.update(dt); vm.flush(); // (a drag's motion, and the scripts' answers to it, before physics)
    collisionSummaries.before(); // (the velocities going into the step, for RelativeVelocity)
  };
  let lastBeat = 0; // (the last tick's work, in seconds: Stats.HeartbeatTime)
  const tick = dt => {
    if (dm.kicked) return; // (Player:Kick: the session has ended)
    statsTick(dm, { frame: dt, heartbeat: lastBeat }); // (Stats, when a script has it)
    const beat0 = performance.now();
    t += dt;
    framePhysics = false;
    input.update(); // the camera's mouse lock, GetMouseDelta's frame
    if (gui.hotbar) gui.hotbar.padTick(); // (a gamepad's L1 / R1, 0.06 s on)
    const c = controls.read(dt);
    players.driveInput = [c.x, c.y]; // (a VehicleSeat's Steer and Throttle: runtime/players.js)
    const scriptJump = players.preStep();
    // No character (not spawned yet, or a script removed it): nothing to drive.
    if (players.hasCharacter) {
      // The player's input is Roblox's control script calling Humanoid:Move every frame: input ends a MoveTo,
      // and overwrites a script's Move; with none, a MoveTo walks the character (runtime/walk.js).
      const hum = players.humanoid;
      if (hum.walk && (hum.walk.kind === 'dir' || Math.hypot(c.dx, c.dz) > 1e-3)) { endWalk(hum, false); hum.walk = null; }
      const w = hum.walk ? walkStep(hum, player.holder.position, t) : null;
      if (w) { c.dx = w[0]; c.dz = w[1]; }
      player.setInput(c.dx, c.dz, c.jump || scriptJump, c.touch, w ? w[2] : null);
      player.disabled = hum.stateDisabled; if (hum.forceJump) { player.forceJump = !players.dead; hum.forceJump = false; } // (SetStateEnabled, ChangeState(Jumping))
      player.step(dt, G);
    }
    npcs.update(t, dt);
    checkPaths(dm, t); // Path.Blocked / Unblocked for paths scripts listen to
    players.postStep(t);
    prompts.update(dt);
    tools.update(dt); // held tools in their hands, pickups
    accessories.update(); // worn accessories where their welds hold them
    mouse.update();
    world.syncFromPhysics();
    partTouches.update();
    collisionSummaries.update(t);
    fire('PostSimulation', [dt]); fire('Heartbeat', [dt]);
    for (const r of posedWaiters.splice(0)) r(); // (dm.hooks.posed: the bodies are where this frame put them)
    dm.flushDeferred(); // yields whose values were ready (dm.defer) resume now
    vm.step(t);
    if (!camSync.scriptable()) { camSync.pre(); camera.update(dt); camSync.write(); } else camSync.size();
    fire('__RenderStep', [dt]); fire('PreRender', [dt]); fire('RenderStepped', [dt]); // (BindToRenderStep's functions run on __RenderStep, luau/lib_callbacks.h)
    camSync.apply();
    rigs.update(dt);
    world.updateSkins(); // (skinned meshes follow their Bones' Transforms: runtime/world.js)
    imageFrame(); // (one EditableImage's picture may be made again this frame: runtime/editableimages.js)
    dm.styles.restyle(); dm.styles.step(dt); // UI styles and their transitions (web/uistyles.js), before the layout
    gui.update(dt);
    particles2d.update(dt); // ParticleEmitter2Ds over their GuiObjects (after the layout)
    guiNav.update(); // (after the layout: the mark where its object now is)
    orientation.update();
    viewports.update();
    promptUI.update(dt); // (after the camera: cards at this frame's projection)
    dialogs.update(dt);
    overhead.update(dt);
    chat.update(dt);
    mic.update();
    notifications.update(dt);
    messages.update();
    vehicleHud.update();
    surfaces.update();
    constraintDrawing.update();
    adornments.update();
    handleSet.update();
    videoFrames.update();
    videoPlayers.update();
    haptics.update();
    lighting.update();
    clouds.update(dt);
    localLights.update();
    legacyEffects.update();
    particles.update(dt);
    styles.update();
    highlights.update();
    sounds.update(dt);
    soundPlayer.update();
    audioGraph.update();
    explosions.update(dt);
    ribbons.update(dt);
    lastBeat = (performance.now() - beat0) / 1000;
  };
  if (fixed) scene.getPhysicsEngine().setTimeStep(1 / 60);
  let simulating = false;
  // Physics steps at 240 Hz, Roblox's solver rate. At one 60 Hz step, Havok
  // (tuned for metres under 9.8 m/s²) let a stack of parts under 196.2
  // studs/s² sink 0.17 studs and wobble at 1-2 studs/s; at 240 Hz it rests.
  // The frame's events still fire once, before the first substep.
  scene.getPhysicsEngine().setSubTimeStep(1000 / 240);
  let framePhysics = false;
  scene.onBeforePhysicsObservable.add(() => { if (!framePhysics) { framePhysics = true; beforePhysics(frameDt()); } });
  // Constraints act every substep (runtime/constraints.js), after the frame's bodies are built.
  scene.onBeforePhysicsObservable.add(() => world.constraints.substep(scene.getPhysicsEngine().getSubTimeStep() / 1000 || 1 / 60));
  scene.onAfterPhysicsObservable.add(() => world.constraints.after());
  scene.onBeforeRenderObservable.add(() => { if (!simulating) tick(frameDt()); if (!fixed) graphics.frame(); });
  await scene.whenReadyAsync();
  // Played from the editor: Stop goes back to it with the place as it was before Play (Studio's Stop).
  if (q.get('from') === 'editor') {
    const stop = document.createElement('button');
    stop.textContent = 'Stop'; stop.id = 'stop';
    stop.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:10;height:36px;padding:0 18px;border:0;border-radius:8px;background:#d9363e;color:#fff;font:600 14px system-ui,sans-serif';
    // Stop: back to the editor (open, line: which script to open there and where, from an Output link).
    const back = (open, line) => { const p = new URLSearchParams(q); p.set('place', 'session'); p.delete('from'); p.delete('open'); p.delete('line'); if (open) { p.set('open', open); p.set('line', line); } location.href = 'editor.html?' + p; };
    stop.addEventListener('click', () => back());
    output.onOpen = back;
    document.body.appendChild(stop);
    output.mount();
  }
  window.studio = {
    dm, vm, world, scene, output, cam: camera.cam, camera, camSync, partTouches, graphics, menu, player, players, virtualInputs, inputActions, uiDragDetectors, handleSet, rigs, npcs, controls, audio, sounds, gui, particles2d, lighting, clouds, localLights, particles, highlights, styles, sky, R, surfaces, constraintDrawing, adornments, tools, accessories, input, soundPlayer, audioGraph, explosions, ribbons, legacyEffects, prompts, promptUI, dialogs, viewports, dragDetectors, overhead, notifications, messages, purchases, captures, videoFrames, videoPlayers, haptics, disconnect, chat, mic, ready: true,
    // Test hook: render n frames, each one fixed step, holding `input` ({ move: [x, y], jump, touch }).
    frames(n, input) { controls.override = input === 'live' ? null : input || { move: [0, 0] }; for (let i = 0; i < n; i++) scene.render(); controls.override = null; },
    // The player's animations from their start (tools/play.mjs waitLog: after a wait that took however many frames
    // loading needed, so the idle sway is at the same point in every run).
    restartAnimations() { for (const l of player.anim.layers) l.time = 0; },
    // Same steps without drawing (physics, then the tick, as scene.render orders them), for measuring.
    sim(n, input) {
      controls.override = input === 'live' ? null : input || { move: [0, 0] };
      simulating = true;
      for (let i = 0; i < n; i++) { scene._advancePhysicsEngineStep(1000 / 60); tick(1 / 60); }
      simulating = false; controls.override = null;
    },
  };
  if (!q.get('test')) engine.runRenderLoop(() => scene.render());
}
main().catch(e => { console.error(e); window.studio = { error: String(e && e.stack || e) }; });
