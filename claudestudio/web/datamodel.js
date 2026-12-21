// The Instance tree: classes, properties, methods and events, following the
// shapes in Roblox's public API reference so Luau scripts read the same.
// Luau reaches it through `host` (see bridge in luau.js): values cross as
// {t, n, s, v} with the tags in binding.cpp.
import { CF } from './cframe.js';
import { castRay } from './raycast.js';
import { obbOverlap, sphereObb, solid, solidsOverlap, castSolid, castAny, meshSolid, overlapAny } from './overlap.js';
import { ease, lerpValue } from './tween.js';
import { compileSequence, compileCurveAnimation, stepTracks, stopTrack, animatedJoints } from './animation.js';
import { clipLength, frameAt, frameStart } from './animatedimage.js';
import { Voxels, CELL, shapes, boxBounds, TERRAIN_MATERIALS, MATERIAL_INDEX } from './terrain/voxels.js';
import './terrain/mesher.js'; // (its meshes serve workspace:Raycast against Terrain)
import { BrickColor, defineBrickColor, brickColorOf } from './brickcolor.js';
import { Font, fontFromEnum, enumFromFont, familyInfo, FONT_WEIGHTS, FONT_STYLES } from './fonts.js';
import { Assemblies, isJoint } from './assembly.js';
import { ROBLOX_SERVICES } from './servicenames.js';
import { DUMP_ENUMS } from './enumsdump.js';
import { BODY_PRESETS, SHAPE_PROPS, makeBody, describedBody } from './runtime/bodygen.js';
import { navOf, computePath, occlusion, AGENT } from './pathfinding.js';
import { PHYSICAL } from './runtime/physprops.js';
import { compileSelector, queryDescendants, matchesSelector } from './selector.js';
import { StyleEngine, QUERY_CONDITIONS } from './uistyles.js';
import { PixelImage, MAX_SIZE as IMAGE_MAX } from './editable/image.js';
import { EditMesh } from './editable/mesh.js';
import { zstdCompress, zstdDecompress, zstdContentSize } from './codec/zstd.js';
import { HASHES } from './codec/hash.js';
import { MODES, insertKey, sortedKeys, keyIndicesAt, floatAt, rotationAt, valueAt, eulerCF } from './curves.js';
export { CF, BrickColor, Font, enumItem };
export const T = { NIL: 0, BOOL: 1, NUM: 2, STR: 3, VEC: 4, INST: 5, METHOD: 6, SIGNAL: 7, ERR: 8, LIST: 9, COLOR: 10, ENUM: 11, CFRAME: 12, DICT: 13, TWEENINFO: 14, UDIM: 15, UDIM2: 16, VEC2: 17, NUMRANGE: 18, NUMSEQ: 19, COLORSEQ: 20, BRICKCOLOR: 21, FONT: 22, FN: 23, PHYSPROPS: 24, RECT: 25, DATETIME: 26, RAY: 27, CONTENT: 28, BUFFER: 29, AXES: 30, FACES: 31, HANDLE: 32 };
// UI datatypes: UDim (scale, integer offset), UDim2 (x and y UDims), Vector2.
export class UDim { constructor(s = 0, o = 0) { this.s = Math.fround(s); this.o = Math.trunc(o); } }
export class UDim2 { constructor(xs = 0, xo = 0, ys = 0, yo = 0) { this.xs = Math.fround(xs); this.xo = Math.trunc(xo); this.ys = Math.fround(ys); this.yo = Math.trunc(yo); } }
export class V2 { constructor(x = 0, y = 0) { this.x = Math.fround(x); this.y = Math.fround(y); } }
// Particle datatypes (mashup-research/ROBLOX_PARTICLES_2026-11-13.md): float32 values, as Roblox
// stores them. NumberRange: min, max. NumberSequence: keypoints [time, value, envelope];
// ColorSequence: keypoints [time, Color3]. Sequences keep Roblox's rules (the binding checks them on
// construction): at least two keypoints, non-descending times from 0 to 1.
// The JS constructors check the same rules with the same words, so engine code, the editor and
// place files can't make one Luau would refuse.
const f32 = Math.fround;
function checkTimes(k, type) {
  if (k.length < 2) throw new Error(`${type} requires at least 2 keypoints`);
  if (k.length > 20) throw new Error(`${type} supports at most 20 keypoints`);
  if (k[0][0] !== 0 || k[k.length - 1][0] !== 1) throw new Error(`${type} time must start at 0 and end at 1`);
  for (let i = 1; i < k.length; i++) if (!(k[i][0] >= k[i - 1][0])) throw new Error(`${type} keypoints must be in non-descending time order`);
}
export class NumberRange {
  constructor(min = 0, max = min) {
    if (!(+min <= +max)) throw new Error('NumberRange: invalid range (min must be less than or equal to max)');
    this.min = f32(min); this.max = f32(max);
  }
}
// PhysicalProperties (datatypes/PhysicalProperties.yaml; the Luau side is luau/more_types.h): each value clamped to its
// documented range. Material's own: PHYSICAL (runtime/physprops.js; AcousticAbsorption 0, OURS: not documented).
const clampN = (v, lo, hi) => (v = +v, v !== v ? lo : v < lo ? lo : v > hi ? hi : v);
export class PhysicalProperties {
  constructor(density, friction, elasticity, frictionWeight = 1, elasticityWeight = 1, acousticAbsorption = 0) {
    Object.assign(this, { density: clampN(density, 0.0001, 100), friction: clampN(friction, 0, 2), elasticity: clampN(elasticity, 0, 1),
      frictionWeight: clampN(frictionWeight, 0, 100), elasticityWeight: clampN(elasticityWeight, 0, 100), acousticAbsorption: clampN(acousticAbsorption, 0, 1) });
  }
  static of(material) { const m = PHYSICAL[material]; return m ? new PhysicalProperties(m[0], m[3], m[1], m[4], m[2], 0) : null; }
  equals(o) { return o instanceof PhysicalProperties && ['density', 'friction', 'elasticity', 'frictionWeight', 'elasticityWeight', 'acousticAbsorption'].every(k => this[k] === o[k]); }
  toString() { return [this.density, this.friction, this.elasticity, this.frictionWeight, this.elasticityWeight, this.acousticAbsorption].join(', '); }
}
/** A part's physical properties as PHYSICAL lists them ([density, elasticity, elasticityWeight, friction, frictionWeight]):
 *  its CustomPhysicalProperties when set, else its Material's. */
export function physicalOf(p) {
  const c = p.props.CustomPhysicalProperties;
  return c instanceof PhysicalProperties ? [c.density, c.elasticity, c.elasticityWeight, c.friction, c.frictionWeight] : PHYSICAL[p.props.Material] || PHYSICAL.Plastic;
}
// DateTime (datatypes/DateTime.yaml; the Luau side is luau/time_types.h): a moment, as UnixTimestampMillis. It crosses to
// the engine as a property's value (TextChatMessage.Timestamp).
export class DateTimeV {
  constructor(ms = 0) { this.ms = Math.floor(ms); }
  static now() { return new DateTimeV(Date.now()); }
  equals(o) { return o instanceof DateTimeV && o.ms === this.ms; }
  toString() { return String(this.ms); }
}
// Ray (datatypes/Ray.yaml; written in Luau, luau/lib_raycast.h): an Origin and a Direction. It crosses to the engine
// (RayValue.Value, events' rays) and back as Ray.new(Origin, Direction).
export class RayV {
  constructor(origin = new V3(0, 0, 0), direction = new V3(0, 0, 0)) { this.origin = origin; this.direction = direction; }
  equals(o) { return o instanceof RayV && o.origin.x === this.origin.x && o.origin.y === this.origin.y && o.origin.z === this.origin.z && o.direction.x === this.direction.x && o.direction.y === this.direction.y && o.direction.z === this.direction.z; }
  toString() { const f = v => `${v.x}, ${v.y}, ${v.z}`; return `{${f(this.origin)}}, {${f(this.direction)}}`; }
}
// A Luau buffer, copied across the binding both ways (luau/binding.cpp T_BUFFER): its bytes.
export class BufferV { constructor(bytes) { this.bytes = bytes; } }
// Axes and Faces (datatypes/Axes.yaml, Faces.yaml; the Luau side is luau/int16_types.h): which axes or faces, as a bitmask
// (X 1, Y 2, Z 4; Right 1, Top 2, Back 4, Left 8, Bottom 16, Front 32, NormalId's order).
export const FACE_BITS = { Right: 1, Top: 2, Back: 4, Left: 8, Bottom: 16, Front: 32 };
export class AxesV { constructor(mask = 0) { this.mask = mask & 7; } has(a) { return !!(this.mask & { X: 1, Y: 2, Z: 4 }[a]); } equals(o) { return o instanceof AxesV && o.mask === this.mask; } }
export class FacesV { constructor(mask = 0) { this.mask = mask & 63; } has(f) { return !!(this.mask & FACE_BITS[f]); } equals(o) { return o instanceof FacesV && o.mask === this.mask; } }
// Content (datatypes/Content.yaml; written in Luau, luau/lib_raycast.h): a reference to an asset, by URI, or to an object
// (fromObject), or none. The ...Content properties are views of their string properties (CONTENT_VIEWS, below).
export class ContentV {
  constructor(kind = 'None', uri = null, object = null) { this.kind = kind; this.uri = uri; this.object = object; }
  static fromString(s) { return s ? new ContentV('Uri', s) : new ContentV(); }
  equals(o) { return o instanceof ContentV && o.kind === this.kind && o.uri === this.uri && o.object === this.object; }
  toString() { return this.kind === 'Uri' ? this.uri : this.kind; }
}
// InstanceHandle (datatypes/InstanceHandle.yaml; the Luau side is luau/lib_raycast.h): its target, or null for an empty
// one. Equal when they name the same target. An attribute set to an Instance holds one.
export class InstanceHandleV {
  constructor(target = null) { this.target = target; }
  equals(o) { return o instanceof InstanceHandleV && o.target === this.target; }
  toString() { return 'InstanceHandle'; }
}
// Rect (datatypes/Rect.yaml; the Luau side is luau/more_types.h): Min and Max, normalised so Min <= Max.
export class Rect {
  constructor(a = 0, b = 0, c = 0, d = 0) { this.x0 = f32(Math.min(a, c)); this.y0 = f32(Math.min(b, d)); this.x1 = f32(Math.max(a, c)); this.y1 = f32(Math.max(b, d)); }
  equals(o) { return o instanceof Rect && o.x0 === this.x0 && o.y0 === this.y0 && o.x1 === this.x1 && o.y1 === this.y1; }
  toString() { return [this.x0, this.y0, this.x1, this.y1].join(', '); }
}
export class NumberSequence {
  constructor(k = [[0, 0, 0], [1, 0, 0]]) {
    this.k = k.map(([t, v, e = 0]) => [f32(t), f32(v), f32(e)]);
    checkTimes(this.k, 'NumberSequence');
    if (this.k.some(x => !(x[2] >= 0))) throw new Error('NumberSequenceKeypoint envelope must be non-negative');
  }
  static of(a, b = a) { return new NumberSequence([[0, a, 0], [1, b, 0]]); }
  /** Roblox's serialised form: "time value envelope " per keypoint. */
  toString() { return this.k.map(k => k.map(n => +n.toPrecision(9)).join(' ') + ' ').join(''); }
  static parse(s) { const n = String(s).trim().split(/\s+/).map(Number), k = []; for (let i = 0; i + 2 < n.length; i += 3) k.push([n[i], n[i + 1], n[i + 2]]); return new NumberSequence(k); }
}
export class ColorSequence {
  constructor(k = [[0, new C3(1, 1, 1)], [1, new C3(1, 1, 1)]]) { this.k = k.map(([t, c]) => [f32(t), new C3(c.r, c.g, c.b)]); checkTimes(this.k, 'ColorSequence'); }
  static of(a, b = a) { return new ColorSequence([[0, a], [1, b]]); }
  /** Roblox's serialised form: "time r g b 0 " per keypoint. */
  toString() { return this.k.map(([t, c]) => [t, c.r, c.g, c.b, 0].map(n => +f32(n).toPrecision(9)).join(' ') + ' ').join(''); }
  static parse(s) { const n = String(s).trim().split(/\s+/).map(Number), k = []; for (let i = 0; i + 4 < n.length; i += 5) k.push([n[i], new C3(n[i + 1], n[i + 2], n[i + 3])]); return new ColorSequence(k); }
}
// TweenInfo: Roblox's fields; style and direction by EasingStyle/EasingDirection name.
export class TweenInfo { constructor(time = 1, style = 'Quad', dir = 'Out', repeat = 0, reverses = false, delay = 0) { Object.assign(this, { time, style, dir, repeat, reverses, delay }); } }
// A Luau table passed to the engine (keys and values converted).
// Returned by an async method: the calling script yields until `ev` fires on
// `inst`, and resumes with the event's args (Instance:async below makes one).
export class Yield { constructor(inst, ev) { this.inst = inst; this.ev = ev; } }
/** A Luau function as the engine sees one: a marker (functions stay in Luau; a value holding one arrives as nil). */
export class LuauFunction {}
export class LuaTable {
  constructor(entries) { this.entries = entries; }
  // The array part (keys 1..n) in order.
  list() { const m = new Map(this.entries.filter(([k]) => typeof k === 'number').map(([k, v]) => [k, v])), out = []; for (let i = 1; m.has(i); i++) out.push(m.get(i)); return out; }
}
// Vector3 values are tagged so a list of three numbers isn't mistaken for one.
export class V3 { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } }
// Color3: components 0..1 (sRGB, as Roblox stores them).
export class C3 { constructor(r, g, b) { this.r = r; this.g = g; this.b = b; } }

// Enums, with Roblox's documented values. Enum-typed properties store the
// item's name (what the renderer reads); scripts see EnumItems.
export const ENUMS = {
  Material: {
    Plastic: 256, SmoothPlastic: 272, Neon: 288, Wood: 512, WoodPlanks: 528, Marble: 784, Basalt: 788, Slate: 800,
    CrackedLava: 804, Concrete: 816, Limestone: 820, Granite: 832, Pavement: 836, Brick: 848, Pebble: 864, Cobblestone: 880,
    Rock: 896, Sandstone: 912, CorrodedMetal: 1040, DiamondPlate: 1056, Foil: 1072, Metal: 1088, Grass: 1280, LeafyGrass: 1284,
    Sand: 1296, Fabric: 1312, Snow: 1328, Mud: 1344, Ground: 1360, Asphalt: 1376, Salt: 1392, Ice: 1536, Glacier: 1552,
    Glass: 1568, ForceField: 1584, Air: 1792, Water: 2048, Cardboard: 2304, Carpet: 2305, CeramicTiles: 2306,
    ClayRoofTiles: 2307, RoofShingles: 2308, Leather: 2309, Plaster: 2310, Rubber: 2311,
  },
  PartType: { Ball: 0, Block: 1, Cylinder: 2, Wedge: 3, CornerWedge: 4 },
  TextureMode: { Stretch: 0, Wrap: 1, Static: 2 },
  MeshType: { Head: 0, Torso: 1, Wedge: 2, Sphere: 3, Cylinder: 4, FileMesh: 5, Brick: 6, Prism: 7, Pyramid: 8, ParallelRamp: 9, RightAngleRamp: 10, CornerWedge: 11 },
  PlayerActions: { CharacterForward: 0, CharacterBackward: 1, CharacterLeft: 2, CharacterRight: 3, CharacterJump: 4 },
  ResamplerMode: { Default: 0, Pixelated: 1 },
  ImageCombineType: { BlendSourceOver: 1, Overwrite: 2, Add: 3, Multiply: 4, AlphaBlend: 5, NormalMapBlend: 6, Subtract: 7, Darken: 8, Lighten: 9, Screen: 10, Overlay: 11, SoftLight: 12, HardLight: 13, Difference: 14 },
  ImageAlphaType: { Default: 1, LockCanvasAlpha: 2, LockCanvasColor: 3 }, AntiAliasing: { Disabled: 0, Enabled: 1 }, MeshAttribute: { Vertex: 0, Normal: 1, Color: 2, UV: 3, Face: 4 },
  PredictionStatus: { Authoritative: 0, Predicted: 1, None: 2 }, PredictionMode: { Automatic: 0, On: 1, Off: 2 },
  MembershipType: { None: 0, BuildersClub: 1, TurboBuildersClub: 2, OutrageousBuildersClub: 3, Premium: 4 },
  // Platform services (mashup-research/ROBLOX_PLATFORM_SERVICES_2026-12-01.md; values from the API dump).
  ProductPurchaseDecision: { NotProcessedYet: 0, PurchaseGranted: 1 },
  ReceiptDecision: { NotProcessedYet: 0, Processed: 1 },
  ReceiptType: { DeveloperProduct: 0, RobuxTransferSender: 1, RobuxTransferReceiver: 2 },
  CurrencyType: { Default: 0, Robux: 1, Tix: 2 },
  InfoType: { Asset: 0, Product: 1, GamePass: 2, Subscription: 3, Bundle: 4 },
  MarketplaceProductType: { AvatarAsset: 1, AvatarBundle: 2 },
  HandlesStyle: { Resize: 0, Movement: 1 },
  UIDragDetectorBoundingBehavior: { Automatic: 0, EntireObject: 1, HitPoint: 2 }, UIDragDetectorDragRelativity: { Absolute: 0, Relative: 1 }, UIDragDetectorDragSpace: { Parent: 0, LayerCollector: 1, Reference: 2 },
  UIDragDetectorDragStyle: { TranslatePlane: 0, TranslateLine: 1, Rotate: 2, Scriptable: 3 }, UIDragDetectorResponseStyle: { Offset: 0, Scale: 1, CustomOffset: 2, CustomScale: 3 }, UIDragSpeedAxisMapping: { XY: 0, XX: 1, YY: 2 },
  InputActionType: { Bool: 0, Direction1D: 1, Direction2D: 2, Direction3D: 3, ViewportPosition: 4, CFrame: 5 }, InputBindingType: { Automatic: 0, Scriptable: 1 },
  AssetFetchStatus: { Success: 0, Failure: 1, None: 2, Loading: 3, TimedOut: 4 },
  NotificationButtonType: { Primary: 0, Secondary: 1 },
  HashAlgorithm: { Blake2b: 0, Blake3: 1, Md5: 2, Sha1: 3, Sha256: 4 },
  CompressionAlgorithm: { Zstd: 0 },
  WeldConstraintPreserve: { All: 0, None: 1, Touching: 2 },
  ActivePayerStatus: { Unknown: 0, Never: 1, Lapsed: 2, Casual50Percent: 3, Intermediate35Percent: 4, Top15Percent: 5 },
  WhenUserFirstPlayed: { Unknown: 0, Days0To30: 1, Days31To90: 2, Days91To180: 3, Days181To365: 4, Days366Plus: 5 },
  PlayerPlatformSpenderStatus: { Unknown: 0, Active: 1, OtherPayer: 2 },
  ExperienceActivationStatus: { Unknown: 0, New: 1, Active: 2, Lapsed: 3, Reactivated: 4 },
  EngagementLevel: { Unknown: 0, Inactive: 1, Low: 2, Medium: 3, High: 4 },
  PlayerPlatformActivationStatus: { Unknown: 0, New: 1, Active: 2, Lapsed: 3, Reactivated: 4 },
  UserNewReturningStatus: { Unknown: 0, New: 1, Returning: 2 },
  UserAcquisitionSource: { Unknown: 0, PendingAttribution: 1, HomeRecommendation: 2, ContinueToPlay: 3, Curation: 4, Friends: 5, Search: 6, Teleport: 7, Ads: 8, HomeOther: 9, Other: 10 },
  CaptureType: { Screenshot: 1, Video: 2 },
  KeyInterpolationMode: { Constant: 0, Linear: 1, Cubic: 2 },
  HapticEffectType: { Custom: 0, UIHover: 1, UIClick: 2, UINotification: 3, GameplayExplosion: 4, GameplayCollision: 5 },
  AudioChannelLayout: { Mono: 0, Stereo: 1, Quad: 2, Surround_5: 3, Surround_5_1: 4, Surround_7_1: 5, Surround_7_1_4: 6 },
  CompositeValueCurveType: { ColorRGB: 0, ColorHSV: 1, NumberRange: 2, Rect: 3, UDim: 4, UDim2: 5, Vector2: 6, Vector3: 7 },
  ConfigSnapshotErrorState: { None: 0, LoadFailed: 1 },
  ScreenshotCaptureResult: { Success: 0, OtherError: 1, NoDeviceSupport: 2, NoSpaceOnDevice: 3 },
  UICaptureMode: { All: 0, None: 1 },
  VideoCaptureResult: { Success: 0, OtherError: 1, ScreenSizeChanged: 2, TimeLimitReached: 3 },
  VideoCaptureStartedResult: { Success: 0, OtherError: 1, CapturingAlready: 2, NoDeviceSupport: 3, NoSpaceOnDevice: 4 },
  UIInteractionMode: { AllowUserChoice: 0, FocusSelection: 1, VirtualCursor: 2 },
  LightAttenuationMode: { Legacy: 0, Realistic: 1 },
  ReplicationMode: { Automatic: 0, Low: 1, Medium: 2, High: 3 },
  DataStoreRequestType: { GetAsync: 0, SetIncrementAsync: 1, UpdateAsync: 2, GetSortedAsync: 3, SetIncrementSortedAsync: 4, OnUpdate: 5, ListAsync: 6, GetVersionAsync: 7, RemoveVersionAsync: 8, StandardRead: 9, StandardWrite: 10, StandardList: 11, StandardRemove: 12, OrderedRead: 13, OrderedWrite: 14, OrderedList: 15, OrderedRemove: 16 },
  MarketplaceItemPurchaseStatus: { Success: 1, SystemError: 2, AlreadyOwned: 3, InsufficientRobux: 4, QuantityLimitExceeded: 5, QuotaExceeded: 6, NotForSale: 7, NotAvailableForPurchaser: 8, PriceMismatch: 9, SoldOut: 10, PurchaserIsSeller: 11, InsufficientMembership: 12, PlaceInvalid: 13 },
  MarketplaceBulkPurchasePromptStatus: { Completed: 1, Aborted: 2, Error: 3 },
  PurchaseOption: { TimedOption: 1, Permanent: 2 },
  SubscriptionState: { NeverSubscribed: 0, SubscribedWillRenew: 1, SubscribedWillNotRenew: 2, SubscribedRenewalPaymentPending: 3, Expired: 4 },
  SubscriptionPeriod: { Month: 0 },
  SubscriptionPaymentStatus: { Paid: 0, Refunded: 1 },
  SubscriptionExpirationReason: { ProductInactive: 0, ProductDeleted: 1, SubscriberCancelled: 2, SubscriberRefunded: 3, Lapsed: 4 },
  TeleportResult: { Success: 0, Failure: 1, GameNotFound: 2, GameEnded: 3, GameFull: 4, Unauthorized: 5, Flooded: 6, IsTeleporting: 7 },
  TeleportState: { RequestedFromServer: 0, Started: 1, WaitingForServer: 2, Failed: 3, InProgress: 4 },
  GroupMembershipStatus: { None: 0, Joined: 1, JoinRequestPending: 2, AlreadyMember: 3 },
  MessageType: { MessageOutput: 0, MessageInfo: 1, MessageWarning: 2, MessageError: 3 },
  VibrationMotor: { Large: 0, Small: 1, LeftTrigger: 2, RightTrigger: 3, LeftHand: 4, RightHand: 5 },
  UserCFrame: { Head: 0, LeftHand: 1, RightHand: 2, Floor: 3 },
  CreatorType: { User: 0, Group: 1 },
  CloseReason: { Unknown: 0, RobloxMaintenance: 1, DeveloperShutdown: 2, DeveloperUpdate: 3, ServerEmpty: 4, OutOfMemory: 5, Moderation: 6 },
  SortDirection: { Ascending: 0, Descending: 1 }, GradientType: { Linear: 0, Radial: 1, Conical: 2, Elliptical: 3 }, GradientTileMode: { Clamp: 0, Repeat: 1, Mirror: 2 }, InputSink: { None: 0, Activate: 1, All: 100 }, ScreenOrientation: { LandscapeLeft: 0, LandscapeRight: 1, LandscapeSensor: 2, Portrait: 3, Sensor: 4 }, CharacterControlMode: { Default: 0, Legacy: 1, NoCharacterController: 2, LuaCharacterController: 3 }, DialogBehaviorType: { SinglePlayer: 0, MultiplePlayers: 1 }, DialogPurpose: { Quest: 0, Help: 1, Shop: 2 }, DialogTone: { Neutral: 0, Friendly: 1, Enemy: 2 }, AdornShading: { Default: 0, Shaded: 1, XRay: 2, XRayShaded: 3, AlwaysOnTop: 4 }, AdornCullingMode: { Automatic: 0, Never: 1 }, RunContext: { Legacy: 0, Server: 1, Client: 2, Plugin: 3 }, MaterialPattern: { Regular: 0, Organic: 1 }, AlphaMode: { Overlay: 0, Transparency: 1, TintMask: 2, Opaque: 3 }, VoiceChatDistanceAttenuationType: { Inverse: 0, Legacy: 1 }, AudioApiRollout: { Disabled: 0, Automatic: 1, Enabled: 2 },
  ModelLevelOfDetail: { Automatic: 0, StreamingMesh: 1, Disabled: 2, SLIM: 4 }, ModelStreamingMode: { Default: 0, Atomic: 1, Persistent: 2, PersistentPerPlayer: 3, Nonatomic: 4 },
  ChatVersion: { LegacyChatService: 0, TextChatService: 1 }, DisplaySize: { Small: 0, Medium: 1, Large: 2 }, PreferredTextSize: { Medium: 1, Large: 2, Larger: 3, Largest: 4 }, ChatColor: { Blue: 0, Green: 1, Red: 2, White: 3 },
  ChatCallbackType: { OnCreatingChatWindow: 1, OnClientSendingMessage: 2, OnClientFormattingMessage: 3, OnServerReceivingMessage: 17 },
  TextChatMessageStatus: { Unknown: 1, Success: 2, Sending: 3, TextFilterFailed: 4, Floodchecked: 5, InvalidPrivacySettings: 6, InvalidTextChannelPermissions: 7, MessageTooLong: 8, ModerationTimeout: 9 },
  TextChannelDisplayMode: { AllTextChannels: 0, DefaultTextChannels: 1 },
  ThumbnailType: { HeadShot: 0, AvatarBust: 1, AvatarThumbnail: 2 },
  ThumbnailSize: { Size48x48: 0, Size180x180: 1, Size420x420: 2, Size60x60: 3, Size100x100: 4, Size150x150: 5, Size352x352: 6 },
  Limb: { Head: 0, Torso: 1, LeftArm: 2, RightArm: 3, LeftLeg: 4, RightLeg: 5, Unknown: 6 },
  BodyPartR15: { Head: 0, UpperTorso: 1, LowerTorso: 2, LeftFoot: 3, LeftLowerLeg: 4, LeftUpperLeg: 5, RightFoot: 6, RightLowerLeg: 7, RightUpperLeg: 8, LeftHand: 9, LeftLowerArm: 10, LeftUpperArm: 11, RightHand: 12, RightLowerArm: 13, RightUpperArm: 14, RootPart: 15, Unknown: 17 },
  SurfaceType: { Smooth: 0, Glue: 1, Weld: 2, Studs: 3, Inlet: 4, Universal: 5, Hinge: 6, Motor: 7, SteppingMotor: 8, SmoothNoOutlines: 10 },
  CameraMode: { Classic: 0, LockFirstPerson: 1 }, DevCameraOcclusionMode: { Zoom: 0, Invisicam: 1 },
  DevComputerCameraMovementMode: { UserChoice: 0, Classic: 1, Follow: 2, Orbital: 3, CameraToggle: 4 }, DevComputerMovementMode: { UserChoice: 0, KeyboardMouse: 1, ClickToMove: 2, Scriptable: 3 },
  RotationType: { MovementRelative: 0, CameraRelative: 1 }, ComputerMovementMode: { Default: 0, KeyboardMouse: 1, ClickToMove: 2 }, ControlMode: { Classic: 0, MouseLockSwitch: 1 },
  ComputerCameraMovementMode: { Default: 0, Classic: 1, Follow: 2, Orbital: 3, CameraToggle: 4 }, TouchMovementMode: { Default: 0, Thumbstick: 1, DPad: 2, Thumbpad: 3, ClickToMove: 4, DynamicThumbstick: 5 },
  TouchCameraMovementMode: { Default: 0, Classic: 1, Follow: 2, Orbital: 3 },
  DevTouchCameraMovementMode: { UserChoice: 0, Classic: 1, Follow: 2, Orbital: 3 }, DevTouchMovementMode: { UserChoice: 0, Thumbstick: 1, DPad: 2, Thumbpad: 3, ClickToMove: 4, Scriptable: 5, DynamicThumbstick: 6 },
  HumanoidDisplayDistanceType: { Viewer: 0, Subject: 1, None: 2 }, HumanoidHealthDisplayType: { DisplayWhenDamaged: 0, AlwaysOn: 1, AlwaysOff: 2 }, NameOcclusion: { NoOcclusion: 0, EnemyOcclusion: 1, OccludeAll: 2 }, GuiState: { Idle: 0, Hover: 1, Press: 2, NonInteractable: 3 }, SelectionBehavior: { Escape: 0, Stop: 1 }, GuiNavigationDirection: { None: 0, Up: 1, Down: 2, Left: 3, Right: 4, Forward: 5, Backward: 6 },
  BorderMode: { Outline: 0, Middle: 1, Inset: 2 }, ButtonStyle: { Custom: 0, RobloxButtonDefault: 1, RobloxButton: 2, RobloxRoundButton: 3, RobloxRoundDefaultButton: 4, RobloxRoundDropdownButton: 5 },
  FrameStyle: { Custom: 0, ChatBlue: 1, RobloxSquare: 2, RobloxRound: 3, ChatGreen: 4, ChatRed: 5, DropShadow: 6 }, TextDirection: { Auto: 0, LeftToRight: 1, RightToLeft: 2 },
  ScreenInsets: { None: 0, DeviceSafeInsets: 1, CoreUISafeInsets: 2, TopbarSafeInsets: 3 }, SafeAreaCompatibility: { None: 0, FullscreenExtension: 1 },
  NormalId: { Right: 0, Top: 1, Back: 2, Left: 3, Bottom: 4, Front: 5 },
  Axis: { X: 0, Y: 1, Z: 2 }, // Vector3.FromAxis
  RotationOrder: { XYZ: 0, XZY: 1, YZX: 2, YXZ: 3, ZXY: 4, ZYX: 5 }, // CFrame.fromEulerAngles, :ToEulerAngles (values: Roblox's API dump)
  // ParticleEmitter's (API dump, mashup-research/ROBLOX_PARTICLES_2026-11-13.md).
  ParticleOrientation: { FacingCamera: 0, FacingCameraWorldUp: 1, VelocityParallel: 2, VelocityPerpendicular: 3 },
  ParticleEmitterShape: { Box: 0, Sphere: 1, Cylinder: 2, Disc: 3 },
  ParticleEmitterShapeInOut: { Outward: 0, Inward: 1, InAndOut: 2 },
  ParticleEmitterShapeStyle: { Volume: 0, Surface: 1 },
  ParticleFlipbookLayout: { None: 0, Grid2x2: 1, Grid4x4: 2, Grid8x8: 3, Custom: 4 },
  ParticleFlipbookMode: { Loop: 0, OneShot: 1, PingPong: 2, Random: 3 },
  HighlightDepthMode: { AlwaysOnTop: 0, Occluded: 1 },
  HumanoidRigType: { R6: 0, R15: 1 },
  AccessoryType: { Unknown: 0, Hat: 1, Hair: 2, Face: 3, Neck: 4, Shoulder: 5, Front: 6, Back: 7, Waist: 8, TShirt: 9, Shirt: 10, Pants: 11, Jacket: 12, Sweater: 13, Shorts: 14, LeftShoe: 15, RightShoe: 16, DressSkirt: 17, Eyebrow: 18, Eyelash: 19 },
  IKControlType: { Transform: 0, Position: 1, Rotation: 2, LookAt: 3 },
  PathStatus: { Success: 0, ClosestNoPath: 1, ClosestOutOfRange: 2, FailStartNotEmpty: 3, FailFinishNotEmpty: 4, NoPath: 5 },
  PathWaypointAction: { Walk: 0, Jump: 1, Custom: 2 },
  SavedQualitySetting: { Automatic: 0, QualityLevel1: 1, QualityLevel2: 2, QualityLevel3: 3, QualityLevel4: 4, QualityLevel5: 5, QualityLevel6: 6, QualityLevel7: 7, QualityLevel8: 8, QualityLevel9: 9, QualityLevel10: 10 },
  ParticleCollision: { None: 0, Bounce: 1, Stick: 2, Die: 3 }, // Claude Studio's own (STUDIO_OWN)
  RaycastFilterType: { Exclude: 0, Include: 1, Blacklist: 0, Whitelist: 1 }, // the last two: deprecated names
  TonemapperPreset: { Default: 0, Retro: 1 },
  AnimationPriority: { Idle: 0, Movement: 1, Action: 2, Action2: 3, Action3: 4, Action4: 5, Core: 1000 },
  PoseEasingStyle: { Linear: 0, Constant: 1, Elastic: 2, Cubic: 3, Bounce: 4, CubicV2: 5 }, PoseEasingDirection: { In: 0, Out: 1, InOut: 2 },
  CameraType: { Fixed: 0, Attach: 1, Watch: 2, Track: 3, Follow: 4, Custom: 5, Scriptable: 6, Orbital: 7 },
  EasingStyle: { Linear: 0, Sine: 1, Back: 2, Quad: 3, Quart: 4, Quint: 5, Bounce: 6, Elastic: 7, Exponential: 8, Circular: 9, Cubic: 10 },
  TweenStatus: { Canceled: 0, Completed: 1 },
  FontSize: { Size8: 0, Size9: 1, Size10: 2, Size11: 3, Size12: 4, Size14: 5, Size18: 6, Size24: 7, Size36: 8, Size48: 9, Size28: 10, Size32: 11, Size42: 12, Size60: 13, Size96: 14 },
  EasingDirection: { In: 0, Out: 1, InOut: 2 },
  PlaybackState: { Begin: 0, Delayed: 1, Playing: 2, Paused: 3, Completed: 4, Cancelled: 5 },
  // UI (values from the creator docs' enum pages)
  Font: {Legacy:  0,  Arial:  1,  ArialBold:  2,  SourceSans:  3,  SourceSansBold:  4,  SourceSansLight:  5,  SourceSansItalic:  6,  Bodoni:  7,  Garamond:  8,  Cartoon:  9,  Code:  10,  Highway:  11,  SciFi:  12,  Arcade:  13,  Fantasy:  14,  Antique:  15,  SourceSansSemibold:  16,  Gotham:  17,  GothamMedium:  18,  GothamBold:  19,  GothamBlack:  20,  AmaticSC:  21,  Bangers:  22,  Creepster:  23,  DenkOne:  24,  Fondamento:  25,  FredokaOne:  26,  GrenzeGotisch:  27,  IndieFlower:  28,  JosefinSans:  29,  Jura:  30,  Kalam:  31,  LuckiestGuy:  32,  Merriweather:  33,  Michroma:  34,  Nunito:  35,  Oswald:  36,  PatrickHand:  37,  PermanentMarker:  38,  Roboto:  39,  RobotoCondensed:  40,  RobotoMono:  41,  Sarpanch:  42,  SpecialElite:  43,  TitilliumWeb:  44,  Ubuntu:  45,  BuilderSans:  46,  BuilderSansMedium:  47,  BuilderSansBold:  48,  BuilderSansExtraBold:  49,  Arimo:  50,  ArimoBold:  51, Unknown: 100},
  FontWeight: { ...FONT_WEIGHTS }, FontStyle: { ...FONT_STYLES }, RunState: { Stopped: 0, Running: 1, Paused: 2 },
  AuthorityMode: { Server: 0, Automatic: 1 }, ClientAnimatorThrottlingMode: { Default: 0, Disabled: 1, Enabled: 2 }, LuauTypeCheckMode: { Default: 0, NoCheck: 1, Nonstrict: 2, Strict: 3 },
  PredictiveStreamingMode: { Default: 0, Enabled: 1, Disabled: 2 }, AnimatorRetargetingMode: { Default: 0, Disabled: 1, Enabled: 2 },
  StreamOutBehavior: { Default: 0, LowMemory: 1, Opportunistic: 2 }, StreamingIntegrityMode: { Default: 0, Disabled: 1, MinimumRadiusPause: 2, PauseOutsideLoadedArea: 3 }, JointCreationMode: { All: 0, Surface: 1, None: 2 },
  TextXAlignment: { Left: 0, Right: 1, Center: 2 }, TextYAlignment: { Top: 0, Center: 1, Bottom: 2 },
  FillDirection: { Horizontal: 0, Vertical: 1 }, HorizontalAlignment: { Center: 0, Left: 1, Right: 2 }, VerticalAlignment: { Center: 0, Top: 1, Bottom: 2 },
  FieldOfViewMode: { Vertical: 0, Diagonal: 1, MaxAxis: 2 }, ProjectionType: { Perspective: 0, Orthographic: 1 }, ContentSourceType: { None: 0, Uri: 1, Object: 2, Opaque: 3 }, DragDetectorDragStyle: { TranslateLine: 0, TranslatePlane: 1, TranslatePlaneOrLine: 2, TranslateLineOrPlane: 3, TranslateViewPlane: 4, RotateAxis: 5, RotateTrackball: 6, Scriptable: 7, BestForDevice: 8 }, DragDetectorResponseStyle: { Geometric: 0, Physical: 1, Custom: 2 }, DragDetectorPermissionPolicy: { Nobody: 0, Everybody: 1, Scriptable: 2 }, OrthographicMode: { Vertical: 0, Horizontal: 1, Diagonal: 2, MaxAxis: 3 },   BorderStrokePosition: { Outer: 0, Center: 1, Inner: 2 }, LineJoinMode: { Round: 0, Bevel: 1, Miter: 2 }, StrokeSizingMode: { FixedSize: 0, ScaledSize: 1 },
  UIFlexAlignment: { None: 0, Fill: 1, SpaceAround: 2, SpaceBetween: 3, SpaceEvenly: 4 }, ItemLineAlignment: { Automatic: 0, Start: 1, Center: 2, End: 3, Stretch: 4 }, UIFlexMode: { None: 0, Grow: 1, Shrink: 2, Fill: 3, Custom: 4 },
  BodyPart: { Head: 0, Torso: 1, LeftArm: 2, RightArm: 3, LeftLeg: 4, RightLeg: 5 }, // (CharacterMesh.BodyPart)
  FormFactor: { Symmetric: 0, Brick: 1, Plate: 2, Custom: 3 }, // (deprecated: FormFactorPart.FormFactor)
  SortOrder: { Name: 0, Custom: 1, LayoutOrder: 2 }, ZIndexBehavior: { Global: 0, Sibling: 1 }, ApplyStrokeMode: { Contextual: 0, Border: 1 }, ApplyShadowMode: { Shape: 0, Text: 1 },
  ScaleType: { Stretch: 0, Slice: 1, Tile: 2, Fit: 3, Crop: 4 }, AspectType: { FitWithinMaxSize: 0, ScaleWithParentSize: 1 }, DominantAxis: { Width: 0, Height: 1 },
  TextTruncate: { None: 0, AtEnd: 1, SplitWord: 2 },
  Style: { AlternatingSupports: 0, BridgeStyleSupports: 1, NoSupports: 2 },
  SensorUpdateType: { OnRead: 0, Manual: 1 },
  SensorMode: { Floor: 0, Ladder: 1, ClassicFloor: 2, ClassicLadder: 3 }, // (Enum/SensorMode.yaml)
  AccessModifierType: { Allow: 0, Deny: 1 },
  // AvatarRules' enums (the API dump's items).
  AvatarSettingsAccessoryLimitMethod: { Scale: 0, Remove: 1, PreviewScale: 2, PreviewRemove: 3 }, AvatarSettingsAccessoryMode: { PlayerChoice: 0, CustomLimit: 1 },
  AvatarSettingsAnimationPacksMode: { PlayerChoice: 0, StandardR15: 1, StandardR6: 2 }, AvatarSettingsBuildMode: { PlayerChoice: 0, CustomBuild: 1 },
  AvatarSettingsClothingMode: { PlayerChoice: 0, CustomLimit: 1 }, AvatarSettingsCollisionMode: { Default: 0, SingleCollider: 1, Legacy: 2 },
  AvatarSettingsScaleMode: { PlayerChoice: 0, CustomScale: 1 }, AvatarSettingsTouchAndQueryDetectionMode: { UseParts: 0, UseCollider: 1, UseHitbox: 2 }, GameAvatarType: { R6: 0, R15: 1, PlayerChoice: 2 },
  SurfaceGuiSizingMode: { FixedSize: 0, PixelsPerStud: 1 }, // (API dump)
  // Constraints' (API dump).
  ActuatorType: { None: 0, Motor: 1, Servo: 2 }, ActuatorRelativeTo: { Attachment0: 0, Attachment1: 1, World: 2 }, ForceLimitMode: { Magnitude: 0, PerAxis: 1 },
  PositionAlignmentMode: { OneAttachment: 0, TwoAttachment: 1 }, OrientationAlignmentMode: { OneAttachment: 0, TwoAttachment: 1 },
  AlignType: { Parallel: 0, Perpendicular: 1, PrimaryAxisParallel: 2, PrimaryAxisPerpendicular: 3, PrimaryAxisLookAt: 4, AllAxes: 5 },
  VelocityConstraintMode: { Line: 0, Plane: 1, Vector: 2 },
  // ScrollingFrame's (API dump).
  ProximityPromptExclusivity: { OnePerButton: 0, OneGlobally: 1, AlwaysShow: 2 }, ProximityPromptInputType: { Keyboard: 0, Gamepad: 1, Touch: 2 }, ProximityPromptStyle: { Default: 0, Custom: 1 },
  AutomaticSize: { None: 0, X: 1, Y: 2, XY: 3 }, SizeConstraint: { RelativeXY: 0, RelativeXX: 1, RelativeYY: 2 }, ScrollingDirection: { X: 1, Y: 2, XY: 4 }, ElasticBehavior: { WhenScrollable: 0, Always: 1, Never: 2 },
  ScrollBarInset: { None: 0, ScrollBar: 1, Always: 2 }, VerticalScrollBarPosition: { Right: 0, Left: 1 },
  StartCorner: { TopLeft: 0, TopRight: 1, BottomLeft: 2, BottomRight: 3 },
  LightingStyle: { Realistic: 0, Soft: 1 },
  CollisionFidelity: { Default: 0, Hull: 1, Box: 2, PreciseConvexDecomposition: 3, Tunable: 4 }, FluidFidelity: { Automatic: 0, UseCollisionGeometry: 1, UsePreciseGeometry: 2 }, RenderFidelity: { Automatic: 0, Precise: 1, Performance: 2 },
  // From Roblox's API dump (Roblox-Client-Tracker, v0.719).
  CoreGuiType: { PlayerList: 0, Health: 1, Backpack: 2, Chat: 3, All: 4, EmotesMenu: 5, SelfView: 6, Captures: 7, AvatarSwitcher: 8 },
  // Input (API dump v0.719; KeyCode without its deprecated items, Unknown its legacy name for None).
  KeyCode: {None: 0, Unknown: 0, Backspace: 8, Tab: 9, Clear: 12, Return: 13, Pause: 19, Escape: 27, Space: 32, QuotedDouble: 34, 
    Hash: 35, Dollar: 36, Percent: 37, Ampersand: 38, Quote: 39, LeftParenthesis: 40, RightParenthesis: 41, 
    Asterisk: 42, Plus: 43, Comma: 44, Minus: 45, Period: 46, Slash: 47, Zero: 48, One: 49, Two: 50, Three: 51, 
    Four: 52, Five: 53, Six: 54, Seven: 55, Eight: 56, Nine: 57, Colon: 58, Semicolon: 59, LessThan: 60, Equals: 61, 
    GreaterThan: 62, Question: 63, At: 64, LeftBracket: 91, BackSlash: 92, RightBracket: 93, Caret: 94, 
    Underscore: 95, Backquote: 96, A: 97, B: 98, C: 99, D: 100, E: 101, F: 102, G: 103, H: 104, I: 105, J: 106, 
    K: 107, L: 108, M: 109, N: 110, O: 111, P: 112, Q: 113, R: 114, S: 115, T: 116, U: 117, V: 118, W: 119, X: 120, 
    Y: 121, Z: 122, LeftCurly: 123, Pipe: 124, RightCurly: 125, Tilde: 126, Delete: 127, KeypadZero: 256, 
    KeypadOne: 257, KeypadTwo: 258, KeypadThree: 259, KeypadFour: 260, KeypadFive: 261, KeypadSix: 262, 
    KeypadSeven: 263, KeypadEight: 264, KeypadNine: 265, KeypadPeriod: 266, KeypadDivide: 267, KeypadMultiply: 268, 
    KeypadMinus: 269, KeypadPlus: 270, KeypadEnter: 271, KeypadEquals: 272, Up: 273, Down: 274, Right: 275, 
    Left: 276, Insert: 277, Home: 278, End: 279, PageUp: 280, PageDown: 281, F1: 282, F2: 283, F3: 284, F4: 285, 
    F5: 286, F6: 287, F7: 288, F8: 289, F9: 290, F10: 291, F11: 292, F12: 293, F13: 294, F14: 295, F15: 296, 
    NumLock: 300, CapsLock: 301, ScrollLock: 302, RightShift: 303, LeftShift: 304, RightControl: 305, 
    LeftControl: 306, RightAlt: 307, LeftAlt: 308, RightMeta: 309, LeftMeta: 310, LeftSuper: 311, RightSuper: 312, 
    Mode: 313, Compose: 314, Help: 315, Print: 316, SysReq: 317, Break: 318, Menu: 319, Power: 320, Euro: 321, 
    Undo: 322, ButtonX: 1000, ButtonY: 1001, ButtonA: 1002, ButtonB: 1003, ButtonR1: 1004, ButtonL1: 1005, 
    ButtonR2: 1006, ButtonL2: 1007, ButtonR3: 1008, ButtonL3: 1009, ButtonStart: 1010, ButtonSelect: 1011, 
    DPadLeft: 1012, DPadRight: 1013, DPadUp: 1014, DPadDown: 1015, Thumbstick1: 1016, Thumbstick2: 1017, 
    Thumbstick1Up: 1018, Thumbstick1Down: 1019, Thumbstick1Left: 1020, Thumbstick1Right: 1021, Thumbstick2Up: 1022, 
    Thumbstick2Down: 1023, Thumbstick2Left: 1024, Thumbstick2Right: 1025, MouseLeftButton: 1026, 
    MouseRightButton: 1027, MouseMiddleButton: 1028, MousePosition: 1033, TouchPosition: 1034, MouseWheel: 1035, 
    TrackpadPan: 1040, TrackpadPinch: 1045, MouseDelta: 1048, TouchDelta: 1049, TouchPinch: 1050, ButtonCenter: 1051, 
    ButtonBack: 1052, ButtonUp: 1053, ButtonDown: 1054, ButtonLeft: 1055, ButtonRight: 1056 },
  UserInputType: { MouseButton1: 0, MouseButton2: 1, MouseButton3: 2, MouseWheel: 3, MouseMovement: 4, Touch: 7, Keyboard: 8, Focus: 9, Accelerometer: 10, Gyro: 11,
    Gamepad1: 12, Gamepad2: 13, Gamepad3: 14, Gamepad4: 15, Gamepad5: 16, Gamepad6: 17, Gamepad7: 18, Gamepad8: 19, TextInput: 20, InputMethod: 21, None: 22 },
  UserInputState: { Begin: 0, Change: 1, End: 2, Cancel: 3, None: 4 },
  MouseBehavior: { Default: 0, LockCenter: 1, LockCurrentPosition: 2 },
  ModifierKey: { Shift: 0, Ctrl: 1, Alt: 2, Meta: 3 },
  PreferredInput: { KeyboardAndMouse: 0, Gamepad: 1, Touch: 2, MicroGamepad: 3 },
  KeyCodeStringFormat: { Default: 0, Abbreviated: 1 },
  SwipeDirection: { Right: 0, Left: 1, Up: 2, Down: 3, None: 4 },
  ContextActionPriority: { Low: 1000, Medium: 2000, Default: 2000, High: 3000 },
  ContextActionResult: { Sink: 0, Pass: 1 },
  RenderPriority: { First: 0, Input: 100, Camera: 200, Character: 300, Last: 2000 },
  ExplosionType: { NoCraters: 0, Craters: 1, CratersAndDebris: 1 },
  HumanoidStateType: { FallingDown: 0, Ragdoll: 1, GettingUp: 2, Jumping: 3, Swimming: 4, Freefall: 5, Flying: 6, Landed: 7, Running: 8, RunningNoPhysics: 10, StrafingNoPhysics: 11, Climbing: 12, Seated: 13, PlatformStanding: 14, Dead: 15, Physics: 16, None: 18 },
  RollOffMode: { Inverse: 0, Linear: 1, LinearSquare: 2, InverseTapered: 3 }, ListenerType: { Camera: 0, CFrame: 1, ObjectPosition: 2, ObjectCFrame: 3 },
  DistanceAttenuationMode: { Custom: 0, InverseTapered: 1, Linear: 2, LinearSquared: 3, Inverse: 4 }, EmitterPositionType: { Parent: 0, Instance: 1 }, ListenerPositionType: { Parent: 0, Instance: 1 },
  ListenerLocation: { Default: 0, None: 1, Character: 2, Camera: 3 }, AudioWindowSize: { Small: 0, Medium: 1, Large: 2 }, RolloutState: { Default: 0, Disabled: 1, Enabled: 2 }, StepFrequency: { Hz60: 0, Hz30: 1, Hz15: 2, Hz10: 3, Hz5: 4, Hz1: 5 }, TextChatCommandMatchMode: { StartsWith: 0, Exact: 1, WholeWord: 2 },
  AudioFilterType: { Peak: 0, LowShelf: 1, HighShelf: 2, Lowpass12dB: 3, Lowpass24dB: 4, Lowpass48dB: 5, Highpass12dB: 6, Highpass24dB: 7, Highpass48dB: 8, Bandpass: 9, Notch: 10, Lowpass6dB: 11 },
  ReverbType: { NoReverb: 0, GenericReverb: 1, PaddedCell: 2, Room: 3, Bathroom: 4, LivingRoom: 5, StoneRoom: 6, Auditorium: 7, ConcertHall: 8, Cave: 9, Arena: 10, Hangar: 11, CarpettedHallway: 12, Hallway: 13, StoneCorridor: 14, Alley: 15, Forest: 16, City: 17, Mountains: 18, Quarry: 19, Plain: 20, ParkingLot: 21, SewerPipe: 22, UnderWater: 23 },
};
// The rest of Roblox's enums, as data (web/enumsdump.js, generated from the API dump): a script can name their items,
// though the engine does nothing with most of them. The ones above are the engine's own and stay as they are.
export const OWN_ENUM_NAMES = new Set(Object.keys(ENUMS));
for (const t of DUMP_ENUMS.split(';')) {
  const [name, items] = t.split(':');
  if (!name || ENUMS[name]) continue;
  const E = ENUMS[name] = {};
  items.split(',').forEach((it, k) => { const [n, v] = it.split('='); if (n) E[n] = v === undefined ? k : +v; });
}
export class EnumItem { constructor(type, name, value) { this.type = type; this.name = name; this.value = value; } }
function enumItem(type, nameOrValue) {
  const E = ENUMS[type];
  if (!E) return null;
  if (typeof nameOrValue === 'string') return nameOrValue in E ? new EnumItem(type, nameOrValue, E[nameOrValue]) : null;
  const name = Object.keys(E).find(k => E[k] === nameOrValue);
  return name ? new EnumItem(type, name, E[name]) : null;
}

// ------------------------------------------------------------------ classes
// Each class: parent class, properties {name: [type, default]}, methods, events.
const CLASSES = {};
/** A signal a method returns (GetPropertyChangedSignal): its instance and event name. */
export class SignalRef { constructor(inst, ev) { this.inst = inst; this.ev = ev; } }
// defaults: a class's own default for a property an ancestor defines (a ScrollingFrame clips), so the
// property is listed once, under the class that has it.
function defineClass(name, base, { props = {}, methods = {}, events = [], callbacks = [], creatable = true, service = false, defaults = {}, aliases = {} } = {}) {
  CLASSES[name] = { name, base, props, methods, events, callbacks, creatable, service, defaults, aliases };
}
function hasCallback(cls, key) { for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) if (c.callbacks.includes(key)) return true; return false; }
function lookup(cls, field, key) {
  for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) if (key in c[field]) return c[field][key];
  return undefined;
}
function hasEvent(cls, ev) {
  for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) if (c.events.includes(ev)) return true;
  return false;
}
export function isA(cls, other) {
  for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) if (c.name === other) return true;
  return false;
}

defineClass('Instance', null, {
  creatable: false,
  props: { Name: ['string', ''], Archivable: ['bool', true] },
  methods: {
    GetChildren(self) { return [self.children.slice()]; },
    GetDescendants(self) { const out = []; const walk = i => i.children.forEach(c => { out.push(c); walk(c); }); walk(self); return [out]; },
    FindFirstChild(self, name, recursive) {
      const walk = i => { for (const c of i.children) { if (c.Name === name) return c; if (recursive) { const r = walk(c); if (r) return r; } } return null; };
      return [walk(self)];
    },
    FindFirstChildOfClass(self, cls) { return [self.children.find(c => c.ClassName === cls) || null]; },
    FindFirstChildWhichIsA(self, cls) { return [self.children.find(c => isA(c.ClassName, cls)) || null]; },
    FindFirstAncestor(self, name) { for (let p = self.parent; p; p = p.parent) if (p.Name === name) return [p]; return [null]; },
    FindFirstAncestorOfClass(self, cls) { for (let p = self.parent; p; p = p.parent) if (p.ClassName === cls) return [p]; return [null]; },
    FindFirstAncestorWhichIsA(self, cls) { for (let p = self.parent; p; p = p.parent) if (isA(p.ClassName, cls)) return [p]; return [null]; },
    // GetActor: the instance itself if it's an Actor, else its nearest Actor ancestor.
    GetActor(self) { for (let p = self; p; p = p.parent) if (isA(p.ClassName, 'Actor')) return [p]; return [null]; },
    // IsPropertyModified / ResetPropertyToDefault: against what Instance.new gives the property (defaultOf). OURS: an
    // instance the editor inserted has the same defaults as one made by code.
    IsPropertyModified(self, prop) { const k = propertyName(self, prop, 'IsPropertyModified'); return [!sameValue(scriptValue(self, k), defaultOf(self.ClassName, k))]; },
    ResetPropertyToDefault(self, prop) {
      const k = propertyName(self, prop, 'ResetPropertyToDefault');
      if (readOnly(self.ClassName, k)) throw new Error(`Unable to assign property ${k}. Property is read only`);
      self.dm.set(self, k, defaultOf(self.ClassName, k));
      return [];
    },
    // QueryDescendants(selector): the descendants a selector matches, in tree order (web/selector.js).
    QueryDescendants(self, selector) { return [queryDescendants(self, compileSelector(selector), self.dm.selectorEnv())]; },
    // GetStyled(prop, selector?): what's shown, a style's value or else the value set or the default (web/uistyles.js);
    // with a phantom selector ("::UICorner", "::UIStroke #Outer"), that phantom's (OURS: its class's default when the
    // styles make none).
    GetStyled(self, prop, selector) {
      self.dm.styles.restyle();
      let inst = self;
      if (selector !== null && selector !== undefined) {
        const cx = compileSelector(String(selector), { style: true }).list;
        if (cx.length !== 1 || cx[0].length || !cx[0].phantom) throw new Error('GetStyled: the selector must name a phantom, as "::UICorner"');
        for (const { cls, name } of cx[0].phantom) inst = inst && (inst.phantoms || []).find(p => p.phantomId === cls + '#' + (name || ''));
        if (!inst) {
          const cls = cx[0].phantom[cx[0].phantom.length - 1].cls;
          if (!CLASSES[cls] || !typeOf(cls, prop)) throw new Error(`GetStyled: ${prop} is not a valid property name.`);
          const d = defaultOf(cls, prop), ty = typeOf(cls, prop);
          return [ty.startsWith('Enum.') && typeof d === 'string' ? enumItem(ty.slice(5), d) : d];
        }
      }
      const k = propertyName(inst, prop, 'GetStyled'), ty = typeOf(inst.ClassName, k), v = inst.props[k];
      return [ty && ty.startsWith('Enum.') && typeof v === 'string' ? enumItem(ty.slice(5), v) : v];
    },
    GetStyledPropertyChangedSignal(self, prop) { return [new SignalRef(self, 'StyledChanged:' + propertyName(self, prop, 'GetStyledPropertyChangedSignal'))]; },
    IsA(self, cls) { return [isA(self.ClassName, cls)]; },
    IsDescendantOf(self, other) { for (let p = self.parent; p; p = p.parent) if (p === other) return [true]; return [false]; },
    IsAncestorOf(self, other) { for (let p = other && other.parent; p; p = p.parent) if (p === self) return [true]; return [false]; },
    // FindFirstDescendant(name): the first descendant with that Name, breadth first (OURS: Roblox doesn't say the order).
    FindFirstDescendant(self, name) { const q = [...self.children]; while (q.length) { const c = q.shift(); if (c.Name === name) return [c]; q.push(...c.children); } return [null]; },
    // A signal fired (with no arguments) when that one property changes, as Changed fires with its name.
    GetPropertyChangedSignal(self, prop) {
      const name = realKey(self, prop);
      if (typeof prop !== 'string' || !(name in self.props) && prop !== 'Parent' && prop !== 'Name') throw new Error(`${prop} is not a valid property name.`);
      return [new SignalRef(self, 'Changed:' + name)];
    },
    Destroy(self) { self.dm.destroy(self); return []; },
    __studioDestroyed(self) { return [!!self.destroyed]; }, // (luau/lib_raycast.h InstanceHandle:Get)
    Clone(self) { return [self.dm.clone(self)]; },
    __studioFromExisting(self) { return [self.dm.fromExisting(self)]; }, // (Instance.fromExisting: luau/binding.cpp)
    ClearAllChildren(self) { for (const c of self.children.slice()) self.dm.destroy(c); return []; },
    // GetFullName: the names up to, not including, the DataModel; outside it, "up to and including the topmost one without a
    // Parent" (before, that topmost one was left out: an unparented Part read "").
    GetFullName(self) { const n = []; for (let i = self; i && i !== self.dm.game; i = i.parent) n.unshift(i.Name); return [n.join('.')]; },
    WaitForChild(self, name) { return [self.children.find(c => c.Name === name) || null]; },
    // Attributes and tags (below): any instance's own named values, and its set of tags.
    SetAttribute(self, name, value) { checkAttributeName(name); if (value instanceof Instance) value = new InstanceHandleV(value); if (value !== null && value !== undefined && !attributeType(value)) throw new Error(`${attrTypeName(value)} is not a supported attribute type`); self.dm.setAttribute(self, name, value ?? null); return []; },
    GetAttribute(self, name) { const A = self.attributes; return [A && A.has(name) ? A.get(name) : null]; },
    GetAttributes(self) { return [new LuaTable([...(self.attributes || new Map())])]; },
    GetAttributeChangedSignal(self, name) { return [new SignalRef(self, 'AttributeChanged:' + name)]; },
    AddTag(self, tag) { self.dm.addTag(self, String(tag)); return []; },
    RemoveTag(self, tag) { self.dm.removeTag(self, String(tag)); return []; },
    HasTag(self, tag) { return [!!(self.tags && self.tags.has(String(tag)))]; },
    GetTags(self) { return [[...(self.tags || [])]]; },
  },
  events: ['ChildAdded', 'ChildRemoved', 'Changed', 'Destroying', 'AttributeChanged', 'AncestryChanged', 'DescendantAdded', 'DescendantRemoving', 'StyledPropertiesChanged'],
});
// Attributes (classes/Instance.yaml SetAttribute): names "must only use alphanumeric characters" (and periods, hyphens,
// slashes, underscores), 100 characters at most, not starting with RBX; values of the attribute types (string, boolean,
// number, UDim, UDim2, BrickColor, Color3, Vector2, Vector3, CFrame, NumberSequence, ColorSequence, NumberRange, Font,
// EnumItem, Rect, and an Instance (held as an InstanceHandle: datatypes/InstanceHandle.yaml)); nil removes one. AttributeChanged(name) and GetAttributeChangedSignal(name) fire
// when one changes. OURS: the error messages' wording.
export function attributeType(v) {
  if (typeof v === 'string') return 'string';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return 'number';
  for (const [C, t] of [[V3, 'Vector3'], [V2, 'Vector2'], [C3, 'Color3'], [CF, 'CFrame'], [UDim2, 'UDim2'], [UDim, 'UDim'], [BrickColor, 'BrickColor'], [NumberSequence, 'NumberSequence'], [ColorSequence, 'ColorSequence'], [NumberRange, 'NumberRange'], [Font, 'Font'], [Rect, 'Rect'], [DateTimeV, 'DateTime']]) if (v instanceof C) return t;
  if (v instanceof EnumItem) return 'Enum.' + v.type;
  if (v instanceof InstanceHandleV) return 'InstanceHandle';
  return null;
}
const attrTypeName = v => v instanceof Instance ? 'Instance' : v instanceof LuaTable ? 'table' : v instanceof LuauFunction ? 'function' : typeof v;
function checkAttributeName(name) {
  if (typeof name !== 'string') throw new Error('Argument 1 missing or nil');
  if (!/^[A-Za-z0-9._\-/]+$/.test(name) || name.length > 100) throw new Error(`Attribute name "${name}" isn't valid: letters, digits, '.', '-', '/' and '_' only, 100 at most`);
  if (/^RBX/.test(name)) throw new Error(`Attribute names starting with RBX are reserved: "${name}"`);
}
// CollectionService (classes/CollectionService.yaml): tags are sets of strings on instances ("serialized when places
// are saved"). GetTagged(tag): the tagged descendants of the DataModel. GetInstanceAddedSignal(tag) fires when the tag
// is added to an instance in the DataModel or a tagged instance enters it; GetInstanceRemovedSignal(tag) the reverse.
// TagAdded(tag) when the first instance in the DataModel takes the tag, TagRemoved(tag) when the last one leaves it or
// loses it. The deprecated-style AddTag/RemoveTag/HasTag/GetTags(instance, tag) are Instance's own.
defineClass('CollectionService', 'Instance', {
  creatable: false, service: true,
  methods: {
    AddTag(self, inst, tag) { self.dm.addTag(inst, String(tag)); return []; },
    RemoveTag(self, inst, tag) { self.dm.removeTag(inst, String(tag)); return []; },
    HasTag(self, inst, tag) { return [!!(inst && inst.tags && inst.tags.has(String(tag)))]; },
    GetTags(self, inst) { return [[...(inst && inst.tags || [])]]; },
    GetTagged(self, tag) { return [[...(self.dm.tagged.get(String(tag)) || [])].filter(i => self.dm.inGame(i))]; },
    GetAllTags(self) { return [[...self.dm.tagged.keys()].filter(t => self.dm.tagCount(t) > 0)]; },
    GetInstanceAddedSignal(self, tag) { return [new SignalRef(self, 'InstanceAdded:' + tag)]; },
    GetInstanceRemovedSignal(self, tag) { return [new SignalRef(self, 'InstanceRemoved:' + tag)]; },
    // CreateCollection / GetCollections (datatypes/Collection.yaml): written in Luau (luau/lib_callbacks.h), which keeps
    // each collection's members and callbacks; the engine finds what its query matches (web/selector.js).
    CreateCollection() { return []; }, GetCollections() { return [[]]; },
    __studioCollectionNew(self, query, root) { return [self.dm.collectionNew(query, root || self.dm.workspace)]; },
    __studioCollectionScan(self, id, force) { return [self.dm.collectionScan(id, !!force)]; },
    __studioCollectionMatches(self, id, inst) { return [self.dm.collectionMatches(id, inst)]; },
    __studioCollectionFree(self, id) { self.dm.collections.delete(id); return []; },
    // Whether any class has an event (kind 'event') or a property ('prop') of that name (a collection's callbacks).
    __studioMemberName(self, name, kind) { return [Object.values(CLASSES).some(c => kind === 'event' ? c.events.includes(name) : name in c.props)]; },
  },
  events: ['TagAdded', 'TagRemoved'],
});
// Debris (classes/Debris.yaml): AddItem(item, lifetime = 10) destroys it after `lifetime` seconds of game time,
// "outside the context of the script"; at most 1,000 waiting: past that "the oldest debris will be destroyed instantly".
defineClass('Debris', 'Instance', {
  creatable: false, service: true,
  methods: {
    AddItem(self, item, lifetime) {
      if (!(item instanceof Instance)) throw new Error('AddItem: an Instance expected');
      const dm = self.dm, list = dm.debris || (dm.debris = []);
      list.push({ inst: item, at: (dm.clock || 0) + (typeof lifetime === 'number' ? lifetime : 10) });
      while (list.length > 1000) { const o = list.shift(); if (!o.inst.destroyed) dm.destroy(o.inst); }
      return [];
    },
  },
});
// The place's ids (classes/DataModel.yaml), as for a place never published (OURS: Roblox gives an unpublished place its
// template's PlaceId): JobId "Defaults to an empty string in Studio"; PlaceVersion "is 0 for all unpublished experiences".
// IsLoaded: true (OURS: scripts start once the place has loaded; the Loaded event has fired by then, so it doesn't fire
// again). FindService "does not create the service ... it returns nil instead. If className is not a valid service
// name, the method throws". ServiceAdded fires as a service is made (dm.service). BindToClose (luau/lib_callbacks.h):
// the bound functions run, "in parallel", with an Enum.CloseReason when the session ends (dm.close: the page going away);
// Close fires then too. OURS: a closing page can't wait 30 seconds, so a bound function gets until its first yield.
const serviceName = (method, name) => {
  if (typeof name === 'string' && !CLASSES[name] && ROBLOX_SERVICES.has(name)) defineClass(name, 'Instance', { creatable: false, service: true }); // (a real service we have nothing for: bare)
  if (!CLASSES[name] || !CLASSES[name].service) throw new Error(`'${name}' is not a valid Service name`); // (Roblox's message names no method)
  return name;
};
// Roblox's abstract classes between Instance and the ones scripts meet (the API dump's class tree), so IsA answers as
// Roblox's: ServiceProvider, WorldRoot (a Model: after Model, below), PVInstance (Model, BasePart, Camera), BasePlayerGui,
// GuiBase, GuiLabel, SurfaceGuiBase, UIBase, UIConstraint, FormFactorPart, FaceInstance, CharacterAppearance,
// GenericSettings. Nothing is made of them.
defineClass('ServiceProvider', 'Instance', { creatable: false });
defineClass('PVInstance', 'Instance', { creatable: false });
defineClass('BasePlayerGui', 'Instance', { creatable: false });
defineClass('GuiBase', 'Instance', { creatable: false });
defineClass('UIBase', 'Instance', { creatable: false });
defineClass('FaceInstance', 'Instance', { creatable: false });
defineClass('CharacterAppearance', 'Instance', { creatable: false });
defineClass('GenericSettings', 'ServiceProvider', { creatable: false });
defineClass('DataModel', 'ServiceProvider', {
  creatable: false,
  props: { PlaceId: ['number', 0], GameId: ['number', 0], JobId: ['string', ''], PlaceVersion: ['number', 0], CreatorId: ['number', 0], CreatorType: ['Enum.CreatorType', 'User'], PrivateServerId: ['string', ''], PrivateServerOwnerId: ['number', 0] },
  methods: {
    GetService(self, name) { return [self.dm.service(serviceName('GetService', name))]; },
    FindService(self, name) { return [self.dm.services[serviceName('FindService', name)] || null]; },
    IsLoaded() { return [true]; },
    BindToClose() { return []; }, // (luau/lib_callbacks.h)
  },
  events: ['Loaded', 'Close', 'ServiceAdded', 'ServiceRemoving', '__Close'],
  aliases: { getService: 'GetService', service: 'GetService' }, // (deprecated names)
});
// Collision groups (classes/PhysicsService.yaml, WorldRoot's newer copies of the same calls; docs workspace/collisions):
// "Default" and up to 32 groups in all, each colliding with every group until CollisionGroupSetCollidable says not. A
// part's CollisionGroup names its group (one not registered acts as Default: OURS). runtime/world.js gives each part's
// Havok shape its group's membership and collide masks. Unregistering a group moves its parts to Default (Roblox).
// A query's collision group (RaycastParams / OverlapParams.CollisionGroup), "Default" when unset (one not registered acts
// as Default, as for parts: OURS).
const queryGroup = (self, g) => typeof g === 'string' && g ? g : 'Default';
class CollisionGroups {
  constructor(dm) { this.dm = dm; this.names = ['Default']; this.off = new Set(); this.version = 0; }
  id(name) { const i = this.names.indexOf(String(name)); return i < 0 ? 0 : i; }
  has(name) { return this.names.includes(String(name)); }
  key(a, b) { const [x, y] = [this.id(a), this.id(b)].sort((p, q) => p - q); return x + ':' + y; }
  collides(a, b) { return !this.off.has(this.key(a, b)); }
  // A group's Havok masks: its bit, and the bits of the groups it collides with.
  masks(name) { const i = this.id(name); let c = 0; for (let j = 0; j < this.names.length; j++) if (!this.off.has(this.key(this.names[i], this.names[j]))) c |= 1 << j; return [1 << i, c | (~0 << this.names.length)]; }
  changed() { this.version++; this.dm.notify(this.dm.service('PhysicsService'), 'CollisionGroups'); }
  register(name) {
    name = String(name);
    if (!name || name.length > 100) throw new Error('Collision group name must be 1 to 100 characters');
    if (this.has(name)) return;
    if (this.names.length >= 32) throw new Error('Could not create collision group, the limit is 32');
    this.names.push(name); this.changed();
  }
  unregister(name) {
    const i = this.names.indexOf(String(name));
    if (i <= 0) { if (i === 0) throw new Error('Cannot remove the Default collision group'); return; }
    // Its parts go to Default; the pair settings of the groups after it shift down with their ids.
    const old = this.names.slice(), off = [...this.off].map(k => k.split(':').map(n => old[+n]));
    this.names.splice(i, 1);
    this.off = new Set(off.filter(([a, b]) => a !== old[i] && b !== old[i]).map(([a, b]) => this.key(a, b)));
    const walk = inst => { for (const c of inst.children) { if (c.props.CollisionGroup === old[i]) this.dm.set(c, 'CollisionGroup', 'Default'); walk(c); } };
    walk(this.dm.workspace);
    this.changed();
  }
  rename(from, to) {
    const i = this.names.indexOf(String(from));
    if (i < 0) throw new Error(`Collision group "${from}" is not registered`);
    if (i === 0) throw new Error('Cannot rename the Default collision group');
    if (this.has(to)) throw new Error(`Collision group "${to}" is already registered`);
    this.names[i] = String(to);
    const walk = inst => { for (const c of inst.children) { if (c.props.CollisionGroup === from) this.dm.set(c, 'CollisionGroup', String(to)); walk(c); } };
    walk(this.dm.workspace);
    this.changed();
  }
  setCollidable(a, b, on) {
    for (const n of [a, b]) if (!this.has(n)) throw new Error(`Collision group "${n}" is not registered`);
    const k = this.key(a, b);
    if (on) this.off.delete(k); else this.off.add(k);
    this.changed();
  }
  list() { return this.names.map((name, id) => { const [, mask] = this.masks(name); return new LuaTable([['id', id], ['mask', mask & (2 ** this.names.length - 1)], ['name', name]]); }); }
}
const GROUP_METHODS = {
  RegisterCollisionGroup(self, n) { self.dm.groups.register(n); return []; },
  UnregisterCollisionGroup(self, n) { self.dm.groups.unregister(n); return []; },
  RenameCollisionGroup(self, a, b) { self.dm.groups.rename(a, b); return []; },
  IsCollisionGroupRegistered(self, n) { return [self.dm.groups.has(n)]; },
  GetRegisteredCollisionGroups(self) { return [self.dm.groups.list()]; },
  CollisionGroupSetCollidable(self, a, b, on) { self.dm.groups.setCollidable(a, b, !!on); return []; },
  CollisionGroupsAreCollidable(self, a, b) { for (const n of [a, b]) if (!self.dm.groups.has(n)) throw new Error(`Collision group "${n}" is not registered`); return [self.dm.groups.collides(a, b)]; },
  GetMaxCollisionGroups() { return [32]; },
};
defineClass('PhysicsService', 'Instance', { creatable: false, service: true, methods: { ...GROUP_METHODS } });
// Folder.IconTint and ExplorerIconContent (in the API dump; the docs read here don't describe them): the folder's icon in
// Studio's Explorer. OURS: kept as values; the editor's Explorer doesn't draw them.
defineClass('Folder', 'Instance', { props: { IconTint: ['Color3', [0, 0, 0]], ExplorerIconContent: ['Content', null] } });
// The frame's events, fired by play.js in Roblox's documented order:
// PreAnimation, PreSimulation (Stepped), physics, PostSimulation (Heartbeat),
// then waiting threads resume, then PreRender (RenderStepped) and the frame is drawn.
// One local session plays both sides, so it reports client and server.
defineClass('RunService', 'Instance', {
  creatable: false, service: true,
  // BindToRenderStep / UnbindFromRenderStep: written in Luau (luau/lib_callbacks.h), run on __RenderStep (play.js, during PreRender).
  // FrameNumber (read-only): frames stepped so far. RunState (classes/RunService.yaml): Running while the game runs, as
  // IsRunning; written only by Studio. OURS: its default is Running (scripts run only in a running game here; Roblox's
  // Stopped is the editor's).
  props: { FrameNumber: ['number', 0], RunState: ['Enum.RunState', 'Running'] },
  methods: {
    // The server authority model's prediction (classes/RunService.yaml): one machine is the server and its own client, so
    // nothing is predicted and nothing mispredicts. GetPredictionStatus: Authoritative, or None for an instance set to
    // PredictionMode Off ("classic simulation rules"); IsResimulating false; Misprediction and Rollback never fire.
    // SetPredictionMode keeps each instance's mode. OURS: all of it, from there being no network.
    GetPredictionStatus(self, inst) { if (!(inst instanceof Instance)) throw new Error('GetPredictionStatus: an Instance was expected'); return [enumItem('PredictionStatus', inst.predictionMode === 'Off' ? 'None' : 'Authoritative')]; },
    SetPredictionMode(self, inst, mode) { if (!(inst instanceof Instance)) throw new Error('SetPredictionMode: an Instance was expected'); const m = enumName(mode); if (!(m in ENUMS.PredictionMode)) throw new Error('SetPredictionMode: an Enum.PredictionMode was expected'); inst.predictionMode = m; return []; },
    IsResimulating() { return [false]; },
    IsClient() { return [true]; }, IsServer() { return [true]; }, IsStudio() { return [false]; }, IsRunning() { return [true]; }, IsEdit() { return [false]; }, IsRunMode() { return [false]; }, BindToRenderStep() { return []; }, UnbindFromRenderStep() { return []; },
    // Fixed-frequency bindings (written in Luau, luau/lib_callbacks.h; run on __Animation and __Simulation, play.js).
    BindToSimulation() { return []; }, BindToSimulationParallel() { return []; }, BindToAnimation() { return []; }, BindToAnimationParallel() { return []; } },
  // (__Collections, __Animation, __Simulation: the engine's frame steps for collections and fixed bindings, play.js.)
  events: ['PreAnimation', 'PreSimulation', 'Stepped', 'PostSimulation', 'Heartbeat', 'PreRender', 'RenderStepped', '__RenderStep', '__Collections', '__Animation', '__Simulation', 'Misprediction', 'Rollback'],
});
// TweenService (create.roblox.com/docs/reference/engine/classes/TweenService).
// Play starts from the properties' current values; a newer tween on the same
// property cancels the older; Pause keeps progress and works only while
// Playing; Cancel resets progress but leaves the properties where they are;
// Completed fires on finishing or Cancel (not Pause) with the PlaybackState.
// Ours, where Roblox documents nothing: DelayTime is waited once, before the
// first cycle; a cycle with Reverses is there and back; tweens step once per
// frame just before physics, so physics sees where a tween put a part.
const enumName = v => v instanceof EnumItem ? v.name : v;
export const enumNameOf = enumName;
defineClass('TweenBase', 'Instance', {
  creatable: false,
  props: { PlaybackState: ['Enum.PlaybackState', 'Begin'] },
  methods: {
    Play(self) { self.dm.tweenPlay(self); return []; },
    Pause(self) { if (self.props.PlaybackState === 'Playing') self.dm.set(self, 'PlaybackState', 'Paused'); return []; },
    Cancel(self) { self.dm.tweenEnd(self, 'Cancelled'); self.elapsed = 0; return []; },
  },
  events: ['Completed'],
});
defineClass('Tween', 'TweenBase', { creatable: false, props: { Instance: ['Instance', null], TweenInfo: ['TweenInfo', null] } });
defineClass('TweenService', 'Instance', {
  creatable: false, service: true,
  methods: {
    Create(self, inst, info, goals) {
      if (!(inst instanceof Instance)) throw new Error('Unable to cast value to Object');
      if (!(info instanceof TweenInfo)) throw new Error('Unable to cast value to TweenInfo');
      if (!(goals instanceof LuaTable)) throw new Error('Unable to cast to Dictionary');
      const list = [];
      for (const [k, v] of goals.entries) {
        const ty = typeof k === 'string' ? typeOf(inst.ClassName, k) : undefined;
        if (!ty) throw new Error(`TweenService:Create no property named '${k}' for object '${inst.Name}'`);
        const given = v instanceof V3 ? 'Vector3' : v instanceof C3 ? 'Color3' : v instanceof CF ? 'CFrame' : v instanceof UDim2 ? 'UDim2' : v instanceof UDim ? 'UDim' : v instanceof V2 ? 'Vector2' : v instanceof EnumItem ? 'Enum.' + v.type : typeof v === 'boolean' ? 'bool' : typeof v;
        if (!['number', 'bool', 'Vector3', 'Color3', 'CFrame', 'UDim2', 'UDim', 'Vector2'].includes(ty) && !ty.startsWith('Enum.')) throw new Error(`TweenService:Create property named '${k}' on object '${inst.Name}' is not a data type that can be tweened`);
        if (given !== ty) throw new Error(`TweenService:Create property named '${k}' cannot be tweened due to type mismatch (property is a '${ty}', but given type is '${given}')`);
        list.push([k, v instanceof EnumItem ? v.name : v]);
      }
      const tw = new Instance(self.dm, 'Tween');
      tw.props.Name = 'Tween';
      tw.props.Instance = inst; tw.props.TweenInfo = info;
      tw.goals = list; tw.elapsed = 0;
      return [tw];
    },
    GetValue(self, alpha, style, dir) { return [ease(alpha, enumName(style), enumName(dir))]; },
    SmoothDamp(self, current, target, velocity, smoothTime, maxSpeed, dt) { return smoothDamp(self.dm, current, target, velocity, smoothTime, maxSpeed, dt); },
  },
});
// TweenService:SmoothDamp(current, target, velocity, smoothTime, maxSpeed?, dt?) (classes/TweenService.yaml): "a critically
// damped spring", giving (newValue, newVelocity), for a number, Vector2, Vector3 or CFrame; maxSpeed nil: unlimited; dt nil:
// "the current engine delta time" (the last frame's). OURS, as the docs give no formula: the usual critically damped step
// (omega = 2 / smoothTime, exp(-omega dt) as 1 / (1 + x + 0.48x² + 0.235x³)), the change limited to maxSpeed * smoothTime
// and never carried past the target. A CFrame's velocity is a CFrame ("initialize ... with CFrame.identity"): its position
// the linear velocity, its turn the angular one as the turn made in a hundredth of a second (a CFrame can't hold more than
// half a turn); the turn eases the short way round to the target's, maxSpeed limiting both (radians a second for it).
function dampStep(cur, tgt, vel, T, maxSpeed, dt) {
  T = Math.max(1e-4, T);
  const om = 2 / T, x = om * dt, ex = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  let ch = cur.map((c, i) => c - tgt[i]);
  const maxCh = maxSpeed * T, len = Math.hypot(...ch);
  if (len > maxCh) ch = ch.map(c => c * maxCh / len);
  const to = cur.map((c, i) => c - ch[i]);
  const tmp = vel.map((v, i) => (v + om * ch[i]) * dt);
  let nv = vel.map((v, i) => (v - om * tmp[i]) * ex);
  let out = to.map((t, i) => t + (ch[i] + tmp[i]) * ex);
  if (tgt.reduce((s, t, i) => s + (t - cur[i]) * (out[i] - t), 0) > 0) { out = tgt.slice(); nv = nv.map(() => 0); }
  return [out, nv];
}
function smoothDamp(dm, current, target, velocity, smoothTime, maxSpeed, dt) {
  const T = +smoothTime, ms = maxSpeed == null ? Infinity : +maxSpeed, d = dt == null ? (dm.lastDt || 1 / 60) : +dt;
  if (!(T >= 0)) throw new Error('SmoothDamp: smoothTime must be a number');
  if (typeof current === 'number') {
    if (typeof target !== 'number' || typeof velocity !== 'number') throw new Error('SmoothDamp: current, target and velocity must be of the same type');
    const [o, v] = dampStep([current], [target], [velocity], T, ms, d); return [o[0], v[0]];
  }
  const same = C => current instanceof C && target instanceof C && velocity instanceof C;
  if (same(V3)) { const [o, v] = dampStep([current.x, current.y, current.z], [target.x, target.y, target.z], [velocity.x, velocity.y, velocity.z], T, ms, d); return [new V3(...o), new V3(...v)]; }
  if (same(V2)) { const [o, v] = dampStep([current.x, current.y], [target.x, target.y], [velocity.x, velocity.y], T, ms, d); return [new V2(...o), new V2(...v)]; }
  if (!same(CF)) throw new Error('SmoothDamp: current, target and velocity must all be a number, Vector2, Vector3 or CFrame');
  const [pos, pv] = dampStep([current.x, current.y, current.z], [target.x, target.y, target.z], [velocity.x, velocity.y, velocity.z], T, ms, d);
  // The turn left: target · current⁻¹ (world), as an axis and an angle in [0, π].
  const qc = current.toQuat(), qt = target.toQuat(), qv = velocity.toQuat();
  const mulQ = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const axisAngle = q => { if (q[3] < 0) q = q.map(c => -c); const sn = Math.hypot(q[0], q[1], q[2]); return sn < 1e-9 ? [[0, 0, 0], 0] : [[q[0] / sn, q[1] / sn, q[2] / sn], 2 * Math.atan2(sn, q[3])]; };
  const fromAxis = (a, ang) => { const h = ang / 2, sn = Math.sin(h); return [a[0] * sn, a[1] * sn, a[2] * sn, Math.cos(h)]; };
  let [axis, ang] = axisAngle(mulQ(qt, [-qc[0], -qc[1], -qc[2], qc[3]]));
  const [vAxis, vAng] = axisAngle(qv);
  if (!ang) axis = vAxis; // (no turn left: what spin there is slows along its own axis)
  const w = vAxis[0] * axis[0] + vAxis[1] * axis[1] + vAxis[2] * axis[2], PER = 0.01;
  const [[step], [nw]] = dampStep([0], [ang], [vAng / PER * w], T, ms, d);
  const q = mulQ(fromAxis(axis, step), qc), nq = fromAxis(axis, nw * PER);
  return [CF.fromQuat(pos[0], pos[1], pos[2], ...q), CF.fromQuat(pv[0], pv[1], pv[2], ...nq)];
}
// Roblox's standard containers. Nothing replicates (one local session), so they only hold things.
for (const name of ['ReplicatedStorage', 'ServerStorage', 'StarterPack'])
  defineClass(name, 'Instance', { creatable: false, service: true });
// ServerScriptService.LoadStringEnabled: "whether or not the loadstring function can be used by server scripts.
// Defaults to false" (loadstring: luau/lib_callbacks.h).
defineClass('ServerScriptService', 'Instance', { creatable: false, service: true, props: { LoadStringEnabled: ['bool', false] } });
// ReplicatedFirst (classes/ReplicatedFirst.yaml): its LocalScripts run before the game has loaded (web/luau.js), as a
// custom loading screen's do. There's no default loading screen here (OURS), so RemoveDefaultLoadingScreen has nothing
// to remove (its other members are RobloxScriptSecurity: not for game scripts).
defineClass('ReplicatedFirst', 'Instance', { creatable: false, service: true, methods: { RemoveDefaultLoadingScreen() { return []; } } });
// StarterPlayer (classes/StarterPlayer.yaml; defaults from the API dump): a joining player takes its camera and control
// settings, and each spawned character's Humanoid its Character* ones (runtime/players.js). Kept, not acted on: the
// Dev* movement and camera modes, the display distances, LoadCharacterAppearance, UserEmotesEnabled.
defineClass('StarterPlayer', 'Instance', {
  creatable: false, service: true,
  props: {
    CreateDefaultPlayerModule: ['bool', true], LuaCharacterController: ['Enum.CharacterControlMode', 'Default'], // (kept: our own controls always run)
    CharacterWalkSpeed: ['number', 16], CharacterJumpPower: ['number', 50], CharacterJumpHeight: ['number', 7.2], CharacterUseJumpPower: ['bool', true], CharacterMaxSlopeAngle: ['number', 89],
    CharacterBreakJointsOnDeath: ['bool', true], AutoJumpEnabled: ['bool', true], CameraMaxZoomDistance: ['number', 400], CameraMinZoomDistance: ['number', 0.5], CameraMode: ['Enum.CameraMode', 'Classic'],
    EnableMouseLockOption: ['bool', true], DevCameraOcclusionMode: ['Enum.DevCameraOcclusionMode', 'Zoom'], DevComputerCameraMovementMode: ['Enum.DevComputerCameraMovementMode', 'UserChoice'],
    DevComputerMovementMode: ['Enum.DevComputerMovementMode', 'UserChoice'], DevTouchCameraMovementMode: ['Enum.DevTouchCameraMovementMode', 'UserChoice'], DevTouchMovementMode: ['Enum.DevTouchMovementMode', 'UserChoice'],
    HealthDisplayDistance: ['number', 100], NameDisplayDistance: ['number', 100], LoadCharacterAppearance: ['bool', true], UserEmotesEnabled: ['bool', true], ClassicDeath: ['bool', true],
    AllowCustomAnimations: ['bool', true], // (Hidden, read-only to scripts; AvatarRules' AnimationPacksMode sets it: applyAvatarRules)
  },
  // LoadCharacterLayeredClothing "isn't scriptable yet": these read and write it (OURS: kept; layered clothing is worn rigid).
  methods: {
    GetLoadCharacterLayeredClothing(self) { return [enumItem('LoadCharacterLayeredClothing', self.layeredClothing || 'Default')]; },
    SetLoadCharacterLayeredClothing(self, mode) { const n = enumName(mode); if (!(n in ENUMS.LoadCharacterLayeredClothing)) throw new Error('Unable to cast value to LoadCharacterLayeredClothing'); self.layeredClothing = n; return []; },
  },
});
// StarterGui also switches Roblox's own UI on and off; `All` sets every type.
const coreGuiType = v => { const e = v instanceof EnumItem ? v : enumItem('CoreGuiType', v); if (!e || e.type !== 'CoreGuiType') throw new Error('Unable to cast value to Enum.CoreGuiType'); return e.name; };
defineClass('StarterGui', 'BasePlayerGui', {
  creatable: false, service: true,
  // ScreenOrientation: kept (rbx-dom's default, LandscapeSensor; OURS: the page doesn't turn the phone); ShowDevelopmentGui:
  // whether the editor shows StarterGui's contents (kept; OURS: the editor always shows them).
  // InteractionMode (in the API dump, undescribed): kept.
  props: { ScreenOrientation: ['Enum.ScreenOrientation', 'LandscapeSensor'], ShowDevelopmentGui: ['bool', true], InteractionMode: ['Enum.UIInteractionMode', 'AllowUserChoice'] },
  methods: {
    SetCoreGuiEnabled(self, type, on) {
      const name = coreGuiType(type), core = self.dm.coreGui;
      for (const k of name === 'All' ? Object.keys(ENUMS.CoreGuiType).filter(k => k !== 'All') : [name]) core[k] = !!on;
      self.dm.notify(self, 'CoreGui'); return [];
    },
    GetCoreGuiEnabled(self, type) {
      const name = coreGuiType(type), core = self.dm.coreGui;
      return [name === 'All' ? Object.keys(core).every(k => core[k]) : core[name] !== false];
    },
    // SetCore / GetCore and the CoreScripts' RegisterSetCore / RegisterGetCore: written in Luau (luau/lib_callbacks.h).
    SetCore() { return []; }, GetCore() { return []; }, RegisterSetCore() { return []; }, RegisterGetCore() { return []; },
    GetGuiObjectsAtPosition(self, x, y) { const pl = self.dm.service('Players').props.LocalPlayer, pg = pl && pl.children.find(c => c.ClassName === 'PlayerGui'); return pg ? guiObjectsAt(self, x, y, pg) : [[]]; },
    // The engine's own SetCore entries (web/corescripts/setcore.js registers them): TopbarEnabled shows or hides the top
    // bar's menu button; ResetButtonCallback and ResetEnabled steer the menu's Reset Character (runtime/menu.js).
    __studioSetCore(self, name, v) { self.dm.coreSettings[name] = v; self.dm.notify(self, 'CoreSettings'); return []; },
    __studioGetCore(self, name) { return [self.dm.coreSettings[name]]; },
    __studioNotify(self, id, title, text, icon, duration, b1, b2) { if (self.dm.hooks.notify) self.dm.hooks.notify({ id, title: String(title), text: String(text), icon: String(icon || ''), duration: +duration || 5, b1: String(b1 || ''), b2: String(b2 || '') }); return []; },
  },
  events: ['__NotificationButton', '__NotificationGone'], // (runtime/notifications.js to web/corescripts/setcore.js)
});
// TextService:GetTextSize(text, size, font, frameSize) (classes/TextService.yaml): the pixels the text takes in that
// Enum.Font at that size, wrapped at frameSize.X (runtime/gui.js measures it; without a page, OURS: half the size a
// character, one line per line).
// TextService:FilterStringAsync(text, fromUserId, context) "always yields" and "throws if fromUserId is not online on the
// current server"; its TextFilterResult hands the text out. There's no filter here (OURS: one player, no Roblox text
// service), so the text comes back as it went in; GetChatForUserAsync "is deprecated and returns an empty string".
defineClass('TextFilterResult', 'Instance', {
  creatable: false,
  methods: {
    GetNonChatStringForBroadcastAsync(self) { return self.dm.defer(self, [self.text]); },
    GetNonChatStringForUserAsync(self) { return self.dm.defer(self, [self.text]); },
    GetChatForUserAsync(self) { return self.dm.defer(self, ['']); },
  },
});
defineClass('TextService', 'Instance', {
  creatable: false, service: true,
  methods: {
    // GetFamilyInfoAsync(assetId): { Name, Faces = { { Name, Weight, Style } } } for a font family (fonts.js familyInfo:
    // the faces the font drawing it has). OURS: every family is bundled, so it never yields; one nothing draws is an error.
    GetFamilyInfoAsync(self, id) {
      const info = familyInfo(id);
      if (!info) throw new Error(`GetFamilyInfoAsync: failed to load font family ${id}`);
      return [new LuaTable([['Name', info.Name], ['Faces', info.Faces.map(f => new LuaTable([['Name', f.Name], ['Weight', enumItem('FontWeight', f.Weight)], ['Style', enumItem('FontStyle', f.Style)]]))]])];
    },
    FilterStringAsync(self, text, fromUserId) {
      if (typeof text !== 'string') throw new Error('FilterStringAsync: stringToFilter must be a string');
      if (!playerByUserId(self.dm, fromUserId)) throw new Error(`FilterStringAsync: user ${fromUserId} is not in this server`);
      const r = new Instance(self.dm, 'TextFilterResult'); r.text = text;
      return self.dm.defer(self, [r]);
    },
    // GetTextSizeOffsetAsync: "the offset used to up-scale text based on GuiService.PreferredTextSize"; "fontSize and font
    // ... do not affect the outcome" (OURS: there's no text-size setting here, so it's 0).
    GetTextSizeOffsetAsync(self) { return self.dm.defer(self, [0]); },
    GetTextSize(self, text, size, font, frame) {
      if (typeof text !== 'string') throw new Error('Argument 1 missing or nil');
      size = +size || 0; const fontName = enumName(font) || 'Legacy', maxW = frame instanceof V2 ? frame.x : Infinity;
      if (self.dm.hooks.textSize) { const [w, h] = self.dm.hooks.textSize(text, size, fontName, maxW); return [new V2(w, h)]; }
      const lines = text.split('\n');
      return [new V2(Math.min(Math.max(...lines.map(l => l.length)) * size / 2, maxW), lines.length * size)];
    },
    // GetTextBoundsAsync(params) (classes/TextService.yaml): the size the params' Text takes in its Font (a Font, not an
    // Enum.Font) at Size, broken into lines at Width (0: no breaking), rich text tags left out when RichText. "If the font
    // is already loaded, it will not yield" (OURS: our fonts are the page's own; it doesn't).
    GetTextBoundsAsync(self, params) {
      if (!(params instanceof Instance) || params.ClassName !== 'GetTextBoundsParams') throw new Error('Unable to cast value to Object');
      const P = params.props, maxW = P.Width > 0 ? P.Width : Infinity;
      if (self.dm.hooks.textBounds) { const [w, h] = self.dm.hooks.textBounds({ Text: P.Text, TextSize: P.Size, FontFace: P.Font, RichText: P.RichText, LineHeight: 1 }, maxW); return [new V2(w, h)]; }
      const text = P.RichText ? P.Text.replace(/<[^>]*>/g, '') : P.Text, lines = text.split('\n');
      return [new V2(text === '' ? 0 : Math.min(Math.max(...lines.map(l => l.length)) * P.Size / 2, maxW), text === '' ? 0 : lines.length * P.Size)];
    },
  },
});
// GetTextBoundsParams (classes/GetTextBoundsParams.yaml; defaults: the API dump's, but Font, which it leaves out: OURS, a
// text object's own default face).
defineClass('GetTextBoundsParams', 'Instance', { props: { Font: ['Font', ['rbxasset://fonts/families/LegacyArial.json', 'Regular', 'Normal']], RichText: ['bool', false], Size: ['number', 20], Text: ['string', ''], Width: ['number', 0] } });
// ---- Chat (mashup-research/ROBLOX_CHAT_2026-12-01.md: classes/TextChatService.yaml, TextChannel, TextSource,
// TextChatMessage, TextChatCommand, the configurations, Chat; defaults from Roblox's API dump). What a message goes
// through (commands, the OnIncomingMessage / ShouldDeliverCallback / OnChatWindowAdded / OnBubbleAdded callbacks, the
// default channels and commands) is written in Luau (luau/lib_chat.h), where callbacks live. The engine makes what
// scripts can't (TextSource, TextChatMessage, the configurations) and runtime/chat.js draws the window, the input bar
// and the bubbles in Claude Studio's own look (dm.hooks.chatShow / chatBubble / chatClear / chatConfig).
const crgb = (r, g, b) => [r / 255, g / 255, b / 255];
const BUILDER = ['rbxasset://fonts/families/BuilderSans.json', 'Medium', 'Normal'];
const chatUser = (self, method, id) => { if (!playerByUserId(self.dm, id)) throw new Error(`${method}: user ${id} is not in this server`); };
// The configurations TextChatService always has (OURS: made as the chat starts, so a place's saved ones are kept).
const CHAT_EVENTS = { TextChatService: ['SendingMessage', 'MessageReceived', 'BubbleDisplayed'], TextChannel: ['MessageReceived'], TextChatCommand: ['Triggered'], Player: ['Chatted'] };
const CHAT_CONFIGS = ['ChatWindowConfiguration', 'ChatInputBarConfiguration', 'BubbleChatConfiguration', 'ChannelTabsConfiguration'];
export function chatConfigs(dm) {
  const svc = dm.service('TextChatService');
  for (const c of CHAT_CONFIGS) if (!svc.children.some(x => x.ClassName === c)) dm.setParent(new Instance(dm, c), svc);
  return svc;
}
// The message a channel sends or shows: its id, text, metadata, prefix (the sender's TextSource's Name: their
// DisplayName), channel, source, when, and Status Sending until the server has it.
function newMessage(dm, channel, source, text, metadata) {
  const m = new Instance(dm, 'TextChatMessage');
  Object.assign(m.props, { MessageId: uuid4(), Text: String(text ?? ''), Metadata: String(metadata ?? ''), PrefixText: source ? source.props.Name : '', TextChannel: channel || null, TextSource: source || null, Timestamp: DateTimeV.now(), Status: enumItem('TextChatMessageStatus', 'Sending') });
  return m;
}
defineClass('TextChatService', 'Instance', {
  creatable: false, service: true,
  // ChatVersion: TextChatService here (OURS: a place made here is a new place; Roblox's class default is the legacy
  // one); scripts can't set it. ChatTranslationEnabled: false (OURS: nothing translates here).
  props: { ChatVersion: ['Enum.ChatVersion', 'TextChatService'], CreateDefaultCommands: ['bool', true], CreateDefaultTextChannels: ['bool', true], ChatTranslationEnabled: ['bool', false] },
  methods: {
    DisplayBubble() { return []; }, // (luau/lib_chat.h)
    CanUserChatAsync(self, id) { chatUser(self, 'CanUserChatAsync', id); return self.dm.defer(self, [true]); },
    CanUsersChatAsync(self, a, b) { chatUser(self, 'CanUsersChatAsync', a); chatUser(self, 'CanUsersChatAsync', b); return self.dm.defer(self, [true]); },
    // "Determines whether a user has permission to chat directly with other users": the ones in the server (no
    // parental controls here).
    CanUsersDirectChatAsync(self, requester, ids) { chatUser(self, 'CanUsersDirectChatAsync', requester); return self.dm.defer(self, [(Array.isArray(ids) ? ids : []).filter(id => playerByUserId(self.dm, id))]); },
    // "a sorted array of arrays of chat group IDs for the given players": everyone can chat with everyone here, so one
    // group (OURS: its id).
    GetChatGroupsAsync(self, players) { return self.dm.defer(self, [(Array.isArray(players) ? players : []).map(() => ['all'])]); },
    __ChatStart() { return []; }, // (luau/lib_chat.h: the default channels and commands, the input bar's messages)
    __Configs(self) { chatConfigs(self.dm); return []; },
    __NewMessage(self, channel, source, text, metadata) { return [newMessage(self.dm, channel, source, text, metadata)]; },
    // What the window, the bubbles and the input bar are told (runtime/chat.js).
    __Show(self, msg) { if (self.dm.hooks.chatShow) self.dm.hooks.chatShow(msg); return []; },
    __Bubble(self, adornee, msg, color) { if (self.dm.hooks.chatBubble) self.dm.hooks.chatBubble(adornee, msg, color); return []; },
    __Clear(self) { if (self.dm.hooks.chatClear) self.dm.hooks.chatClear(); return []; },
    __Target(self, channel) { self.dm.chatTarget = channel || null; if (self.dm.hooks.chatConfig) self.dm.hooks.chatConfig(); return []; },
    __Console(self) { if (self.dm.hooks.chatConsole) self.dm.hooks.chatConsole(); return []; },
    // The chat's events, fired from luau/lib_chat.h (scripts can't fire an engine event; this list is all it may).
    __Fire(self, inst, ev, ...args) {
      if (!(inst instanceof Instance) || !(CHAT_EVENTS[inst.ClassName] || []).includes(ev)) throw new Error('__Fire: not a chat event');
      self.dm.fire(inst, ev, args);
      return [];
    },
  },
  events: ['BubbleDisplayed', 'MessageReceived', 'SendingMessage', '__Submit', '__WindowSubmit'],
  callbacks: ['OnBubbleAdded', 'OnChatWindowAdded', 'OnIncomingMessage'],
});
defineClass('TextChannel', 'Instance', {
  props: { AddPlayersOnJoin: ['bool', false], DirectChatRequester: ['Instance', null] },
  methods: {
    SendAsync() { return []; }, DisplaySystemMessage() { return []; }, // (luau/lib_chat.h)
    // AddUserAsync(userId): "If a TextSource representing the user does not exist, this adds a TextSource ... If [one]
    // does exist, this returns the TextSource. If the user has chat off or isn't in the server, this returns a tuple
    // nil, false." Its Name is the user's DisplayName.
    AddUserAsync(self, id) {
      const p = playerByUserId(self.dm, id);
      if (!p) return self.dm.defer(self, [null, false]);
      let s = self.children.find(c => c.ClassName === 'TextSource' && c.props.UserId === p.props.UserId);
      if (!s) { s = new Instance(self.dm, 'TextSource'); s.props.Name = p.props.DisplayName || p.props.Name; s.props.UserId = p.props.UserId; self.dm.setParent(s, self); }
      return self.dm.defer(self, [s, true]);
    },
    // SetDirectChatRequester(requester): "When called on a TextChannel that is parented to TextChatService and has no
    // existing TextSources, SetDirectChatRequester adds the requested users as a TextSource".
    SetDirectChatRequester(self, p) {
      if (!isPlayer(p)) throw new Error('SetDirectChatRequester: requester must be a Player');
      self.props.DirectChatRequester = p;
      if (self.parent && self.parent.ClassName === 'TextChatService' && !self.children.some(c => c.ClassName === 'TextSource')) {
        const s = new Instance(self.dm, 'TextSource'); s.props.Name = p.props.DisplayName || p.props.Name; s.props.UserId = p.props.UserId; self.dm.setParent(s, self);
      }
      return [];
    },
  },
  events: ['MessageReceived'],
  callbacks: ['OnIncomingMessage', 'ShouldDeliverCallback'],
});
defineClass('TextSource', 'Instance', { creatable: false, props: { CanSend: ['bool', true], UserId: ['number', 0] } });
defineClass('TextChatMessage', 'Instance', {
  creatable: false,
  props: { BubbleChatMessageProperties: ['Instance', null], ChatWindowMessageProperties: ['Instance', null], MessageId: ['string', ''], Metadata: ['string', ''], PrefixText: ['string', ''], Status: ['Enum.TextChatMessageStatus', 'Unknown'], Text: ['string', ''], TextChannel: ['Instance', null], TextSource: ['Instance', null], Timestamp: ['DateTime', null], Translation: ['string', ''] },
});
// (MatchMode and DeliverMessage: how a message is matched and whether a match is still sent, luau/lib_chat.h.)
defineClass('TextChatCommand', 'Instance', { props: { AutocompleteVisible: ['bool', true], Enabled: ['bool', true], PrimaryAlias: ['string', ''], SecondaryAlias: ['string', ''], MatchMode: ['Enum.TextChatCommandMatchMode', 'StartsWith'], DeliverMessage: ['bool', false] }, events: ['Triggered'] });
defineClass('TextChatMessageProperties', 'Instance', { props: { PrefixText: ['string', ''], Text: ['string', ''], Translation: ['string', ''] } });
defineClass('BubbleChatMessageProperties', 'TextChatMessageProperties', { props: { BackgroundColor3: ['Color3', crgb(250, 250, 250)], BackgroundTransparency: ['number', 0.1], FontFace: ['Font', ['rbxasset://fonts/families/GothamSSm.json', 'Medium', 'Normal']], TailVisible: ['bool', true], TextColor3: ['Color3', crgb(57, 59, 61)], TextSize: ['number', 16] } });
defineClass('ChatWindowMessageProperties', 'TextChatMessageProperties', { creatable: false, props: { FontFace: ['Font', BUILDER], PrefixTextProperties: ['Instance', null], TextColor3: ['Color3', [1, 1, 1]], TextSize: ['number', 18], TextStrokeColor3: ['Color3', [0, 0, 0]], TextStrokeTransparency: ['number', 0.5] } });
defineClass('TextChatConfigurations', 'Instance', { creatable: false });
const chatLook = { BackgroundColor3: ['Color3', crgb(25, 27, 29)], FontFace: ['Font', BUILDER], TextColor3: ['Color3', [1, 1, 1]], TextStrokeColor3: ['Color3', [0, 0, 0]], TextStrokeTransparency: ['number', 0.5], AbsolutePosition: ['Vector2', [0, 0]], AbsoluteSize: ['Vector2', [0, 0]] };
defineClass('ChatWindowConfiguration', 'TextChatConfigurations', {
  creatable: false,
  props: { ...chatLook, BackgroundTransparency: ['number', 0.3], Enabled: ['bool', true], HeightScale: ['number', 1], WidthScale: ['number', 1], HorizontalAlignment: ['Enum.HorizontalAlignment', 'Left'], VerticalAlignment: ['Enum.VerticalAlignment', 'Top'], TextChannelDisplayMode: ['Enum.TextChannelDisplayMode', 'AllTextChannels'], TextSize: ['number', 14] },
  methods: {
    // "Creates a new ChatWindowMessageProperties instance", for OnChatWindowAdded.
    DeriveNewMessageProperties(self) { return [new Instance(self.dm, 'ChatWindowMessageProperties')]; },
  },
});
defineClass('ChatInputBarConfiguration', 'TextChatConfigurations', {
  creatable: false,
  props: { ...chatLook, AutocompleteEnabled: ['bool', true], BackgroundTransparency: ['number', 0.2], Enabled: ['bool', true], IsFocused: ['bool', false], KeyboardKeyCode: ['Enum.KeyCode', 'Slash'], PlaceholderColor3: ['Color3', crgb(178, 178, 178)], TargetTextChannel: ['Instance', null], TextBox: ['Instance', null], TextSize: ['number', 14] },
});
defineClass('BubbleChatConfiguration', 'TextChatConfigurations', {
  creatable: false,
  props: { AdorneeName: ['string', 'HumanoidRootPart'], BackgroundColor3: ['Color3', crgb(250, 250, 250)], BackgroundTransparency: ['number', 0.1], BubbleDuration: ['number', 15], BubblesSpacing: ['number', 6], Enabled: ['bool', true], Font: ['Enum.Font', 'GothamMedium'], FontFace: ['Font', ['rbxasset://fonts/families/GothamSSm.json', 'Medium', 'Normal']], LocalPlayerStudsOffset: ['Vector3', [0, 0, 0]], MaxBubbles: ['number', 3], MaxDistance: ['number', 100], MinimizeDistance: ['number', 40], TailVisible: ['bool', true], TextColor3: ['Color3', crgb(57, 59, 61)], TextSize: ['number', 16], VerticalStudsOffset: ['number', 0] },
});
defineClass('ChannelTabsConfiguration', 'TextChatConfigurations', {
  creatable: false,
  props: { ...chatLook, BackgroundTransparency: ['number', 0], Enabled: ['bool', false], HoverBackgroundColor3: ['Color3', crgb(125, 125, 125)], SelectedTabTextColor3: ['Color3', [1, 1, 1]], TextColor3: ['Color3', crgb(175, 175, 175)], TextSize: ['number', 18], TextStrokeTransparency: ['number', 1] },
});
// Chat: the legacy chat's service. Chat(part, message, color) "fires the Chatted event", and its bubble shows over
// the part (the legacy BubbleChat script's job; OURS: drawn by runtime/chat.js unless bubbles are off). The filters
// return the text as it is (OURS: no filter here), after checking the players are in the server. Callbacks
// (RegisterChatCallback / InvokeChatCallback) are kept in Luau (luau/lib_chat.h). SetBubbleChatSettings keeps its
// table for the bubbles. LoadDefaultChat: "not writable by scripts at runtime".
const chatPlayer = (method, p, what) => { if (!isPlayer(p)) throw new Error(`${method}: ${what} must be a Player`); };
defineClass('Chat', 'Instance', {
  creatable: false, service: true,
  props: { BubbleChatEnabled: ['bool', false], LoadDefaultChat: ['bool', true] },
  methods: {
    Chat(self, part, message, color) {
      if (!(part instanceof Instance)) throw new Error('Chat: partOrCharacter must be an Instance');
      const c = color == null ? enumItem('ChatColor', 'Blue') : color instanceof EnumItem ? color : enumItem('ChatColor', color);
      if (!c || c.type !== 'ChatColor') throw new Error('Unable to cast value to Enum.ChatColor');
      const text = String(message ?? '');
      self.dm.fire(self, 'Chatted', [part, text, c]);
      if (self.dm.hooks.chatBubble) self.dm.hooks.chatBubble(part, { props: { Text: text.replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]) } }, c.name); // (legacy bubbles: plain text)
      return [];
    },
    FilterStringAsync(self, s, from, to) { chatPlayer('FilterStringAsync', from, 'playerFrom'); chatPlayer('FilterStringAsync', to, 'playerTo'); return self.dm.defer(self, [String(s ?? '')]); },
    FilterStringForBroadcast(self, s, from) { chatPlayer('FilterStringForBroadcast', from, 'playerFrom'); return self.dm.defer(self, [String(s ?? '')]); },
    FilterStringForPlayerAsync(self, s, p) { chatPlayer('FilterStringForPlayerAsync', p, 'playerToFilterFor'); return self.dm.defer(self, [String(s ?? '')]); },
    CanUserChatAsync(self, id) { chatUser(self, 'CanUserChatAsync', id); return self.dm.defer(self, [true]); },
    CanUsersChatAsync(self, a, b) { chatUser(self, 'CanUsersChatAsync', a); chatUser(self, 'CanUsersChatAsync', b); return self.dm.defer(self, [true]); },
    RegisterChatCallback() { return []; }, InvokeChatCallback() { return []; }, // (luau/lib_chat.h)
    SetBubbleChatSettings(self, settings) {
      if (!(settings instanceof LuaTable)) throw new Error('SetBubbleChatSettings: settings must be a table');
      self.dm.bubbleSettings = Object.fromEntries(settings.entries.filter(([k]) => typeof k === 'string'));
      if (self.dm.hooks.chatConfig) self.dm.hooks.chatConfig();
      return [];
    },
  },
  events: ['Chatted'],
});
// Stats (classes/Stats.yaml; members from the API dump): read-only measurements the page keeps up (statsTick, web/play.js):
// FrameTime, "how long it took to render the most-recent frame in seconds"; HeartbeatTime, the frame's engine and
// script work (OURS: one page is the server); PhysicsStepTime, the physics step's (OURS: 0 when not measured);
// InstanceCount, "how many Instance are currently in memory" (OURS: the ones not destroyed); PrimitivesCount and
// MovingPrimitivesCount, the parts in the Workspace and the unanchored ones moving (counted twice a second). The
// network ones are 0 (no network). GetTotalMemoryUsageMb: the page's JavaScript heap where the browser tells (else 0);
// memory categories aren't tracked, so MemoryTrackingEnabled is false and GetMemoryUsageMbForTag "will return 0 and
// emit a warning".
const STATS_NUMBERS = ['ContactsCount', 'DataReceiveKbps', 'DataSendKbps', 'FrameTime', 'HeartbeatTime', 'HeartbeatTimeMs', 'InstanceCount', 'MovingPrimitivesCount', 'PhysicsReceiveKbps', 'PhysicsSendKbps', 'PhysicsStepTime', 'PhysicsStepTimeMs', 'PrimitivesCount', 'RenderCPUFrameTime', 'RenderGPUFrameTime', 'SceneDrawcallCount', 'SceneTriangleCount', 'ShadowsDrawcallCount', 'ShadowsTriangleCount', 'UI2DDrawcallCount', 'UI2DTriangleCount', 'UI3DDrawcallCount', 'UI3DTriangleCount'];
defineClass('Stats', 'Instance', {
  creatable: false, service: true,
  props: { ...Object.fromEntries(STATS_NUMBERS.map(k => [k, ['number', 0]])), MemoryTrackingEnabled: ['bool', false] },
  methods: {
    GetTotalMemoryUsageMb(self) { const m = self.dm.hooks.memoryBytes ? self.dm.hooks.memoryBytes() : 0; return [m / 1048576]; },
    GetMemoryUsageMbForTag(self) { self.dm.emit('Stats:GetMemoryUsageMbForTag: memory tracking is off (MemoryTrackingEnabled is false)', 1); return [0]; },
    GetMemoryCategoryNames() { return [[]]; },
    GetMemoryUsageMbAllCategories() { return [[]]; },
    GetHarmonyQualityLevel() { return [0]; },
    SetHarmonyMemoryTarget() { return []; }, ResetHarmonyMemoryTarget() { return []; },
  },
});
/** Each frame (web/play.js): the Stats service's measurements, when a script has it. */
export function statsTick(dm, { frame = 0, heartbeat = 0, physics = 0 } = {}) {
  const s = dm.services.Stats;
  if (!s) return;
  Object.assign(s.props, { FrameTime: frame, RenderCPUFrameTime: frame, HeartbeatTime: heartbeat, HeartbeatTimeMs: heartbeat * 1000, PhysicsStepTime: physics, PhysicsStepTimeMs: physics * 1000 });
  if ((dm.statsClock = (dm.statsClock || 0) + frame) < 0.5 && s.props.InstanceCount) return;
  dm.statsClock = 0;
  let parts = 0, moving = 0, live = 0;
  for (const i of dm.byHandle) if (i && !i.destroyed) live++;
  const walk = i => { for (const c of i.children) { if (c.props.CFrame && c.props.Size && 'Anchored' in c.props) { parts++; if (!c.props.Anchored && c.props.AssemblyLinearVelocity && Math.hypot(c.props.AssemblyLinearVelocity.x, c.props.AssemblyLinearVelocity.y, c.props.AssemblyLinearVelocity.z) > 0.01) moving++; } walk(c); } };
  walk(dm.workspace);
  Object.assign(s.props, { InstanceCount: live, PrimitivesCount: parts, MovingPrimitivesCount: moving });
}
// ---- MemoryStoreService (classes/MemoryStoreService.yaml, MemoryStoreQueue, MemoryStoreSortedMap, MemoryStoreHashMap,
// MemoryStoreHashMapPages). This one server is the whole game, so a store lives as long as the page (OURS; Roblox keeps
// them across servers). Values go in and out as the DataStores' do (copied as JSON). Times are the game clock.
// - Every write takes an expiration in seconds: "The maximum expiration time is 45 days (3,888,000 seconds)" (OURS: it
//   must be above 0). An expired item is gone.
// - Queue (GetQueue(name, invisibilityTimeout = 30)): AddAsync(value, expiration, priority = 0); "Items with a higher
//   priority are retrieved from the queue before items with a lower priority, and items with the same priority are
//   retrieved in the order they were added". ReadAsync(count, allOrNothing = false, waitTimeout = -1) returns the values
//   and an id, and makes them invisible for the invisibility timeout; with too few items it waits (-1: as long as it
//   takes; 0: not at all), then returns what it has (OURS: an empty array and nil when nothing came; with allOrNothing,
//   all or none). RemoveAsync(id) removes those items ("If called after the invisibility timeout has expired, the call
//   has no effect"). GetSizeAsync(excludeInvisible = false).
// - Sorted map: SetAsync(key, value, expiration, sortKey?) ("true if the value of an existing key was overwritten");
//   GetAsync → value, sortKey; RemoveAsync; GetSizeAsync; GetRangeAsync(direction, count (1 to 200), lower?, upper?) →
//   { key, value, sortKey } in order: "Items with numeric sort keys are sorted before items with string sort keys,
//   which are sorted before items with no sort key. Items with the same sort key and items with no sort key are
//   arranged in alphabetical order by key"; the bounds are exclusive { key, sortKey } (either or both). UpdateAsync is
//   written in Luau (luau/lib_callbacks.h).
// - Hash map: SetAsync(key, value, expiration) (true when overwritten), GetAsync, RemoveAsync, ListItemsAsync(count, 1 to
//   200) → MemoryStoreHashMapPages of { key, value }; UpdateAsync in Luau.
// - Keys: strings of 1 to 128 characters (OURS: Roblox's documented key limit, as its error text isn't given).
const MS_MAX_EXPIRATION = 3888000;
const msNow = dm => dm.clock || 0;
function msKey(k) { if (typeof k !== 'string' || !k.length || k.length > 128) throw new Error('MemoryStore: the key must be a string of 1 to 128 characters'); return k; }
function msExpiry(dm, e) { const n = +e; if (!(n > 0) || n > MS_MAX_EXPIRATION) throw new Error(`MemoryStore: expiration must be above 0 and at most ${MS_MAX_EXPIRATION} seconds`); return msNow(dm) + n; }
function msStore(dm, kind, name) {
  if (typeof name !== 'string' || !name.length) throw new Error(`MemoryStoreService: the ${kind}'s name must be a string`);
  const all = dm.memoryStores || (dm.memoryStores = {}), key = kind + '|' + name;
  return all[key] || (all[key] = { items: new Map(), queue: [], seq: 0 });
}
const msLive = (dm, rec) => rec && rec.expiresAt > msNow(dm);
// Sorted-map order: numeric sort keys, then string ones, then none; then the key.
const sortRank = s => typeof s === 'number' ? 0 : typeof s === 'string' ? 1 : 2;
function sortCompare(a, b) {
  const ra = sortRank(a.sortKey), rb = sortRank(b.sortKey);
  if (ra !== rb) return ra - rb;
  if (ra < 2 && a.sortKey !== b.sortKey) return a.sortKey < b.sortKey ? -1 : 1;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}
// An exclusive bound { key?, sortKey? }: compared on what it gives (the sort key first).
function beyondBound(item, bound, sign) {
  if (!bound) return true;
  if ('sortKey' in bound) {
    const ra = sortRank(item.sortKey), rb = sortRank(bound.sortKey);
    if (ra !== rb) return Math.sign(ra - rb) === sign;
    if (ra < 2 && item.sortKey !== bound.sortKey) return Math.sign(item.sortKey < bound.sortKey ? -1 : 1) === sign;
    if (!('key' in bound)) return false;
  }
  if ('key' in bound) return item.key !== bound.key && Math.sign(item.key < bound.key ? -1 : 1) === sign;
  return true;
}
const msBound = v => { if (v == null) return null; const t = v instanceof LuaTable ? Object.fromEntries(v.entries) : v; const b = {}; if (t.key != null) b.key = String(t.key); if (t.sortKey != null) b.sortKey = t.sortKey; return b; };
const msSortKey = v => { if (v == null) return undefined; if (typeof v !== 'number' && typeof v !== 'string') throw new Error('MemoryStoreSortedMap: a sort key must be a number or a string'); return v; };
// The queue's waiting reads: resumed by the frame (dm.flushDeferred) once they can be served or time out.
function queueRead(dm, q, count, all) {
  const now = msNow(dm);
  q.queue = q.queue.filter(it => it.expiresAt > now);
  const visible = q.queue.filter(it => it.invisibleUntil <= now).sort((a, b) => b.priority - a.priority || a.seq - b.seq);
  if (!visible.length || (all && visible.length < count)) return null;
  const take = visible.slice(0, count), id = uuid4();
  for (const it of take) { it.invisibleUntil = now + q.invisibility; it.readId = id; }
  return [take.map(it => fromJson(it.value)), id];
}
export function memoryStorePoll(dm) {
  const w = dm.memoryWaits; if (!w || !w.length) return;
  dm.memoryWaits = [];
  for (const r of w) {
    const got = queueRead(dm, r.q, r.count, r.all);
    if (got) dm.fire(r.inst, r.ev, got);
    else if (r.until !== Infinity && msNow(dm) >= r.until) dm.fire(r.inst, r.ev, [[], null]);
    else dm.memoryWaits.push(r);
  }
}
defineClass('MemoryStoreService', 'Instance', {
  creatable: false, service: true,
  methods: {
    GetQueue(self, name, timeout) { const q = new Instance(self.dm, 'MemoryStoreQueue'); q.store = msStore(self.dm, 'queue', name); q.store.invisibility = timeout == null ? 30 : Math.max(0, +timeout || 0); q.props.Name = name; return [q]; },
    GetSortedMap(self, name) { const m = new Instance(self.dm, 'MemoryStoreSortedMap'); m.store = msStore(self.dm, 'sorted', name); m.props.Name = name; return [m]; },
    GetHashMap(self, name) { const m = new Instance(self.dm, 'MemoryStoreHashMap'); m.store = msStore(self.dm, 'hash', name); m.props.Name = name; return [m]; },
    GetDistributedCounter(self, name) { const c = new Instance(self.dm, 'MemoryStoreDistributedCounter'); c.store = msStore(self.dm, 'counter', name); c.props.Name = name; return [c]; },
  },
});
// MemoryStoreDistributedCounter: not in the creator docs; the API dump gives GetAsync() -> int64 and
// IncrementAsync(delta, expiration) -> int64. UNSURE, from those names: a counter that starts at 0; IncrementAsync adds
// delta, keeps the counter for `expiration` seconds (as the other memory stores' items), and returns the new value; an
// expired counter is 0 again.
defineClass('MemoryStoreDistributedCounter', 'Instance', {
  creatable: false,
  methods: {
    GetAsync(self) { const r = self.store.items.get(''); return self.dm.defer(self, [msLive(self.dm, r) ? r.value : 0]); },
    IncrementAsync(self, delta, expiration) {
      const d = Math.trunc(+delta); if (!Number.isFinite(d)) throw new Error('MemoryStoreDistributedCounter:IncrementAsync: delta must be a number');
      const old = self.store.items.get(''), r = { value: (msLive(self.dm, old) ? old.value : 0) + d, expiresAt: msExpiry(self.dm, expiration) };
      self.store.items.set('', r);
      return self.dm.defer(self, [r.value]);
    },
  },
});
defineClass('MemoryStoreQueue', 'Instance', {
  creatable: false,
  methods: {
    AddAsync(self, value, expiration, priority) {
      const v = storeValue(value ?? null); if (v === null) throw new Error('MemoryStoreQueue:AddAsync: value missing or nil');
      const q = self.store; q.queue.push({ value: v, expiresAt: msExpiry(self.dm, expiration), priority: +priority || 0, seq: q.seq++, invisibleUntil: 0, readId: null });
      return self.dm.defer(self, []);
    },
    ReadAsync(self, count, allOrNothing, waitTimeout) {
      const n = Math.floor(+count); if (!(n >= 1 && n <= 100)) throw new Error('MemoryStoreQueue:ReadAsync: count must be from 1 to 100');
      const got = queueRead(self.dm, self.store, n, !!allOrNothing), wait = waitTimeout == null ? -1 : +waitTimeout;
      if (got) return self.dm.defer(self, got);
      if (wait === 0) return self.dm.defer(self, [[], null]);
      const ev = '__memread' + (self.dm.nextAsync = (self.dm.nextAsync || 0) + 1);
      (self.dm.memoryWaits || (self.dm.memoryWaits = [])).push({ inst: self, ev, q: self.store, count: n, all: !!allOrNothing, until: wait < 0 ? Infinity : msNow(self.dm) + wait });
      return new Yield(self, ev);
    },
    RemoveAsync(self, id) { const q = self.store, now = msNow(self.dm); q.queue = q.queue.filter(it => !(it.readId === id && it.invisibleUntil > now)); return self.dm.defer(self, []); },
    GetSizeAsync(self, excludeInvisible) { const q = self.store, now = msNow(self.dm); q.queue = q.queue.filter(it => it.expiresAt > now); return self.dm.defer(self, [q.queue.filter(it => !excludeInvisible || it.invisibleUntil <= now).length]); },
  },
});
const msLiveItems = self => { const now = msNow(self.dm), m = self.store.items; for (const [k, r] of m) if (r.expiresAt <= now) m.delete(k); return m; };
defineClass('MemoryStoreSortedMap', 'Instance', {
  creatable: false,
  methods: {
    GetAsync(self, key) { const r = msLiveItems(self).get(msKey(key)); return self.dm.defer(self, r ? [fromJson(r.value), r.sortKey ?? null] : [null, null]); },
    SetAsync(self, key, value, expiration, sortKey) {
      const k = msKey(key), v = storeValue(value ?? null); if (v === null) throw new Error('MemoryStoreSortedMap:SetAsync: value missing or nil');
      const m = msLiveItems(self), had = m.has(k);
      m.set(k, { key: k, value: v, sortKey: msSortKey(sortKey), expiresAt: msExpiry(self.dm, expiration) });
      return self.dm.defer(self, [had]);
    },
    RemoveAsync(self, key) { msLiveItems(self).delete(msKey(key)); return self.dm.defer(self, []); },
    GetSizeAsync(self) { return self.dm.defer(self, [msLiveItems(self).size]); },
    GetRangeAsync(self, direction, count, lower, upper) {
      const dir = direction instanceof EnumItem ? direction.name : enumName(direction) || direction;
      if (dir !== 'Ascending' && dir !== 'Descending') throw new Error('MemoryStoreSortedMap:GetRangeAsync: direction must be an Enum.SortDirection');
      const n = Math.floor(+count); if (!(n >= 1 && n <= 200)) throw new Error('MemoryStoreSortedMap:GetRangeAsync: count must be from 1 to 200');
      const lo = msBound(lower), hi = msBound(upper);
      const items = [...msLiveItems(self).values()].filter(it => beyondBound(it, lo, 1) && beyondBound(it, hi, -1)).sort(sortCompare);
      if (dir === 'Descending') items.reverse();
      return self.dm.defer(self, [items.slice(0, n).map(it => new LuaTable([['key', it.key], ['value', fromJson(it.value)], ...(it.sortKey != null ? [['sortKey', it.sortKey]] : [])]))]);
    },
    UpdateAsync() { return []; }, // (luau/lib_callbacks.h)
  },
});
defineClass('MemoryStoreHashMap', 'Instance', {
  creatable: false,
  methods: {
    GetAsync(self, key) { const r = msLiveItems(self).get(msKey(key)); return self.dm.defer(self, [r ? fromJson(r.value) : null]); },
    SetAsync(self, key, value, expiration) {
      const k = msKey(key), v = storeValue(value ?? null); if (v === null) throw new Error('MemoryStoreHashMap:SetAsync: value missing or nil');
      const m = msLiveItems(self), had = m.has(k);
      m.set(k, { key: k, value: v, expiresAt: msExpiry(self.dm, expiration) });
      return self.dm.defer(self, [had]);
    },
    RemoveAsync(self, key) { msLiveItems(self).delete(msKey(key)); return self.dm.defer(self, []); },
    ListItemsAsync(self, count) {
      const n = Math.floor(+count); if (!(n >= 1 && n <= 200)) throw new Error('MemoryStoreHashMap:ListItemsAsync: count must be from 1 to 200');
      const items = [...msLiveItems(self).values()].map(it => new LuaTable([['key', it.key], ['value', fromJson(it.value)]]));
      const pg = standardPages(self.dm, items, n, 'MemoryStoreHashMapPages');
      return self.dm.defer(self, [pg]);
    },
    UpdateAsync() { return []; }, // (luau/lib_callbacks.h)
  },
});
// ScriptContext (classes/ScriptContext.yaml): Error(message, stackTrace, script) fires for each error a script doesn't
// catch (the binding's error reporter: host.scriptError). OURS: at most 50 a frame, so a handler that itself errors
// can't flood the page. Coverage isn't measured here (EnableCoverage does nothing; GetCoverageStats, an empty array).
defineClass('ScriptContext', 'Instance', { creatable: false, service: true, methods: { EnableCoverage() { return []; }, GetCoverageStats() { return [[]]; } }, events: ['Error'] });
// UserService (classes/UserService.yaml): GetUserInfosByUserIdsAsync(ids): { Id, Username, DisplayName, HasVerifiedBadge }
// for each id it finds (OURS: the players in this game; nobody else is known here).
defineClass('UserService', 'Instance', {
  creatable: false, service: true,
  methods: {
    GetUserInfosByUserIdsAsync(self, ids) {
      const list = Array.isArray(ids) ? ids : ids instanceof LuaTable ? ids.list() : null;
      if (!list) throw new Error('UserService:GetUserInfosByUserIdsAsync: userIds must be an array');
      return self.dm.defer(self, [list.map(id => playerByUserId(self.dm, id)).filter(Boolean).map(p => new LuaTable([['Id', p.props.UserId], ['Username', p.props.Name], ['DisplayName', p.props.DisplayName || p.props.Name], ['HasVerifiedBadge', !!p.props.HasVerifiedBadge]]))]);
    },
    GetUserFromGlobalUserIdAsync(self, id) { return self.dm.defer(self, [playerByUserId(self.dm, id) ? id : null]); },
  },
});
// VoiceChatService (classes/VoiceChatService.yaml): there's no voice chat here (OURS), so nobody has it on.
defineClass('VoiceChatService', 'Instance', {
  creatable: false, service: true,
  props: { DefaultDistanceAttenuation: ['Enum.VoiceChatDistanceAttenuationType', 'Inverse'], EnableDefaultVoice: ['bool', true], UseAudioApi: ['Enum.AudioApiRollout', 'Automatic'] },
  methods: {
    IsVoiceEnabledForUserIdAsync(self) { return self.dm.defer(self, [false]); },
    GetChatGroupsAsync(self, players) { return self.dm.defer(self, [(Array.isArray(players) ? players : []).map(() => [])]); },
  },
});
// TestService (classes/TestService.yaml): its messages, as the docs give them, in the output's blue (info), yellow
// (warning) and red (error), counted in TestCount, WarnCount and ErrorCount. Fail reports in red as Error does (OURS: no
// debugger to break into). Its test runner (RegisterTest, RegisterSuite, ListTests, ResetTestRegistry, RunTestsAsync,
// and the TestCase, TestSuite, TestResult... objects) is written in Luau (luau/lib_test.h; these stubs are never
// reached). Enabled: "true while playtesting in Studio": every run here is a playtest (OURS).
const testLine = (self, text, level, count) => { if (count) self.props[count] = (self.props[count] || 0) + 1; self.dm.emit(text, level); return []; };
defineClass('TestService', 'Instance', {
  creatable: false, service: true,
  props: { AutoRuns: ['bool', true], Description: ['string', ''], Enabled: ['bool', true], ErrorCount: ['number', 0], ExecuteWithStudioRun: ['bool', false], IsPhysicsEnvironmentalThrottled: ['bool', true], IsSleepAllowed: ['bool', true], NumberOfPlayers: ['number', 0], SimulateSecondsLag: ['number', 0], TestCount: ['number', 0], ThrottlePhysicsToRealtime: ['bool', true], Timeout: ['number', 10], WarnCount: ['number', 0] },
  methods: {
    Check(self, ok, desc) { self.props.TestCount++; return ok ? testLine(self, `Check passed: ${desc}`, 3) : testLine(self, `Check failed: ${desc}`, 2, 'ErrorCount'); },
    Require(self, ok, desc) { self.props.TestCount++; return ok ? testLine(self, `Require passed: ${desc}`, 3) : testLine(self, `Require failed. Test ended: ${desc}`, 2, 'ErrorCount'); },
    Warn(self, ok, desc) { return ok ? testLine(self, `Warning passed: ${desc}`, 3) : testLine(self, `Warning: ${desc}`, 1, 'WarnCount'); },
    Message(self, text) { return testLine(self, `TestService: ${text}`, 3); },
    Checkpoint(self, text) { return testLine(self, `Test checkpoint: ${text}`, 3); },
    Error(self, desc) { return testLine(self, `TestService: ${desc}`, 2, 'ErrorCount'); },
    Fail(self, desc) { return testLine(self, `TestService: ${desc}`, 2, 'ErrorCount'); },
    Done(self) { return testLine(self, 'Testing Done', 3); },
    ScopeTime() { return []; },
    isFeatureEnabled() { return [false]; },
    RegisterTest() { return []; }, RegisterSuite() { return []; }, ListTests() { return [[]]; }, ResetTestRegistry() { return []; }, RunTestsAsync() { return []; },
    __fireRegistryChanged(self) { self.dm.fire(self, 'TestRegistryChanged', []); return []; }, // (lib_test.h, at most once a Heartbeat)
  },
  events: ['TestRegistryChanged'],
});
// MaterialService and MaterialVariant (classes/MaterialService.yaml, MaterialVariant.yaml; defaults from the API dump).
// "MaterialVariant objects only work as descendants of MaterialService". A part draws a variant when its MaterialVariant
// names one whose BaseMaterial is the part's Material, or when MaterialService's <Material>Name ("globally override a
// built-in material") names one; the variant's maps (ColorMap, NormalMap, RoughnessMap, MetalnessMap; Studio's to set:
// PluginSecurity, so scripts can't read or write them here either) tile every StudsPerTile studs (runtime/world.js).
// OURS: a map is loaded when it's a URL or a file of this site (Roblox's own asset ids aren't fetchable here); the part's
// Color tints ColorMap. Get/SetBaseMaterialOverride read and write the <Material>Name; GetMaterialVariant(material,
// name) finds the variant.
const OVERRIDABLE = ['Asphalt', 'Basalt', 'Brick', 'Cardboard', 'Carpet', 'CeramicTiles', 'ClayRoofTiles', 'Cobblestone', 'Concrete', 'CorrodedMetal', 'CrackedLava', 'DiamondPlate', 'Fabric', 'Foil', 'Glacier', 'Granite', 'Grass', 'Ground', 'Ice', 'LeafyGrass', 'Leather', 'Limestone', 'Marble', 'Metal', 'Mud', 'Pavement', 'Pebble', 'Plaster', 'Plastic', 'Rock', 'RoofShingles', 'Rubber', 'Salt', 'Sand', 'Sandstone', 'Slate', 'SmoothPlastic', 'Snow', 'Wood', 'WoodPlanks'];
const materialName = v => { const e = v instanceof EnumItem ? v : enumItem('Material', v); if (!e || e.type !== 'Material') throw new Error('Unable to cast value to Enum.Material'); return e.name; };
/** The MaterialVariant a part draws, or null (runtime/world.js). */
export function variantOf(dm, part) {
  const svc = dm.services.MaterialService; if (!svc) return null;
  const mat = enumName(part.props.Material), own = part.props.MaterialVariant;
  const name = own || (OVERRIDABLE.includes(mat) && svc.props[mat + 'Name'] !== mat ? svc.props[mat + 'Name'] : '');
  return name ? findVariant(svc, mat, name) : null;
}
function findVariant(svc, mat, name) {
  const walk = i => { for (const c of i.children) { if (c.ClassName === 'MaterialVariant' && c.props.Name === name && enumName(c.props.BaseMaterial) === mat) return c; const r = walk(c); if (r) return r; } return null; };
  return walk(svc);
}
defineClass('MaterialService', 'Instance', {
  creatable: false, service: true,
  props: Object.fromEntries(OVERRIDABLE.map(m => [m + 'Name', ['string', m]])),
  methods: {
    GetBaseMaterialOverride(self, material) { const m = materialName(material); return [OVERRIDABLE.includes(m) ? self.props[m + 'Name'] : '']; },
    SetBaseMaterialOverride(self, material, name) { const m = materialName(material); if (!OVERRIDABLE.includes(m)) throw new Error(`SetBaseMaterialOverride: ${m} can't be overridden`); self.dm.set(self, m + 'Name', String(name ?? m) || m); return []; },
    GetMaterialVariant(self, material, name) { return [findVariant(self, materialName(material), String(name ?? ''))]; },
  },
});
// SurfaceAppearance (classes/SurfaceAppearance.yaml): under a MeshPart, its PBR maps draw instead of the mesh's own
// (runtime/world.js meshLook): ColorMap tinted by Color, NormalMap, RoughnessMap, MetalnessMap; with an
// EmissiveMaskContent, a glow of EmissiveTint x EmissiveStrength (OURS: over the whole surface at a quarter, as the mask
// image isn't read). AlphaMode
// Transparency: the ColorMap's alpha is the surface's; the rest draw it opaque (OURS: Overlay and TintMask don't blend
// with the part's Color by the alpha). ResampleMode Pixelated: nearest-pixel sampling.
defineClass('SurfaceAppearance', 'Instance', {
  props: {
    AlphaMode: ['Enum.AlphaMode', 'Overlay'], Color: ['Color3', [1, 1, 1]], ColorMap: ['string', ''], NormalMap: ['string', ''], RoughnessMap: ['string', ''], MetalnessMap: ['string', ''],
    EmissiveMaskContent: ['Content', null], EmissiveStrength: ['number', 1], EmissiveTint: ['Color3', [1, 1, 1]], ResampleMode: ['Enum.ResamplerMode', 'Default'],
    SurfaceSlot: ['number', -1], // (in the API dump, undescribed: kept)
  },
});
defineClass('MaterialVariant', 'Instance', {
  props: {
    AlphaMode: ['Enum.AlphaMode', 'Opaque'], BaseMaterial: ['Enum.Material', 'Plastic'], CustomPhysicalProperties: ['PhysicalProperties', null], EmissiveStrength: ['number', 1], EmissiveTint: ['Color3', [1, 1, 1]],
    MaterialPattern: ['Enum.MaterialPattern', 'Regular'], StudsPerTile: ['number', 10],
    ColorMap: ['string', ''], NormalMap: ['string', ''], RoughnessMap: ['string', ''], MetalnessMap: ['string', ''],
  },
});
// CoreGui: where Roblox's own UI lives (its ScreenGuis are drawn over the player's: runtime/gui.js). The page puts a
// ScreenGui "RobloxGui" in it for the CoreScripts (web/corescripts). OURS: scripts can see it (Roblox keeps it from
// them).
defineClass('CoreGui', 'BasePlayerGui', { creatable: false, service: true, props: { Version: ['number', 1] }, methods: { GetGuiObjectsAtPosition(self, x, y) { return guiObjectsAt(self, x, y, self); } } }); // (Version: OURS, our CoreGui's own count. GetGuiObjectsAtPosition: BasePlayerGui's, as PlayerGui's)
// ---- UI (create.roblox.com/docs/ui; defaults are Instance.new's, from Roblox's
// reflection data: mashup-research/ROBLOX_GUI_2026-10-09.md). Drawn by
// runtime/gui.js. AbsolutePosition/AbsoluteSize are written by its layout pass.
const rgb = (r, g, b) => [r / 255, g / 255, b / 255];
defineClass('GuiBase2d', 'GuiBase', { creatable: false, props: { AbsolutePosition: ['Vector2', [0, 0]], AbsoluteSize: ['Vector2', [0, 0]], AbsoluteRotation: ['number', 0], AutoLocalize: ['bool', true], RootLocalizationTable: ['Instance', null],
  // Gamepad selection: SelectionGroup and SelectionBehavior* steer navigation (runtime/guinav.js). OURS: SelectionChanged never fires.
  SelectionBehaviorDown: ['Enum.SelectionBehavior', 'Escape'], SelectionBehaviorLeft: ['Enum.SelectionBehavior', 'Escape'], SelectionBehaviorRight: ['Enum.SelectionBehavior', 'Escape'], SelectionBehaviorUp: ['Enum.SelectionBehavior', 'Escape'], SelectionGroup: ['bool', false],
}, events: ['SelectionChanged'] }); // (AutoLocalize, RootLocalizationTable: kept; OURS: nothing is translated)
// (GetGuiObjectsAtPosition: its own GuiObjects at a screen point; OURS: a SurfaceGui's, drawn as an image, are never hit.)
// InputSinkEnabled (in the API dump; the docs read here don't describe it): kept.
defineClass('LayerCollector', 'GuiBase2d', { creatable: false, props: { Enabled: ['bool', true], ResetOnSpawn: ['bool', true], ZIndexBehavior: ['Enum.ZIndexBehavior', 'Sibling'], InputSinkEnabled: ['Enum.RolloutState', 'Default'] },
  methods: { GetGuiObjectsAtPosition(self, x, y) { return guiObjectsAt(self, x, y, self); } } });
defineClass('ScreenGui', 'LayerCollector', {
  props: {
    IgnoreGuiInset: ['bool', false], DisplayOrder: ['number', 0],
    // (Kept; OURS: the safe area is the whole screen but the top bar's inset, which IgnoreGuiInset decides.)
    ClipToDeviceSafeArea: ['bool', true], SafeAreaCompatibility: ['Enum.SafeAreaCompatibility', 'FullscreenExtension'], ScreenInsets: ['Enum.ScreenInsets', 'CoreUISafeInsets'],
  },
});
// GuiMain (classes/GuiMain.yaml, deprecated): "the original name of the ScreenGui"; a ScreenGui in all but its name.
defineClass('GuiMain', 'ScreenGui', {});
// BillboardGui (Roblox): a GUI canvas in the 3D world, facing the camera, at its Adornee (or its parent part or
// attachment), drawn by runtime/gui.js. Size's Scale is studs, its Offset pixels. Defaults from the API dump.
defineClass('BillboardGui', 'LayerCollector', {
  props: {
    Active: ['bool', false], Adornee: ['Instance', null], AlwaysOnTop: ['bool', false], Brightness: ['number', 1], ClipsDescendants: ['bool', false],
    CurrentDistance: ['number', 0], DistanceLowerLimit: ['number', 0], DistanceStep: ['number', 0], DistanceUpperLimit: ['number', -1],
    ExtentsOffset: ['Vector3', [0, 0, 0]], ExtentsOffsetWorldSpace: ['Vector3', [0, 0, 0]], LightInfluence: ['number', 0], MaxDistance: ['number', Infinity],
    PlayerToHideFrom: ['Instance', null], Size: ['UDim2', [0, 0, 0, 0]], SizeOffset: ['Vector2', [0, 0]], StudsOffset: ['Vector3', [0, 0, 0]], StudsOffsetWorldSpace: ['Vector3', [0, 0, 0]],
  },
});
// SurfaceGui (Roblox): a GUI canvas drawn on a face of its Adornee (or its parent part), by runtime/gui.js (layout,
// the texture, AlwaysOnTop) and runtime/surfaces.js (the face in the 3D view). Defaults from the API dump (Active:
// the docs, "true by default"; SurfaceGuiBase isn't creatable, so the dump has none). MaxDistance 0: no limit.
defineClass('SurfaceGuiBase', 'LayerCollector', { creatable: false });
defineClass('SurfaceGui', 'SurfaceGuiBase', {
  props: {
    Active: ['bool', true], Adornee: ['Instance', null], Face: ['Enum.NormalId', 'Front'], AlwaysOnTop: ['bool', false], Brightness: ['number', 1],
    CanvasSize: ['Vector2', [800, 600]], ClipsDescendants: ['bool', false], LightInfluence: ['number', 0], MaxDistance: ['number', 0],
    PixelsPerStud: ['number', 50], SizingMode: ['Enum.SurfaceGuiSizingMode', 'FixedSize'], ToolPunchThroughDistance: ['number', 0], ZOffset: ['number', 0],
  },
});
defineClass('GuiObject', 'GuiBase2d', {
  creatable: false,
  props: {
    // InputSink (classes/GuiObject.yaml): None, Activate (presses) or All; "a more granular successor to ... Active"
    // (runtime/gui.js: anything but None takes the pointer, as Active does); GuiButtons default to Activate.
    InputSink: ['Enum.InputSink', 'None'],
    Size: ['UDim2', [0, 0, 0, 0]], Position: ['UDim2', [0, 0, 0, 0]], AnchorPoint: ['Vector2', [0, 0]],
    BackgroundColor3: ['Color3', rgb(163, 162, 165)], BackgroundTransparency: ['number', 0],
    BorderSizePixel: ['number', 1], BorderColor3: ['Color3', rgb(27, 42, 53)],
    Visible: ['bool', true], ZIndex: ['number', 1], Rotation: ['number', 0], LayoutOrder: ['number', 0],
    ClipsDescendants: ['bool', false], Active: ['bool', false], AutomaticSize: ['Enum.AutomaticSize', 'None'], SizeConstraint: ['Enum.SizeConstraint', 'RelativeXY'],
    // BorderMode: where the border lies, outside the box, across its edge or inside (runtime/gui.js). Interactable false: a
    // button takes no clicks and its GuiState is NonInteractable; GuiState (read-only) Idle, Hover, Press (runtime/gui.js).
    BorderMode: ['Enum.BorderMode', 'Outline'], Interactable: ['bool', true], GuiState: ['Enum.GuiState', 'Idle'],
    // Gamepad selection (runtime/guinav.js): Selectable, SelectionOrder, NextSelection*; SelectionGained / SelectionLost. OURS: SelectionImageObject isn't drawn.
    Selectable: ['bool', false], SelectionOrder: ['number', 0], SelectionImageObject: ['Instance', null],
    NextSelectionDown: ['Instance', null], NextSelectionLeft: ['Instance', null], NextSelectionRight: ['Instance', null], NextSelectionUp: ['Instance', null],
  },
  // (runtime/input.js fires them for the GuiObjects under the pointer; buttons' own events: runtime/gui.js.
  // OURS: the touch gestures TouchLongPress, TouchPan, TouchPinch, TouchRotate, TouchSwipe never fire.)
  events: ['MouseEnter', 'MouseLeave', 'MouseMoved', 'MouseWheelForward', 'MouseWheelBackward', 'InputBegan', 'InputChanged', 'InputEnded', 'TouchTap',
    'SelectionGained', 'SelectionLost', 'TouchLongPress', 'TouchPan', 'TouchPinch', 'TouchRotate', 'TouchSwipe'],
  // TweenPosition / TweenSize / TweenSizeAndPosition: written in Luau (luau/lib_callbacks.h: they take a callback).
  methods: { TweenPosition() { return [false]; }, TweenSize() { return [false]; }, TweenSizeAndPosition() { return [false]; } },
});
defineClass('Frame', 'GuiObject', { props: { Style: ['Enum.FrameStyle', 'Custom'] } }); // (Style: kept; OURS: the old Roblox frame looks aren't drawn)
// TextChannelWindow (classes/TextChannelWindow.yaml): a GuiObject that shows a TextChannel's messages (Target; none with
// nil), with an input bar that sends to that channel (runtime/gui.js draws both, in our look; luau/lib_chat.h sends:
// TextChatService.__WindowSubmit). UseDefaultFont (our UI font) or FontFace. ChatWindowConfiguration doesn't apply.
// "Accepted children: UICorner, UIAspectRatioConstraint, UISizeConstraint, and scripts; other child types are
// rejected" (UNSURE: the error's wording). ShowAvatars and IsRendering (read only: while it's drawn) are in the dump
// only (OURS: avatars aren't shown).
defineClass('TextChannelWindow', 'GuiObject', { props: { Target: ['Instance', null], FontFace: ['Font', BUILDER], UseDefaultFont: ['bool', true], ShowAvatars: ['bool', false], IsRendering: ['bool', false] } });
const CHAT_WINDOW_KIDS = new Set(['UICorner', 'UIAspectRatioConstraint', 'UISizeConstraint', 'LocalScript', 'Script', 'ModuleScript']);
// CanvasGroup (classes/CanvasGroup.yaml): its descendants as one flattened layer, GroupColor3 and GroupTransparency applied
// to the result; it "always has ClipsDescendants set to true" (runtime/gui.js).
defineClass('CanvasGroup', 'GuiObject', { props: { GroupColor3: ['Color3', [1, 1, 1]], GroupTransparency: ['number', 0] }, defaults: { ClipsDescendants: true } });
// ViewportFrame (classes/ViewportFrame.yaml): draws the parts inside it (loose, or in a WorldModel there) as CurrentCamera
// sees them, lit by Ambient and a light shining along LightDirection in LightColor, with no shadows (runtime/viewports.js;
// without a CurrentCamera nothing is drawn). The picture, over the background, is multiplied by ImageColor3 and faded by
// ImageTransparency. GuiObjects inside it aren't drawn ("nested GuiObjects aren't supported"). OURS: the light's falloff.
defineClass('ViewportFrame', 'GuiObject', {
  props: { CurrentCamera: ['Instance', null], Ambient: ['Color3', crgb(200, 200, 200)], LightColor: ['Color3', crgb(140, 140, 140)], LightDirection: ['Vector3', [-1, -1, -1]], ImageColor3: ['Color3', [1, 1, 1]], ImageTransparency: ['number', 0] },
});
// ScrollingFrame (classes/ScrollingFrame.yaml; defaults from Roblox's reflection data, rbx-dom v0.745).
// Its children sit on a canvas of AbsoluteCanvasSize (CanvasSize against the frame's size, less a
// scroll bar's gutter where an inset says so; AutomaticCanvasSize grows it to the children), seen
// through a window of AbsoluteWindowSize (the frame less the gutters of the bars on show), moved by
// CanvasPosition. The scroll bar images are Roblox's own textures: a flat stand-in is drawn unless
// an image is given (runtime/gui.js).
defineClass('ScrollingFrame', 'GuiObject', {
  defaults: { ClipsDescendants: true },
  props: {
    AbsoluteCanvasSize: ['Vector2', [0, 0]], AbsoluteWindowSize: ['Vector2', [0, 0]], AutomaticCanvasSize: ['Enum.AutomaticSize', 'None'],
    CanvasPosition: ['Vector2', [0, 0]], CanvasSize: ['UDim2', [0, 0, 2, 0]], ElasticBehavior: ['Enum.ElasticBehavior', 'WhenScrollable'],
    HorizontalScrollBarInset: ['Enum.ScrollBarInset', 'None'], VerticalScrollBarInset: ['Enum.ScrollBarInset', 'None'], VerticalScrollBarPosition: ['Enum.VerticalScrollBarPosition', 'Right'],
    ScrollBarImageColor3: ['Color3', [1, 1, 1]], ScrollBarImageTransparency: ['number', 0], ScrollBarThickness: ['number', 12],
    ScrollingDirection: ['Enum.ScrollingDirection', 'XY'], ScrollingEnabled: ['bool', true],
    TopImage: ['string', 'rbxasset://textures/ui/Scroll/scroll-top.png'], MidImage: ['string', 'rbxasset://textures/ui/Scroll/scroll-middle.png'], BottomImage: ['string', 'rbxasset://textures/ui/Scroll/scroll-bottom.png'],
  },
  // GetScrollVelocity: the fling a released touch drag left it, in canvas offset a second (runtime/gui.js, dm.hooks
  // scrollVelocity); ResetScrollVelocity stops it.
  methods: {
    GetScrollVelocity(self) { const v = self.dm.hooks.scrollVelocity ? self.dm.hooks.scrollVelocity(self) : null; return [new V2(v ? v[0] : 0, v ? v[1] : 0)]; },
    ResetScrollVelocity(self) { if (self.dm.hooks.resetScrollVelocity) self.dm.hooks.resetScrollVelocity(self); return []; },
  },
});
const TEXT = {
  Text: ['string', 'Label'], TextColor3: ['Color3', rgb(27, 42, 53)], TextSize: ['number', 8], Font: ['Enum.Font', 'Legacy'],
  TextScaled: ['bool', false], TextWrapped: ['bool', false], TextXAlignment: ['Enum.TextXAlignment', 'Center'], TextYAlignment: ['Enum.TextYAlignment', 'Center'],
  TextTransparency: ['number', 0], TextStrokeTransparency: ['number', 1], TextStrokeColor3: ['Color3', [0, 0, 0]], RichText: ['bool', false],
  LineHeight: ['number', 1], TextTruncate: ['Enum.TextTruncate', 'None'], TextBounds: ['Vector2', [0, 0]], // (TextBounds: runtime/gui.js measures it)
  // ContentText (read-only): Text as drawn (rich text tags gone). TextFits (read-only): TextBounds within the box (runtime/gui.js).
  // MaxVisibleGraphemes: only the first that many show, laid out as if all did (-1: all). TextDirection: kept.
  // OpenTypeFeatures: drawn (runtime/gui.js, CSS font-feature-settings); OpenTypeFeaturesError says why not (openType).
  ContentText: ['string', 'Label'], TextFits: ['bool', false], MaxVisibleGraphemes: ['number', -1], TextDirection: ['Enum.TextDirection', 'Auto'], OpenTypeFeatures: ['string', ''], OpenTypeFeaturesError: ['string', ''],
  // FontFace and Font are one setting seen two ways (Roblox keeps them in step: DataModel.set).
  FontFace: ['Font', ['rbxasset://fonts/families/LegacyArial.json', 'Regular', 'Normal']],
  // FontSize (deprecated, still used: Roblox's own CoreScripts): a view of TextSize, Size8 to Size96 (DataModel.set; read:
  // the one nearest TextSize, OURS). TextWrap: TextWrapped's deprecated name (aliases below).
  FontSize: ['Enum.FontSize', 'Size8'],
};
const TEXT_ALIASES = { TextWrap: 'TextWrapped' };
// ImageRectOffset / ImageRectSize: the part of the image shown, in its pixels (either size 0: all of it); ResampleMode
// Pixelated keeps a scaled image's pixels sharp; IsLoaded (read-only) once the image has loaded (runtime/gui.js).
// TileSize: Tile's size. SliceCenter / SliceScale: ScaleType Slice's centre (in the image's pixels) and how big its edges
// draw (runtime/gui.js; OURS: a slice inside an ImageRect, or under a UIGradient, is stretched instead).
const IMAGE = {
  Image: ['string', ''], ImageColor3: ['Color3', [1, 1, 1]], ImageTransparency: ['number', 0], ScaleType: ['Enum.ScaleType', 'Stretch'],
  ImageRectOffset: ['Vector2', [0, 0]], ImageRectSize: ['Vector2', [0, 0]], ResampleMode: ['Enum.ResamplerMode', 'Default'], IsLoaded: ['bool', false],
  TileSize: ['UDim2', [1, 0, 1, 0]], SliceScale: ['number', 1], SliceCenter: ['Rect', [0, 0, 0, 0]],
};
defineClass('GuiLabel', 'GuiObject', { creatable: false });
defineClass('TextLabel', 'GuiLabel', { props: { ...TEXT }, aliases: TEXT_ALIASES });
defineClass('ImageLabel', 'GuiLabel', { props: { ...IMAGE } });
// InputActionLabel (classes/InputActionLabel.yaml; defaults robloxapi.github.io's; FontFace a TextLabel's, UNSURE): shows
// its InputAction's preferred binding for the player's device (preferredBindingOf, as InputAction.PreferredBinding), in
// the docs' order: the binding's DisplayImage; platform key images (none here: GetImageForKeyCode gives none); its
// DisplayName; the keys' names, modifiers first, joined " + " ("Ctrl + Shift + Space": so Ctrl, Shift and Space by those
// names; the rest as GetStringForKeyCode gives them, OURS); with no action or binding, a placeholder icon (ours,
// runtime/gui.js). ResolvedText (text modes) and ResolvedImageContent (image modes) say what it shows (read-only).
// OURS: a directional binding with no KeyCode shows its keys Up, Left, Down, Right (Forward, Backward) joined " / "; a
// Touch binding (a UIButton) shows the placeholder.
defineClass('InputActionLabel', 'GuiObject', {
  props: { FontFace: TEXT.FontFace, ImageColor3: ['Color3', [1, 1, 1]], ImageTransparency: ['number', 0], InputAction: ['Instance', null], ResolvedImageContent: ['Content', null], ResolvedText: ['string', ''],
    TextColor3: ['Color3', [27 / 255, 42 / 255, 53 / 255]], TextSize: ['number', 8], TextTransparency: ['number', 0], TextWrapped: ['bool', false], TextXAlignment: ['Enum.TextXAlignment', 'Center'], TextYAlignment: ['Enum.TextYAlignment', 'Center'] },
});
const LABEL_KEYS = { LeftControl: 'Ctrl', RightControl: 'Ctrl', LeftShift: 'Shift', RightShift: 'Shift', Space: 'Space' };
const isPadKey = k => /^(Button|DPad|Thumbstick)/.test(k || '');
/** An InputAction's binding for UserInputService.PreferredInput's device: the first that fits (a gamepad's KeyCodes for
 *  Gamepad, a UIButton for Touch, keys for KeyboardAndMouse), or null (web/inputactions.js keeps PreferredBinding so). */
export function preferredBindingOf(dm, a) {
  const uis = dm.services.UserInputService, dev = enumName(uis && uis.props.PreferredInput) || 'KeyboardAndMouse';
  const fits = b => {
    const P = b.props, kc = enumName(P.KeyCode);
    if (dev === 'Touch') return !!P.UIButton;
    if (dev === 'Gamepad' || dev === 'MicroGamepad') return isPadKey(kc) || ['Up', 'Down', 'Left', 'Right'].some(k => isPadKey(enumName(P[k])));
    return !P.UIButton && !isPadKey(kc) && (kc !== 'None' || ['Up', 'Down', 'Left', 'Right', 'Forward', 'Backward'].some(k => enumName(P[k]) && enumName(P[k]) !== 'None' && !isPadKey(enumName(P[k]))));
  };
  return a.children.find(b => b.ClassName === 'InputBinding' && fits(b)) || null;
}
/** What an InputActionLabel shows: { mode: 'image', url, content } | { mode: 'text', text } | { mode: 'placeholder' }. */
export function resolveActionLabel(label) {
  const a = label.props.InputAction;
  if (!(a instanceof Instance) || a.destroyed || a.ClassName !== 'InputAction') return { mode: 'placeholder' };
  const b = preferredBindingOf(label.dm, a);
  if (!b) return { mode: 'placeholder' };
  const P = b.props, img = P.DisplayImage;
  const url = img instanceof ContentV ? (img.kind === 'Uri' ? img.uri : '') : typeof img === 'string' ? img : '';
  if (url) return { mode: 'image', url, content: img instanceof ContentV ? img : ContentV.fromString(url) };
  if (P.DisplayName) return { mode: 'text', text: P.DisplayName };
  const has = k => { const v = enumName(P[k]); return v && v !== 'None' && v !== 'Unknown' ? v : null; };
  const name = k => LABEL_KEYS[k] || keyString(k, false);
  let text = '';
  if (has('KeyCode')) text = ['PrimaryModifier', 'SecondaryModifier', 'KeyCode'].map(has).filter(Boolean).map(name).join(' + ');
  else text = ['Up', 'Left', 'Down', 'Right', 'Forward', 'Backward'].map(has).filter(Boolean).map(name).join(' / ');
  return text ? { mode: 'text', text } : { mode: 'placeholder' };
}
// VideoFrame (classes/VideoFrame.yaml): a frame showing a video, by URL (a path in the game, https, data: or blob:;
// Roblox's ids aren't fetched), played on the page (runtime/videoframes.js). Playing (or Play / Pause) starts and pauses
// it from TimePosition, firing Played and Paused; at the end it stops and fires Ended, or with Looped starts again and
// fires DidLoop. IsLoaded, TimeLength and Resolution once it has loaded (Loaded fires). Volume 0 to 10 (OURS: as
// Sound's, at most full volume). OURS: its sound is "global" everywhere (no 3D sound under a SurfaceGui: RollOff* kept).
defineClass('VideoFrame', 'GuiObject', {
  props: {
    Video: ['string', ''], Playing: ['bool', false], Looped: ['bool', false], TimePosition: ['number', 0], TimeLength: ['number', 0], IsLoaded: ['bool', false],
    Resolution: ['Vector2', [0, 0]], Volume: ['number', 1], RollOffMaxDistance: ['number', 10000], RollOffMinDistance: ['number', 1], RollOffMode: ['Enum.RollOffMode', 'Inverse'],
  },
  methods: {
    Play(self) { self.dm.set(self, 'Playing', true); return []; },
    Pause(self) { self.dm.set(self, 'Playing', false); return []; },
  },
  events: ['DidLoop', 'Ended', 'Loaded', 'Paused', 'Played'],
});
// Buttons: Active by default; Activated fires on a press and release inside (only while Active).
// The right button: MouseButton2Down / Up, and MouseButton2Click and SecondaryActivated(input) for a press and release
// inside (OURS: a touch's long press isn't one). Modal, Selected, Style, the haptic effects: kept.
defineClass('GuiButton', 'GuiObject', {
  creatable: false, defaults: { Selectable: true, InputSink: 'Activate' },
  props: { AutoButtonColor: ['bool', true], Active: ['bool', true], Modal: ['bool', false], Selected: ['bool', false], Style: ['Enum.ButtonStyle', 'Custom'], HoverHapticEffect: ['Instance', null], PressHapticEffect: ['Instance', null] },
  events: ['Activated', 'MouseButton1Click', 'MouseButton1Down', 'MouseButton1Up', 'MouseButton2Click', 'MouseButton2Down', 'MouseButton2Up', 'SecondaryActivated'],
});
defineClass('TextButton', 'GuiButton', { props: { ...TEXT, Text: ['string', 'Button'], ContentText: ['string', 'Button'] }, aliases: TEXT_ALIASES });
defineClass('ImageButton', 'GuiButton', { props: { ...IMAGE, HoverImage: ['string', ''], PressedImage: ['string', ''] } }); // (shown while hovered, pressed)
// TextBox (classes/TextBox.yaml; defaults from rbx-dom v0.745): a tap or click focuses it (one at a
// time), CaptureFocus too; while focused the player types into Text (Changed fires per keystroke) and
// the game's keys stay out; Enter (not MultiLine, where it starts a new line) or ReleaseFocus(true)
// submits, clicking elsewhere or ReleaseFocus() doesn't. Focused, then FocusLost(enterPressed, input)
// (the InputObject of the input that let go of it, Enter's key or the press elsewhere; nil for ReleaseFocus). ClearTextOnFocus empties Text on focus;
// TextEditable false keeps it as it is; an empty Text shows PlaceholderText in PlaceholderColor3.
defineClass('TextBox', 'GuiObject', {
  aliases: TEXT_ALIASES,
  defaults: { Active: true, Selectable: true },
  props: {
    ...TEXT, Text: ['string', 'TextBox'], ContentText: ['string', 'TextBox'], CursorPosition: ['number', 1], SelectionStart: ['number', -1], ClearTextOnFocus: ['bool', true], MultiLine: ['bool', false], TextEditable: ['bool', true],
    PlaceholderText: ['string', ''], PlaceholderColor3: ['Color3', [0.5, 0.5, 0.5]], ShowNativeInput: ['bool', true],
  },
  methods: {
    CaptureFocus(self) { self.dm.focusTextBox(self); return []; },
    ReleaseFocus(self, submitted) { self.dm.releaseTextBox(self, !!submitted); return []; },
    IsFocused(self) { return [self.dm.focusedTextBox === self]; },
  },
  events: ['Focused', 'FocusLost', 'ReturnPressedFromOnScreenKeyboard'],
});
// Path2D (classes/Path2D.yaml, datatypes/Path2DControlPoint.yaml): a 2D spline under a GuiObject, drawn by runtime/gui.js
// in its parent's box. Its control points ride on inst.path2d as [Position, LeftTangent, RightTangent] UDim2s (saved:
// placefile.js; Roblox keeps them in PropertiesSerialize). Luau's methods and the datatype are luau/lib_callbacks.h and
// lib_raycast.h, over the __studioPath2D... calls here. UNSURE (the docs don't say): a tangent is an offset from its
// point, the segment from point i to i + 1 a cubic Bézier through i's RightTangent and i + 1's LeftTangent; t runs
// evenly over the segments; the tangent is a unit vector in pixels; GetBoundingRect is in the parent's pixels.
defineClass('Path2D', 'GuiBase', {
  props: { Closed: ['bool', false], Color3: ['Color3', [0, 0, 0]], SelectedControlPoint: ['number', 1], Thickness: ['number', 1], Transparency: ['number', 0], Visible: ['bool', true], ZIndex: ['number', 1] },
  methods: {
    ...Object.fromEntries(['GetBoundingRect', 'GetControlPoint', 'GetControlPoints', 'GetLength', 'GetMaxControlPoints', 'GetPositionOnCurve', 'GetPositionOnCurveArcLength', 'GetTangentOnCurve', 'GetTangentOnCurveArcLength', 'InsertControlPoint', 'RemoveControlPoint', 'SetControlPoints', 'UpdateControlPoint'].map(n => [n, () => []])),
    __studioPath2DPoints(self) { return [(self.path2d || []).map(cp => cp.slice())]; },
    __studioPath2DSetPoints(self, pts) {
      const arr = v => v instanceof LuaTable ? v.list() : Array.isArray(v) ? v : []; // (a Luau table arrives as a LuaTable)
      self.path2d = arr(pts).map(cp => { const a = arr(cp); return [0, 1, 2].map(i => a[i] instanceof UDim2 ? a[i] : new UDim2()); });
      const n = self.path2d.length, sel = Math.min(Math.max(1, Math.trunc(self.props.SelectedControlPoint) || 1), Math.max(1, n));
      if (sel !== self.props.SelectedControlPoint) self.dm.set(self, 'SelectedControlPoint', sel);
      self.dm.notify(self, 'ControlPoints'); self.dm.fire(self, 'ControlPointChanged', []);
      return [];
    },
    __studioPath2DCurve(self, what, t) { return [path2dCurve(self, what, +t || 0)]; },
  },
  events: ['ControlPointChanged'],
});
// The spline's segments in UDim2 parts [xs, xo, ys, yo] (Bézier is linear, so each part follows its own curve) and the
// parent's size in pixels, to measure it.
export function path2dSegments(inst) {
  const pts = inst.path2d || [], par = inst.parent, S = par && par.props.AbsoluteSize, W = S ? S.x : 0, H = S ? S.y : 0;
  const c = u => [u.xs, u.xo, u.ys, u.yo], add = (a, b) => a.map((v, i) => v + b[i]), segs = [];
  const n = pts.length, count = n < 2 ? 0 : inst.props.Closed && n >= 3 ? n : n - 1;
  for (let i = 0; i < count; i++) { const a = pts[i], b = pts[(i + 1) % n]; segs.push([c(a[0]), add(c(a[0]), c(a[2])), add(c(b[0]), c(b[1])), c(b[0])]); }
  return { segs, W, H };
}
const bez = (s, u) => { const v = 1 - u; return s[0].map((_, k) => v * v * v * s[0][k] + 3 * v * v * u * s[1][k] + 3 * v * u * u * s[2][k] + u * u * u * s[3][k]); };
const bezD = (s, u) => { const v = 1 - u; return s[0].map((_, k) => 3 * v * v * (s[1][k] - s[0][k]) + 6 * v * u * (s[2][k] - s[1][k]) + 3 * u * u * (s[3][k] - s[2][k])); };
export function path2dCurve(inst, what, t) {
  if (inst.dm.hooks.layoutNow) inst.dm.hooks.layoutNow();
  const { segs, W, H } = path2dSegments(inst), px = q => [q[0] * W + q[1], q[2] * H + q[3]];
  const at = (tt) => { const n = segs.length, x = Math.min(Math.max(tt, 0), 1) * n, i = Math.min(n - 1, Math.floor(x)); return [segs[i], x - i]; };
  // Arc length: each segment measured in 32 steps; t of the whole length to a segment and its parameter.
  const table = () => { const out = []; let L = 0; for (const s of segs) for (let k = 0; k <= 32; k++) { const p = px(bez(s, k / 32)); if (out.length && k > 0) L += Math.hypot(p[0] - out[out.length - 1].p[0], p[1] - out[out.length - 1].p[1]); out.push({ s, u: k / 32, L, p }); } return out; };
  const byLength = tt => { const T = table(), want = Math.min(Math.max(tt, 0), 1) * T[T.length - 1].L; let j = T.findIndex(e => e.L >= want); if (j <= 0) return [T[0].s, T[0].u]; const a = T[j - 1], b = T[j]; if (a.s !== b.s) return [b.s, b.u]; const f = b.L > a.L ? (want - a.L) / (b.L - a.L) : 0; return [a.s, a.u + (b.u - a.u) * f]; };
  const udim = q => new UDim2(q[0], Math.round(q[1]), q[2], Math.round(q[3]));
  const tan = ([s, u]) => { const d = px(bezD(s, u)), l = Math.hypot(d[0], d[1]); return l > 1e-9 ? new V2(d[0] / l, d[1] / l) : new V2(); };
  if (what === 'pos') return udim(bez(...at(t)));
  if (what === 'posArc') return udim(bez(...byLength(t)));
  if (what === 'tan') return tan(at(t));
  if (what === 'tanArc') return tan(byLength(t));
  if (what === 'length') { const T = table(); return T.length ? T[T.length - 1].L : 0; }
  if (what === 'rect') { const T = table(); if (!T.length) return new Rect(); const xs = T.map(e => e.p[0]), ys = T.map(e => e.p[1]); return new Rect(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)); }
  return null;
}
// Modifiers: children of a GuiObject that change how it's drawn or laid out.
defineClass('UIComponent', 'UIBase', { creatable: false });
// UIBlur (classes/UIBlur.yaml): blurs what is behind its parent GuiObject (not its children), the blur multiplied by Color
// at 1 - Transparency (runtime/gui.js: a backdrop filter). Strength: Light, Medium or Heavy (OURS: 6, 12 and 24 pixels).
defineClass('UIBlur', 'UIComponent', { props: { Color: ['Color3', [1, 1, 1]], Enabled: ['bool', true], Strength: ['Enum.UIBlurStrength', 'Heavy'], Transparency: ['number', 0] } });
defineClass('UIConstraint', 'UIComponent', { creatable: false });
// UICorner (classes/UICorner.yaml): each corner's radius; CornerRadius "sets all four ... and reads from TopLeftRadius"
// (DataModel.set, readout; not saved: placefile.js).
// UIDragDetector (classes/UIDragDetector.yaml): makes its parent GuiObject draggable; runtime/uidragdetectors.js does the
// dragging. SetDragStyleFunction and AddConstraintFunction are written in Luau (luau/lib_callbacks.h): with either set, a
// drag's proposed motion goes there (__DragProposal) and comes back through __ApplyDrag.
defineClass('UIDragDetector', 'UIComponent', {
  props: {
    ActivatedCursorIcon: ['string', ''], ActivatedCursorIconContent: ['Content', null], BoundingBehavior: ['Enum.UIDragDetectorBoundingBehavior', 'Automatic'], BoundingUI: ['Instance', null],
    CursorIcon: ['string', ''], CursorIconContent: ['Content', null], DragAxis: ['Vector2', [1, 0]], DragRelativity: ['Enum.UIDragDetectorDragRelativity', 'Absolute'], DragRotation: ['number', 0],
    DragSpace: ['Enum.UIDragDetectorDragSpace', 'Parent'], DragStyle: ['Enum.UIDragDetectorDragStyle', 'TranslatePlane'], DragUDim2: ['UDim2', [0, 0, 0, 0]], Enabled: ['bool', true],
    MaxDragAngle: ['number', 0], MaxDragTranslation: ['UDim2', [0, 0, 0, 0]], MinDragAngle: ['number', 0], MinDragTranslation: ['UDim2', [0, 0, 0, 0]], ReferenceUIInstance: ['Instance', null],
    ResponseStyle: ['Enum.UIDragDetectorResponseStyle', 'Offset'], SelectionModeDragSpeed: ['UDim2', [0, 300, 0, 300]], SelectionModeRotateSpeed: ['number', 90], UIDragSpeedAxisMapping: ['Enum.UIDragSpeedAxisMapping', 'XY'],
  },
  methods: {
    // The reference element's Position and Rotation: ReferenceUIInstance's, else the dragged object's parent GuiObject's,
    // else the dragged object's.
    GetReferencePosition(self) { const r = uiDragReference(self); return [r ? r.props.Position : new UDim2()]; },
    GetReferenceRotation(self) { const r = uiDragReference(self); return [r ? +r.props.Rotation || 0 : 0]; },
    SetDragStyleFunction() { return []; }, AddConstraintFunction() { return [null]; }, // (stubs: luau/lib_callbacks.h)
    __SetScripted(self, on) { self.scripted = !!on; return []; }, // (a style or constraint function is set: proposals go to Luau)
    __ApplyDrag(self, pos, rot, rel, space) { if (self.dm.hooks.uiDrag) self.dm.hooks.uiDrag.apply(self, pos, rot, enumName(rel), enumName(space)); return []; },
  },
  events: ['DragStart', 'DragContinue', 'DragEnd', '__DragProposal', '__ConstraintSlot'],
});
export function uiDragReference(d) {
  const ref = d.props.ReferenceUIInstance, obj = d.parent;
  if (ref instanceof Instance) return ref;
  if (obj && obj.parent && isA(obj.parent.ClassName, 'GuiObject')) return obj.parent;
  return obj && isA(obj.ClassName, 'GuiObject') ? obj : null;
}
// UIShadow (classes/UIShadow.yaml): a shadow for its parent GuiObject, drawn by runtime/gui.js.
defineClass('UIShadow', 'UIComponent', { props: { BlurRadius: ['UDim', [0, 0]], Color: ['Color3', [0, 0, 0]], Enabled: ['bool', true], Inset: ['bool', false], Mode: ['Enum.ApplyShadowMode', 'Shape'], Offset: ['UDim2', [0, 0, 0, 0]], ShowBehindParent: ['bool', true], Spread: ['UDim2', [0, 0, 0, 0]], Transparency: ['number', 0], ZIndex: ['number', -1] } });
defineClass('UICorner', 'UIComponent', { props: { CornerRadius: ['UDim', [0, 8]], TopLeftRadius: ['UDim', [0, 8]], TopRightRadius: ['UDim', [0, 8]], BottomRightRadius: ['UDim', [0, 8]], BottomLeftRadius: ['UDim', [0, 8]] } });
// UIStroke (classes/UIStroke.yaml; runtime/gui.js): a border stroke Outer (default), Center or Inner on its parent's edge
// (BorderStrokePosition), moved out by BorderOffset (against the parent's smaller side); Thickness in pixels, or with
// ScaledSize against the parent's smaller side (text: its font size). LineJoinMode and ZIndex: kept (OURS: a square
// box's stroke corners are mitred whatever the mode, and several strokes draw in child order).
defineClass('UIStroke', 'UIComponent', { props: { Thickness: ['number', 1], Color: ['Color3', [0, 0, 0]], Transparency: ['number', 0], ApplyStrokeMode: ['Enum.ApplyStrokeMode', 'Contextual'], Enabled: ['bool', true],
  BorderOffset: ['UDim', [0, 0]], BorderStrokePosition: ['Enum.BorderStrokePosition', 'Outer'], LineJoinMode: ['Enum.LineJoinMode', 'Round'], StrokeSizingMode: ['Enum.StrokeSizingMode', 'FixedSize'], ZIndex: ['number', 1] } });
defineClass('UIPadding', 'UIComponent', { props: { PaddingTop: ['UDim', [0, 0]], PaddingBottom: ['UDim', [0, 0]], PaddingLeft: ['UDim', [0, 0]], PaddingRight: ['UDim', [0, 0]] } });
// Layouts (UIGridStyleLayout): AbsoluteContentSize is the space the laid-out children take, padding
// between them included, written by the layout pass (and brought up to date when a script reads it).
defineClass('UILayout', 'UIComponent', { creatable: false });
defineClass('UIGridStyleLayout', 'UILayout', { creatable: false, props: { AbsoluteContentSize: ['Vector2', [0, 0]] } });
// UIListLayout's flex (classes/UIListLayout.yaml, UIFlexItem.yaml, docs ui/list-flex-layouts.md): Wraps, HorizontalFlex /
// VerticalFlex, ItemLineAlignment, and a UIFlexItem in a sibling to flex that one (runtime/gui.js lays them out).
defineClass('UIListLayout', 'UIGridStyleLayout', { props: { FillDirection: ['Enum.FillDirection', 'Vertical'], HorizontalAlignment: ['Enum.HorizontalAlignment', 'Left'], VerticalAlignment: ['Enum.VerticalAlignment', 'Top'], SortOrder: ['Enum.SortOrder', 'Name'], Padding: ['UDim', [0, 0]] , Wraps: ['bool', false], HorizontalFlex: ['Enum.UIFlexAlignment', 'None'], VerticalFlex: ['Enum.UIFlexAlignment', 'None'], ItemLineAlignment: ['Enum.ItemLineAlignment', 'Automatic'] } });
defineClass('UIFlexItem', 'UIComponent', { props: { FlexMode: ['Enum.UIFlexMode', 'None'], GrowRatio: ['number', 0], ShrinkRatio: ['number', 0], ItemLineAlignment: ['Enum.ItemLineAlignment', 'Automatic'] } });
// UIPageLayout (classes/UIPageLayout.yaml; defaults from the API dump and rbx-dom): its visible GuiObject siblings are
// pages side by side along FillDirection, Padding apart, the CurrentPage aligned in the parent (runtime/gui.js). Next,
// Previous, JumpTo and JumpToIndex set CurrentPage ("the target of an in-progress animation"); Circular wraps, and an
// animated move then goes the short way round (pageStep, the way to go); PageEnter, PageLeave and Stopped are fired by
// the layout pass.
export function pagesOf(layout) {
  const p = layout.parent;
  if (!p) return [];
  const items = p.children.filter(c => isA(c.ClassName, 'GuiObject') && c.props.Visible);
  const byName = (a, b) => a.props.Name < b.props.Name ? -1 : a.props.Name > b.props.Name ? 1 : 0;
  return items.sort(enumName(layout.props.SortOrder) === 'LayoutOrder' ? (a, b) => a.props.LayoutOrder - b.props.LayoutOrder : byName);
}
function turnPage(self, page, step) {
  if (self.props.CurrentPage === page) return;
  self.props.CurrentPage = page; self.pageStep = step;
  self.dm.notify(self, 'CurrentPage'); self.dm.fire(self, 'Changed', ['CurrentPage']);
}
const currentIndex = (self, pages) => Math.max(0, pages.indexOf(self.props.CurrentPage));
defineClass('UIPageLayout', 'UIGridStyleLayout', {
  props: {
    FillDirection: ['Enum.FillDirection', 'Horizontal'], HorizontalAlignment: ['Enum.HorizontalAlignment', 'Center'], VerticalAlignment: ['Enum.VerticalAlignment', 'Center'], SortOrder: ['Enum.SortOrder', 'Name'],
    Animated: ['bool', true], Circular: ['bool', false], CurrentPage: ['Instance', null], EasingDirection: ['Enum.EasingDirection', 'Out'], EasingStyle: ['Enum.EasingStyle', 'Back'],
    GamepadInputEnabled: ['bool', true], Padding: ['UDim', [0, 0]], ScrollWheelInputEnabled: ['bool', true], TouchInputEnabled: ['bool', true], TweenTime: ['number', 1],
  },
  methods: {
    JumpTo(self, page) {
      const pages = pagesOf(self);
      if (!(page instanceof Instance) || !pages.includes(page)) throw new Error('JumpTo: page must be a visible GuiObject sibling of the UIPageLayout');
      turnPage(self, page, 0); return [];
    },
    JumpToIndex(self, i) { const pages = pagesOf(self), n = pages.length; if (!n) return []; const k = ((Math.floor(+i || 0) % n) + n) % n; turnPage(self, pages[k], 0); return []; },
    Next(self) { const pages = pagesOf(self), n = pages.length, i = currentIndex(self, pages); if (!n) return []; if (i + 1 < n) turnPage(self, pages[i + 1], 1); else if (self.props.Circular) turnPage(self, pages[0], 1); return []; },
    Previous(self) { const pages = pagesOf(self), n = pages.length, i = currentIndex(self, pages); if (!n) return []; if (i > 0) turnPage(self, pages[i - 1], -1); else if (self.props.Circular) turnPage(self, pages[n - 1], -1); return []; },
  },
  events: ['PageEnter', 'PageLeave', 'Stopped'],
});
// UIGridLayout (classes/UIGridLayout.yaml; defaults from rbx-dom v0.745): equal cells of CellSize, CellPadding
// apart, filling lines along FillDirection (as many as fit, at most FillDirectionMaxCells when that is
// above 0) from StartCorner; the block of cells aligned in the parent. A child's own Size is replaced
// by the cell's, unless a constraint of its own sizes it. AbsoluteCellCount and AbsoluteCellSize are
// written by the layout pass (runtime/gui.js).
// UITableLayout (classes/UITableLayout.yaml): its siblings are the table's rows (MajorAxis ColumnMajor: columns), their
// GuiObject children its cells (runtime/gui.js tableLayout). Defaults: the API dump's types (OURS: no fill, RowMajor, no
// padding, the grid layouts' alignments and SortOrder).
defineClass('UITableLayout', 'UIGridStyleLayout', { props: { FillEmptySpaceColumns: ['bool', false], FillEmptySpaceRows: ['bool', false], MajorAxis: ['Enum.TableMajorAxis', 'RowMajor'], Padding: ['UDim2', [0, 0, 0, 0]],
  FillDirection: ['Enum.FillDirection', 'Vertical'], HorizontalAlignment: ['Enum.HorizontalAlignment', 'Left'], VerticalAlignment: ['Enum.VerticalAlignment', 'Top'], SortOrder: ['Enum.SortOrder', 'Name'] } });
defineClass('UIGridLayout', 'UIGridStyleLayout', { props: {
  CellPadding: ['UDim2', [0, 5, 0, 5]], CellSize: ['UDim2', [0, 100, 0, 100]], FillDirection: ['Enum.FillDirection', 'Horizontal'], FillDirectionMaxCells: ['number', 0],
  HorizontalAlignment: ['Enum.HorizontalAlignment', 'Left'], VerticalAlignment: ['Enum.VerticalAlignment', 'Top'], SortOrder: ['Enum.SortOrder', 'Name'],
  StartCorner: ['Enum.StartCorner', 'TopLeft'], AbsoluteCellCount: ['Vector2', [0, 0]], AbsoluteCellSize: ['Vector2', [100, 100]],
} });
// UIGradient (classes/UIGradient.yaml; defaults from rbx-dom v0.745): blends a colour and a transparency
// gradient into its parent's own drawing (its background, text and image; not its children), along
// Rotation (clockwise degrees from left to right), moved by Offset (in shares of the parent's size).
// Drawn by runtime/gui.js. Type (Linear, Radial, Elliptical, Conical), Scale (the sequence's extent) and TileMode (Clamp,
// Repeat, Mirror) from classes/UIGradient.yaml and enums/GradientType.yaml (defaults: rbx-dom).
defineClass('UIGradient', 'UIComponent', { props: {
  Color: ['ColorSequence', '0 1 1 1 0 1 1 1 1 0 '], Transparency: ['NumberSequence', '0 0 0 1 0 0 '], Offset: ['Vector2', [0, 0]], Rotation: ['number', 0], Enabled: ['bool', true],
  Type: ['Enum.GradientType', 'Linear'], Scale: ['number', 1], TileMode: ['Enum.GradientTileMode', 'Clamp'],
} });
defineClass('UIAspectRatioConstraint', 'UIConstraint', { props: { AspectRatio: ['number', 1], AspectType: ['Enum.AspectType', 'FitWithinMaxSize'], DominantAxis: ['Enum.DominantAxis', 'Width'] } });
// UIScale (classes/UIScale.yaml): multiplies its parent's AbsoluteSize, and everything inside it, by
// Scale. UISizeConstraint (classes/UISizeConstraint.yaml): keeps its parent between MinSize and MaxSize
// pixels, over any size a layout gives it. Both drawn by runtime/gui.js.
defineClass('UIScale', 'UIComponent', { props: { Scale: ['number', 1] } });
defineClass('UISizeConstraint', 'UIConstraint', { props: { MinSize: ['Vector2', [0, 0]], MaxSize: ['Vector2', [Infinity, Infinity]] } });
defineClass('UITextSizeConstraint', 'UIConstraint', { props: { MinTextSize: ['number', 1], MaxTextSize: ['number', 100] } });

// Per-player containers, and StarterPlayer's two script folders.
// GetGuiObjectsAtPosition(x, y) (BasePlayerGui, LayerCollector): the GuiObjects at that screen point (below the inset),
// topmost first (runtime/gui.js hit-tests the drawn GUI; without a page, none). A PlayerGui gives its own, StarterGui the
// local player's (OURS), a ScreenGui its own.
function guiObjectsAt(self, x, y, within) {
  if (typeof x !== 'number' || typeof y !== 'number') throw new Error('Argument 1 missing or nil');
  return [self.dm.hooks.guiObjectsAt ? self.dm.hooks.guiObjectsAt(x, y, within) : []];
}
// ScreenOrientation (the one asked for; a new player's is StarterGui's) and CurrentScreenOrientation (the one shown):
// runtime/orientation.js.
defineClass('PlayerGui', 'BasePlayerGui', { creatable: false, props: { ScreenOrientation: ['Enum.ScreenOrientation', 'LandscapeSensor'], CurrentScreenOrientation: ['Enum.ScreenOrientation', 'LandscapeRight'] }, methods: { GetGuiObjectsAtPosition(self, x, y) { return guiObjectsAt(self, x, y, self); } } });
defineClass('Backpack', 'Instance', {}); // (Instance.new makes one, as Roblox's API dump allows)
for (const name of ['PlayerScripts', 'StarterPlayerScripts', 'StarterCharacterScripts'])
  defineClass(name, 'Instance', { creatable: false });
// Pivots: a part's pivot is its CFrame (PivotOffset isn't modelled). A model's
// is its PrimaryPart's CFrame, else the centre of its parts' bounding box
// (Roblox keeps a stored WorldPivot there; this recomputes it).
function partsOf(model) { const out = []; const walk = i => i.children.forEach(c => { if (isA(c.ClassName, 'BasePart')) out.push(c); walk(c); }); walk(model); return out; }
// Whether a part's assembly holds an anchored part.
function anchoredAsm(p) { if (p.props.Anchored) return true; const a = p.dm.assemblies.assemblyOf(p); return !!(a && a.anchored); }
// A part's centre of mass in its own frame: a block's, ball's and cylinder's is its centre; a wedge's the centroid of
// its triangle (the right angle at the bottom back); a corner wedge's a square-based pyramid's, a quarter of the way from
// the base's centre to the apex (5 vertices, 6 triangles: devforum.roblox.com/t/3030984), the apex over the front-right
// corner, (X/2, Y/2, -Z/2) (github.com/FrostDracony/Roblox, Tutorials/GetCornersOfAllBaseParts: markers placed at the
// part's CFrame times its corners, sitting on Roblox's own drawn corners).
function centerOfMass(p) {
  const S = p.props.Size, sh = shapeName(p);
  if (sh === 'Wedge') return [0, -S.y / 6, S.z / 6];
  if (sh === 'CornerWedge') return [S.x / 8, -S.y / 4, -S.z / 8];
  const mm = meshMassOf(p);
  if (mm && mm.centroid) return [mm.centroid[0] * S.x, mm.centroid[1] * S.y, mm.centroid[2] * S.z];
  return meshOffset(p); // (a mesh not loaded yet, or open, or colliding as its box: its box's centre)
}
// Adds no mass to its assembly: Massless, or in an Accoutrement (an Accessory's parts, worn: Accoutrement's page), unless
// it's the assembly's root.
function massless(q, a) {
  if (q === a.root) return false;
  if (q.props.Massless) return true;
  for (let x = q.parent; x; x = x.parent) if (isA(x.ClassName, 'Accoutrement')) return true;
  return false;
}
// An assembly's inertia tensor about its centre of mass, in world axes (row-major 3 x 3), for BasePart's
// AngularAccelerationToTorque / TorqueToAngularAcceleration. OURS (the docs give the equations, not the tensor): each
// part a solid of its shape (a ball of its smallest size; a cylinder along X; anything else its box) of partMass, turned
// into world axes and moved to the assembly's centre (parallel axes); massless parts left out.
const worldCOM = q => { const c = centerOfMass(q), m = q.props.CFrame.m; return [0, 1, 2].map(r => m[r] + m[3 + r * 3] * c[0] + m[4 + r * 3] * c[1] + m[5 + r * 3] * c[2]); };
function assemblyInertia(p) {
  const a = p.dm.assemblies.assemblyOf(p), parts = a ? a.parts.filter(q => !massless(q, a)) : [p], c = assemblyCOM(p), I = new Array(9).fill(0);
  for (const q of parts) {
    const S = q.props.Size, m = partMass(q), sh = q.ClassName === 'Part' ? enumName(q.props.Shape) : 'Block';
    let d;
    if (sh === 'Ball') { const r = Math.min(S.x, S.y, S.z) / 2; d = [0.4 * m * r * r, 0.4 * m * r * r, 0.4 * m * r * r]; }
    else if (sh === 'Cylinder') { const r = Math.min(S.y, S.z) / 2, h = S.x, t = m * (3 * r * r + h * h) / 12; d = [0.5 * m * r * r, t, t]; }
    else d = [m * (S.y * S.y + S.z * S.z) / 12, m * (S.x * S.x + S.z * S.z) / 12, m * (S.x * S.x + S.y * S.y) / 12];
    const M = q.props.CFrame.m, R = (i, j) => M[3 + i * 3 + j], o = worldCOM(q), r = [o[0] - c[0], o[1] - c[1], o[2] - c[2]], rr = r[0] * r[0] + r[1] * r[1] + r[2] * r[2];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      let v = 0; for (let k = 0; k < 3; k++) v += R(i, k) * d[k] * R(j, k);
      I[i * 3 + j] += v + m * ((i === j ? rr : 0) - r[i] * r[j]);
    }
  }
  return I;
}
const mat3v = (I, v) => [I[0] * v[0] + I[1] * v[1] + I[2] * v[2], I[3] * v[0] + I[4] * v[1] + I[5] * v[2], I[6] * v[0] + I[7] * v[1] + I[8] * v[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function solve3(I, b) { // I x = b (Cramer's rule)
  const det = I[0] * (I[4] * I[8] - I[5] * I[7]) - I[1] * (I[3] * I[8] - I[5] * I[6]) + I[2] * (I[3] * I[7] - I[4] * I[6]);
  if (!det) return [0, 0, 0];
  const col = (k) => { const M = I.slice(); for (let r = 0; r < 3; r++) M[r * 3 + k] = b[r]; return M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]); };
  return [col(0) / det, col(1) / det, col(2) / det];
}
// The world centre of mass of a part's assembly (mass-weighted; an anchored assembly's is its anchored part's).
function assemblyCOM(p) {
  const a = p.dm.assemblies.assemblyOf(p), at = q => { const c = centerOfMass(q), m = q.props.CFrame.m; return [0, 1, 2].map(r => m[r] + m[3 + r * 3] * c[0] + m[4 + r * 3] * c[1] + m[5 + r * 3] * c[2]); };
  if (!a || a.parts.length < 2) return at(p);
  const fixed = a.parts.find(q => q.props.Anchored);
  if (fixed) return at(fixed);
  let m = 0; const sum = [0, 0, 0];
  for (const q of a.parts) { if (massless(q, a)) continue; const k = partMass(q), c = at(q); m += k; sum[0] += c[0] * k; sum[1] += c[1] * k; sum[2] += c[2] * k; }
  return m > 0 ? sum.map(v => v / m) : at(p);
}
function modelPivot(model) {
  const pp = model.props.PrimaryPart;
  if (pp && !pp.destroyed && isDescendant(pp, model)) return pp.props.PivotOffset ? pp.props.CFrame.mul(pp.props.PivotOffset) : pp.props.CFrame;
  if (model.pivotSet && model.props.WorldPivot) return model.props.WorldPivot;
  const parts = partsOf(model);
  if (!parts.length) return new CF();
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    const m = boxCFrame(p).m, s = p.props.Size;
    for (let r = 0; r < 3; r++) {
      const ext = (Math.abs(m[3 + r * 3]) * s.x + Math.abs(m[4 + r * 3]) * s.y + Math.abs(m[5 + r * 3]) * s.z) / 2;
      lo[r] = Math.min(lo[r], m[r] - ext); hi[r] = Math.max(hi[r], m[r] + ext);
    }
  }
  return new CF([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
}
// WorldPivot (classes/Model.yaml): the pivot of a model with no PrimaryPart; until it's first set, the centre of its
// bounding box (read as that). PivotTo moves it with the parts. GetScale / ScaleTo: its scale factor (1 when made),
// and scaling it about its pivot (OURS, of what Roblox scales: parts' sizes and offsets, attachments, joints' C0 and
// C1, SpecialMesh Scale and Offset, the Humanoid's HipHeight, particle and light sizes left as they are).
defineClass('Model', 'PVInstance', {
  // LevelOfDetail, ModelStreamingMode: streaming settings, kept (OURS: nothing streams here; the whole place is loaded).
  // ExplorerIconContent: the model's icon in the explorer, as Folder's (kept; OURS: the explorer draws its own).
  props: { PrimaryPart: ['Instance', null], WorldPivot: ['CFrame'], LevelOfDetail: ['Enum.ModelLevelOfDetail', 'Automatic'], ModelStreamingMode: ['Enum.ModelStreamingMode', 'Default'], ExplorerIconContent: ['Content', null] },
  methods: {
    GetPivot(self) { return [modelPivot(self)]; },
    // Persistent players (classes/Model.yaml): kept for ModelStreamingMode PersistentPerPlayer (OURS: nothing streams, so
    // the list is all it does).
    AddPersistentPlayer(self, pl) { if (pl instanceof Instance && pl.ClassName === 'Player') (self.persistent || (self.persistent = new Set())).add(pl); return []; },
    RemovePersistentPlayer(self, pl) { if (self.persistent) self.persistent.delete(pl); return []; },
    GetPersistentPlayers(self) { return [[...(self.persistent || [])].filter(p => !p.destroyed)]; },
    TranslateBy(self, d) { if (!(d instanceof V3)) throw new Error('Unable to cast value to Vector3'); const pv = modelPivot(self); return CLASSES.Model.methods.PivotTo(self, pv.withPosition(pv.x + d.x, pv.y + d.y, pv.z + d.z)); },
    GetScale(self) { return [self.scale || 1]; },
    ScaleTo(self, k) {
      k = +k;
      if (!(k > 0)) throw new Error('Model:ScaleTo() scale factor must be positive');
      const f = k / (self.scale || 1), pv = modelPivot(self), inv = pv.inverse(), dm = self.dm;
      if (f === 1) return [];
      const sc = c => new CF([c.x * f, c.y * f, c.z * f, ...c.m.slice(3)]);
      const targets = partsOf(self).map(p => [p, pv.mul(sc(inv.mul(p.props.CFrame)))]);
      for (const [p, t] of targets) { const S = p.props.Size; dm.set(p, 'Size', new V3(S.x * f, S.y * f, S.z * f)); }
      for (const [p, t] of targets) dm.set(p, 'CFrame', t);
      const walk = i => { for (const c of i.children) {
        if (isA(c.ClassName, 'Attachment')) dm.set(c, 'CFrame', sc(c.props.CFrame));
        else if (isA(c.ClassName, 'JointInstance')) { dm.set(c, 'C0', sc(c.props.C0)); dm.set(c, 'C1', sc(c.props.C1)); }
        else if (c.ClassName === 'SpecialMesh') { const S = c.props.Scale, O = c.props.Offset; dm.set(c, 'Scale', new V3(S.x * f, S.y * f, S.z * f)); dm.set(c, 'Offset', new V3(O.x * f, O.y * f, O.z * f)); }
        else if (c.ClassName === 'Humanoid') dm.set(c, 'HipHeight', c.props.HipHeight * f);
        walk(c);
      } };
      walk(self);
      self.scale = k;
      if (self.pivotSet) self.props.WorldPivot = pv;
      return [];
    },
    // Moves every part rigidly so the pivot lands on `cf`.
    PivotTo(self, cf) {
      if (!(cf instanceof CF)) throw new Error('Unable to cast value to CFrame');
      const delta = cf.mul(modelPivot(self).inverse());
      // Every target first: setting one part's CFrame moves its whole assembly (web/assembly.js), so a
      // part read after another was set would be moved twice.
      const targets = partsOf(self).map(p => [p, delta.mul(p.props.CFrame)]);
      for (const [p, t] of targets) self.dm.set(p, 'CFrame', t);
      if (self.pivotSet) self.props.WorldPivot = cf;
      return [];
    },
    // GetBoundingBox: the box around every part (their boxes), turned as the pivot is: its centre's CFrame and its size.
    GetBoundingBox(self) { const b = modelBox(self); return [b.cf, b.size]; },
    GetExtentsSize(self) { return [modelBox(self).size]; },
    // MoveTo(position): the PrimaryPart (or the pivot) to `position`, then "moved vertically upward until there is
    // nothing in the way" (other parts' boxes: OURS, Terrain not counted). OURS: rotation kept (the docs say it isn't
    // preserved, without saying what it becomes).
    MoveTo(self, pos) {
      if (!(pos instanceof V3)) throw new Error('Unable to cast value to Vector3');
      const pp = self.props.PrimaryPart, from = pp && !pp.destroyed && isDescendant(pp, self) ? pp.props.CFrame : modelPivot(self);
      const mine = new Set(partsOf(self)), box = worldBox([...mine]);
      if (!box) return [];
      let dy = pos.y - from.y;
      const dx = pos.x - from.x, dz = pos.z - from.z, others = [];
      const walk = i => i.children.forEach(c => { if (isA(c.ClassName, 'BasePart') && !mine.has(c) && c.ClassName !== 'Terrain') others.push(worldBox([c])); walk(c); });
      walk(self.dm.workspace);
      for (let guard = 0; guard < 64; guard++) {
        const lo = [box.lo[0] + dx, box.lo[1] + dy, box.lo[2] + dz], hi = [box.hi[0] + dx, box.hi[1] + dy, box.hi[2] + dz];
        const hit = others.filter(o => lo[0] < o.hi[0] && hi[0] > o.lo[0] && lo[1] < o.hi[1] && hi[1] > o.lo[1] && lo[2] < o.hi[2] && hi[2] > o.lo[2]);
        if (!hit.length) break;
        dy += Math.max(...hit.map(o => o.hi[1])) - lo[1];
      }
      const delta = new CF([dx, dy, dz, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
      const targets = [...mine].map(p => [p, delta.mul(p.props.CFrame)]);
      for (const [p, t] of targets) self.dm.set(p, 'CFrame', t);
      return [];
    },
  },
});
// WorldRoot (classes/WorldRoot.yaml): a Model whose parts are a world: the Workspace, and WorldModels (below). Its queries
// (Raycast and the rest) search its own descendants; Terrain only in the Workspace.
defineClass('WorldRoot', 'Model', {
  creatable: false,
  methods: {
    ...GROUP_METHODS, // (WorldRoot's copies of PhysicsService's collision group calls)
    // BulkMoveTo(parts, cframes): each part to its CFrame (OURS: the mode changes nothing; every one fires its events).
    BulkMoveTo(self, parts, cfs) {
      if (!Array.isArray(parts) || !Array.isArray(cfs)) throw new Error('Unable to cast value to Objects');
      if (parts.length !== cfs.length) throw new Error('BulkMoveTo: the two lists must be the same length');
      parts.forEach((p, i) => { if (p instanceof Instance && isA(p.ClassName, 'BasePart') && cfs[i] instanceof CF) self.dm.set(p, 'CFrame', cfs[i]); });
      return [];
    },
    // The engine half of WorldRoot:Raycast (the Luau half, with RaycastParams and
    // RaycastResult, is in luau/lib_raycast.h). Returns instance, position, normal,
    // material, distance; or nothing.
    // Spatial queries (WorldRoot, classes/WorldRoot.yaml; luau/lib_raycast.h checks the arguments, web/overlap.js has
    // the geometry). GetPartBoundsInBox / InRadius: parts whose boxes meet the box or sphere (Tolerance added to it);
    // GetPartsInPart: parts whose shapes overlap the part's (not itself). Parts need CanQuery (CanCollide with
    // RespectCanCollide), the filter as Raycast's; Terrain isn't returned; MaxParts > 0 caps the list (OURS: nearest
    // first, Roblox's order isn't given). ArePartsTouchingOthers: does any of them overlap a part outside the list by more
    // than overlapIgnored (default 0.0002).
    GetPartBoundsInBox() { return [[]]; }, GetPartBoundsInRadius() { return [[]]; }, GetPartsInPart() { return [[]]; },
    // Shapecasts (Blockcast, Spherecast, Shapecast: luau/lib_raycast.h): the nearest part the moving shape meets, as
    // Raycast's result (Instance, Position, Normal, Material, Distance). OURS: Terrain isn't hit by them yet.
    Blockcast() { return [null]; }, Spherecast() { return [null]; }, Shapecast() { return [null]; },
    // CollisionGroup (the params'; "Default" unless set): parts in a group set not to collide with it are skipped.
    __studioCast(self, kind, a, b, dir, filter, filterType, respectCanCollide, group) {
      return self.dm.shapecast(kind, a, b, dir, { root: self, filter: filter instanceof LuaTable ? filter.list() : (filter || []), include: filterType === 1, respectCanCollide: !!respectCanCollide, group: queryGroup(self, group) });
    },
    __studioOverlap(self, kind, a, b, filter, filterType, respectCanCollide, maxParts, tolerance, group) {
      return [self.dm.overlap(kind, a, b, { root: self, filter: filter instanceof LuaTable ? filter.list() : (filter || []), include: filterType === 1, respectCanCollide: !!respectCanCollide, maxParts: +maxParts || 0, tolerance: +tolerance || 0, group: queryGroup(self, group) })];
    },
    ArePartsTouchingOthers(self, list, ignored) {
      const parts = (list instanceof LuaTable ? list.list() : list || []).filter(p => p instanceof Instance && isA(p.ClassName, 'BasePart'));
      const mine = new Set(parts), eps = typeof ignored === 'number' ? ignored : 0.0002;
      return [parts.some(p => self.dm.overlap('part', p, null, { root: self, filter: [...mine], include: false, shrink: eps }).length > 0)];
    },
    __studioRaycast(self, origin, direction, filter, filterType, respectCanCollide, ignoreWater, group) {
      return self.dm.raycast(origin, direction, { root: self, filter: filter instanceof LuaTable ? filter.list() : (filter || []), include: filterType === 1, respectCanCollide: !!respectCanCollide, ignoreWater: !!ignoreWater, group: queryGroup(self, group) });
    },
  },
});
// (JoinToOutsiders's helpers) The parts of a list of parts and Models; is there already a rigid joint between two parts?
function jointSet(objects, what) {
  const list = objects instanceof LuaTable ? objects.list() : Array.isArray(objects) ? objects : null;
  if (!list) throw new Error(`${what}: an array of parts was expected`);
  const set = new Set(), add = i => { if (!(i instanceof Instance)) return; if (isA(i.ClassName, 'BasePart')) set.add(i); else i.children.forEach(add); };
  list.forEach(add);
  return set;
}
function jointed(dm, a, b) {
  for (const x of [a, b]) for (const c of x.children) if ((isA(c.ClassName, 'JointInstance') || c.ClassName === 'WeldConstraint') && ((c.props.Part0 === a && c.props.Part1 === b) || (c.props.Part0 === b && c.props.Part1 === a))) return true;
  return false;
}
// The face of part a nearest part b (toward the point of b closest to a's centre), as its surface property's value.
function facing(a, b) {
  const A = boxCFrame(a).m, B = boxCFrame(b).m, SB = b.props.Size, hb = [SB.x / 2, SB.y / 2, SB.z / 2];
  const toLocal = (m, w) => { const d = [w[0] - m[0], w[1] - m[1], w[2] - m[2]]; return [0, 1, 2].map(k => d[0] * m[3 + k] + d[1] * m[6 + k] + d[2] * m[9 + k]); };
  const q = toLocal(B, [A[0], A[1], A[2]]).map((v, k) => Math.max(-hb[k], Math.min(hb[k], v))); // (b's point nearest a's centre, in b's frame)
  const w = [0, 1, 2].map(i => B[i] + B[3 + 3 * i] * q[0] + B[4 + 3 * i] * q[1] + B[5 + 3 * i] * q[2]);
  const SA = a.props.Size, ha = [SA.x / 2 || 1, SA.y / 2 || 1, SA.z / 2 || 1], l = toLocal(A, w);
  let best = 0, bv = -Infinity;
  for (let k = 0; k < 3; k++) { const v = l[k] / ha[k]; if (Math.abs(v) > bv) { bv = Math.abs(v); best = v >= 0 ? k : k + 3; } }
  const key = ['RightSurface', 'TopSurface', 'BackSurface', 'LeftSurface', 'BottomSurface', 'FrontSurface'][best];
  return enumName(a.props[key]) || 'Smooth';
}
function surfacesJoin(a, b) {
  const x = facing(a, b), y = facing(b, a), glue = s => s === 'Weld' || s === 'Glue';
  return glue(x) || glue(y) || (x === 'Studs' && y === 'Inlet') || (x === 'Inlet' && y === 'Studs') || x === 'Universal' || y === 'Universal';
}
defineClass('Workspace', 'WorldRoot', {
  // GlobalWind (studs/s): ParticleEmitters with WindAffectsDrag drift toward it (runtime/particles.js).
  // DistributedGameTime (read-only): seconds the game has run. Kept: streaming, air and replication settings (OURS:
  // one machine, everything loaded, so streaming changes nothing).
  creatable: false, service: true, props: {
    Gravity: ['number', 196.2], FallenPartsDestroyHeight: ['number', -500], CurrentCamera: ['Instance', null], GlobalWind: ['Vector3', [0, 0, 0]],
    DistributedGameTime: ['number', 0], StreamingEnabled: ['bool', false], StreamingMinRadius: ['number', 64], StreamingTargetRadius: ['number', 1024], AirDensity: ['number', 0.0012], FallHeightEnabled: ['bool', true],
    TouchesUseCollisionGroups: ['bool', false], // (Studio's: groups that don't collide don't touch; runtime/touches.js)
    // Kept as values (classes/Workspace.yaml): turbulence, sales, authority, animation throttling and retargeting, Studio's
    // insert point, type checking, the next physics solver, streaming and replication. OURS: the defaults where the
    // docs give none (their enums' Default; AirTurbulenceIntensity 0); none of them changes this engine.
    AirTurbulenceIntensity: ['number', 0], AllowThirdPartySales: ['bool', false], AuthorityMode: ['Enum.AuthorityMode', 'Server'], ClientAnimatorThrottling: ['Enum.ClientAnimatorThrottlingMode', 'Default'],
    InsertPoint: ['Vector3', [0, 0, 0]], LuauTypeCheckMode: ['Enum.LuauTypeCheckMode', 'Default'], NextGenerationPhysicsSolver: ['Enum.RolloutState', 'Default'], PredictiveStreamingMode: ['Enum.PredictiveStreamingMode', 'Default'],
    Retargeting: ['Enum.AnimatorRetargetingMode', 'Default'], StreamOutBehavior: ['Enum.StreamOutBehavior', 'Default'], StreamingAdaptiveRadius: ['bool', false], StreamingIntegrityMode: ['Enum.StreamingIntegrityMode', 'Default'],
    ReplicationFrequency: ['Enum.ReplicationMode', 'Automatic'], ReplicationThroughput: ['Enum.ReplicationMode', 'Automatic'], // (kept: one machine, nothing replicates)
  },
  methods: {
    // GetServerTimeNow: the time as Unix seconds (one machine: its own clock). The physics figures: this engine's.
    GetServerTimeNow() { return [Date.now() / 1000]; },
    GetRealPhysicsFPS() { return [60]; },
    GetPhysicsThrottling() { return [100]; },
    PGSIsEnabled() { return [true]; },
    // JoinToOutsiders(objects, mode) / UnjoinFromOutsiders(objects) (classes/Workspace.yaml): joints between the given parts
    // (a Model: its parts) and the parts touching them from outside the set; or breaking every joint (JointInstance or
    // WeldConstraint) from one in the set to one outside it. Mode All joins every touching part; Surface only where the
    // two facing surfaces join (Weld or Glue on either, or Studs against Inlet, or Universal); None joins nothing.
    // OURS: the joints are WeldConstraints under the part in the set; parts touch when within 0.02 studs; a surface is the
    // face of the part nearest the other.
    JoinToOutsiders(self, objects, mode) {
      const set = jointSet(objects, 'JoinToOutsiders'), m = enumName(mode) || 'All';
      if (m === 'None') return [];
      for (const p of set) for (const o of self.dm.overlap('part', p, null, { shrink: -0.02 })) { // (faces within 0.02 studs touch: OURS)
        if (set.has(o) || o.ClassName === 'Terrain' || jointed(self.dm, p, o)) continue;
        if (m === 'Surface' && !surfacesJoin(p, o)) continue;
        const w = new Instance(self.dm, 'WeldConstraint'); w.props.Part0 = p; w.props.Part1 = o; self.dm.setParent(w, p);
      }
      return [];
    },
    UnjoinFromOutsiders(self, objects) {
      const set = jointSet(objects, 'UnjoinFromOutsiders'), gone = [];
      const walk = i => { for (const c of i.children) { if ((isA(c.ClassName, 'JointInstance') || c.ClassName === 'WeldConstraint') && c.props.Part0 && c.props.Part1 && set.has(c.props.Part0) !== set.has(c.props.Part1)) gone.push(c); walk(c); } };
      walk(self.dm.game);
      for (const j of gone) self.dm.destroy(j);
      return [];
    },
    GetNumAwakeParts(self) { let n = 0; const walk = i => { for (const c of i.children) { if (isA(c.ClassName, 'BasePart') && !c.props.Anchored) n++; walk(c); } }; walk(self); return [n]; },
  },
  // PersistentLoaded(player): OURS: never fires; everything is loaded before scripts start (as DataModel.Loaded here).
  events: ['PersistentLoaded'],
});
// WorldModel (classes/WorldModel.yaml): under a ViewportFrame, its parts can be queried (Raycast and the rest search them
// alone) and animated, "but those parts are not simulated". OURS: UseWorkspaceCollisionGroups is kept; its queries always
// use the Workspace's groups.
defineClass('WorldModel', 'WorldRoot', { props: { UseWorkspaceCollisionGroups: ['bool', false] } });
// The world box (lo, hi) of some parts, or null.
function worldBox(parts) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    const m = boxCFrame(p).m, s = p.props.Size;
    for (let r = 0; r < 3; r++) { const e = (Math.abs(m[3 + r * 3]) * s.x + Math.abs(m[4 + r * 3]) * s.y + Math.abs(m[5 + r * 3]) * s.z) / 2; lo[r] = Math.min(lo[r], m[r] - e); hi[r] = Math.max(hi[r], m[r] + e); }
  }
  return parts.length ? { lo, hi } : null;
}
// A model's box in its pivot's orientation: every part's eight corners in the pivot's frame.
function modelBox(model) {
  const piv = modelPivot(model), parts = partsOf(model), inv = piv.inverse();
  if (!parts.length) return { cf: piv, size: new V3(0, 0, 0) };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    const local = inv.mul(boxCFrame(p)), m = local.m, s = p.props.Size;
    for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) {
      const x = sx * s.x, y = sy * s.y, z = sz * s.z;
      for (let r = 0; r < 3; r++) { const v = m[r] + m[3 + r * 3] * x + m[4 + r * 3] * y + m[5 + r * 3] * z; lo[r] = Math.min(lo[r], v); hi[r] = Math.max(hi[r], v); }
    }
  }
  const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const R = piv.m;
  const centre = [0, 1, 2].map(r => R[r] + R[3 + r * 3] * c[0] + R[4 + r * 3] * c[1] + R[5 + r * 3] * c[2]);
  return { cf: new CF([...centre, ...R.slice(3, 12)]), size: new V3(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) };
}
/** A part's MeshOffset (TriangleMeshPart) as Size stretches it, [x, y, z] in its own space; zeros for most parts. */
export function meshOffset(p) {
  const o = p.props.MeshOffset;
  if (!o || (!o.x && !o.y && !o.z)) return [0, 0, 0];
  const S = p.props.Size, M = p.props.MeshSize, k = (a, b) => b ? a / b : 1;
  return [o.x * k(S.x, M.x), o.y * k(S.y, M.y), o.z * k(S.z, M.z)];
}
/** The CFrame at the centre of a part's box: its CFrame, unless its mesh sits off centre (MeshOffset). */
export function boxCFrame(p) {
  const o = meshOffset(p), cf = p.props.CFrame;
  return o[0] || o[1] || o[2] ? cf.mul(new CF([o[0], o[1], o[2], 1, 0, 0, 0, 1, 0, 0, 0, 1])) : cf;
}
defineClass('BasePart', 'PVInstance', {
  creatable: false,
  props: {
    // Rotation: the same turn as XYZ Euler degrees (CFrame.Angles' order; Orientation's is YXZ). Roblox's known behaviour:
    // the docs give no order.
    CFrame: ['CFrame', null], Position: ['Vector3', [0, 0, 0]], Orientation: ['Vector3', [0, 0, 0]], Rotation: ['Vector3', [0, 0, 0]], Size: ['Vector3', [4, 1, 2]],
    Anchored: ['bool', false], CanCollide: ['bool', true], CanTouch: ['bool', true], CanQuery: ['bool', true], Transparency: ['number', 0],
    // BrickColor: a view of Color (brickcolor.js), the nearest named colour; setting it sets Color.
    BrickColor: ['BrickColor', null], Color: ['Color3', [163 / 255, 162 / 255, 165 / 255]], Material: ['Enum.Material', 'Plastic'], Reflectance: ['number', 0],
    // Studio only: a locked part can't be clicked to select it (it still shows in the Explorer).
    Locked: ['bool', false],
    // studs/s and rad/s. Physics writes them for unanchored parts; on an anchored part they only carry what stands on it (a conveyor).
    AssemblyLinearVelocity: ['Vector3', [0, 0, 0]], AssemblyAngularVelocity: ['Vector3', [0, 0, 0]],
    // Assemblies (web/assembly.js): parts joined by rigid joints move as one, from a root part.
    Massless: ['bool', false], RootPriority: ['number', 0], AssemblyRootPart: ['Instance', null],
    // Its assembly's mass (Massless parts but the root add none), worked out when read.
    AssemblyMass: ['number', 0],
    // Worked out when read (DataModel.readout): Mass (its material's density x its volume; Massless doesn't change it),
    // CenterOfMass (local: a block's centre, a wedge's centroid), AssemblyCenterOfMass (world: its assembly's parts
    // weighted by mass; an anchored assembly's is its anchored part's), ExtentsCFrame / ExtentsSize (its own box).
    ResizeIncrement: ['number', 1], // (read-only; worked out when read: a TrussPart's is 2)
    ResizeableFaces: ['Faces', 63], // (read-only; worked out when read: every face, or a TrussPart's two along its long axis)
    Mass: ['number', 0], CenterOfMass: ['Vector3', [0, 0, 0]], AssemblyCenterOfMass: ['Vector3', [0, 0, 0]], ExtentsCFrame: ['CFrame'], ExtentsSize: ['Vector3', [4, 1, 2]],
    // PivotOffset: GetPivot is CFrame * PivotOffset. CastShadow false: it casts no shadow (runtime/world.js). CollisionGroup:
    // the group it collides as (PhysicsService; runtime/world.js). The surfaces, AudioCanCollide, EnableFluidForces,
    // MaterialVariant: kept (OURS: studs and inlets aren't drawn).
    PivotOffset: ['CFrame'], CastShadow: ['bool', true], CollisionGroup: ['string', 'Default'],
    // CustomPhysicalProperties: nil (its Material's) or its own density, friction, elasticity and weights (Mass, the
    // physics: runtime/world.js; OURS: the weights don't weigh, Havok averages two parts' friction and elasticity);
    // CurrentPhysicalProperties: the ones in use, worked out when read.
    CustomPhysicalProperties: ['PhysicalProperties', null], CurrentPhysicalProperties: ['PhysicalProperties', null],
    TopSurface: ['Enum.SurfaceType', 'Smooth'], BottomSurface: ['Enum.SurfaceType', 'Smooth'], FrontSurface: ['Enum.SurfaceType', 'Smooth'], BackSurface: ['Enum.SurfaceType', 'Smooth'], LeftSurface: ['Enum.SurfaceType', 'Smooth'], RightSurface: ['Enum.SurfaceType', 'Smooth'],
    AudioCanCollide: ['bool', true], EnableFluidForces: ['bool', true], MaterialVariant: ['string', ''],
  },
  methods: {
    // Impulses (classes/BasePart.yaml): on the part's assembly, applied by the physics before its next step (runtime/world.js);
    // an anchored assembly doesn't move. ApplyImpulse at the centre of mass, ApplyImpulseAtPosition at a world point
    // (it spins too), ApplyAngularImpulse a spin.
    ApplyImpulse(self, j) { if (j instanceof V3) self.dm.pendingImpulses.push([self, j, null, false]); return []; },
    ApplyImpulseAtPosition(self, j, at) { if (j instanceof V3 && at instanceof V3) self.dm.pendingImpulses.push([self, j, at, false]); return []; },
    ApplyAngularImpulse(self, j) { if (j instanceof V3) self.dm.pendingImpulses.push([self, j, null, true]); return []; },
    // AngularAccelerationToTorque (τ = I·α + ω × (I·ω)) and TorqueToAngularAcceleration (α = I⁻¹·(τ − ω × (I·ω))), I the
    // assembly's world inertia tensor (assemblyInertia); outside the Workspace or anchored: infinity / zero, as the docs say.
    AngularAccelerationToTorque(self, acc, vel) {
      if (!(acc instanceof V3)) throw new Error('AngularAccelerationToTorque: angAcceleration must be a Vector3');
      const a = isDescendant(self, self.dm.workspace) && self.dm.assemblies.assemblyOf(self);
      if (!a || a.anchored) return [new V3(Infinity, Infinity, Infinity)];
      const I = assemblyInertia(self), w = vel instanceof V3 ? [vel.x, vel.y, vel.z] : [0, 0, 0], Ia = mat3v(I, [acc.x, acc.y, acc.z]), g = cross3(w, mat3v(I, w));
      return [new V3(Ia[0] + g[0], Ia[1] + g[1], Ia[2] + g[2])];
    },
    TorqueToAngularAcceleration(self, tq, vel) {
      if (!(tq instanceof V3)) throw new Error('TorqueToAngularAcceleration: torque must be a Vector3');
      const a = isDescendant(self, self.dm.workspace) && self.dm.assemblies.assemblyOf(self);
      if (!a || a.anchored) return [new V3(0, 0, 0)];
      const I = assemblyInertia(self), w = vel instanceof V3 ? [vel.x, vel.y, vel.z] : [0, 0, 0], g = cross3(w, mat3v(I, w));
      return [new V3(...solve3(I, [tq.x - g[0], tq.y - g[1], tq.z - g[2]]))];
    },
    // GetTouchingParts: the parts its shape overlaps ("Parts that are adjacent but not intersecting are not considered
    // touching"); with CanCollide false, none unless something listens to its Touched (Roblox's TouchInterest).
    // OURS: the other parts need CanTouch.
    GetTouchingParts(self) {
      const touchy = self.props.CanCollide !== false || self.children.some(c => c.ClassName === 'TouchTransmitter');
      return [touchy ? self.dm.overlap('part', self, null, { touching: true }) : []];
    },
    // CanCollideWith: both CanCollide, and their collision groups collide (PhysicsService).
    // GetClosestPointOnSurface(position): the point of its surface nearest a world point; a point inside comes back as it
    // is (the page). Blocks, balls and cylinders by their shapes; wedges and meshes by their boxes (OURS).
    GetClosestPointOnSurface(self, p) {
      if (!(p instanceof V3)) throw new Error('Unable to cast value to Vector3');
      const cf = self.props.CFrame, S = self.props.Size, l = cf.inverse().mul(new CF([p.x, p.y, p.z, 1, 0, 0, 0, 1, 0, 0, 0, 1])), q = [l.x, l.y, l.z], h = [S.x / 2, S.y / 2, S.z / 2];
      const shape = self.props.Shape, world = v => { const w = cf.mul(new CF([v[0], v[1], v[2], 1, 0, 0, 0, 1, 0, 0, 0, 1])); return [new V3(w.x, w.y, w.z)]; };
      if (shape === 'Ball') { const r = Math.min(S.x, S.y, S.z) / 2, d = Math.hypot(...q); return d <= r ? [p] : world(q.map(v => v * r / d)); }
      if (shape === 'Cylinder') { // (along its X)
        const r = Math.min(S.y, S.z) / 2, d = Math.hypot(q[1], q[2]), x = Math.max(-h[0], Math.min(h[0], q[0]));
        if (d <= r && Math.abs(q[0]) <= h[0]) return [p];
        return world(d > r ? [x, q[1] * r / d, q[2] * r / d] : [x, q[1], q[2]]);
      }
      if (q.every((v, i) => Math.abs(v) <= h[i])) return [p];
      return world(q.map((v, i) => Math.max(-h[i], Math.min(h[i], v))));
    },
    CanCollideWith(self, other) { if (!(other instanceof Instance) || !isA(other.ClassName, 'BasePart')) throw new Error('Unable to cast value to BasePart'); return [self.props.CanCollide !== false && other.props.CanCollide !== false && self.dm.groups.collides(self.props.CollisionGroup, other.props.CollisionGroup)]; },
    // Its mass: its material's density x its shape's volume (as World's bodies have it: a MeshPart's or union's, its
    // closed mesh's, unless CollisionFidelity is Box).
    GetMass(self) { return [partMass(self)]; },
    GetPivot(self) { return [self.props.PivotOffset ? self.props.CFrame.mul(self.props.PivotOffset) : self.props.CFrame]; },
    // Network ownership (classes/BasePart.yaml): one machine runs the whole game here, so there's no one else to own a
    // part: the calls are kept for scripts that make them. On an anchored assembly they fail, as Roblox's do.
    SetNetworkOwner(self) { if (anchoredAsm(self)) throw new Error('Network Ownership API cannot be called on Anchored parts or parts welded to Anchored parts.'); return []; },
    GetNetworkOwner(self) { if (anchoredAsm(self)) throw new Error('Network Ownership API cannot be called on Anchored parts or parts welded to Anchored parts.'); return [null]; },
    SetNetworkOwnershipAuto(self) { if (anchoredAsm(self)) throw new Error('Network Ownership API cannot be called on Anchored parts or parts welded to Anchored parts.'); return []; },
    GetNetworkOwnershipAuto(self) { if (anchoredAsm(self)) throw new Error('Network Ownership API cannot be called on Anchored parts or parts welded to Anchored parts.'); return [true]; },
    CanSetNetworkOwnership(self) { return anchoredAsm(self) ? [false, 'Cannot change network ownership of anchored part.'] : [true, null]; },
    // IsGrounded: its assembly has an anchored part. GetVelocityAtPosition: the assembly's velocity at a world point (its
    // linear velocity plus its spin about the centre of mass).
    IsGrounded(self) { return [anchoredAsm(self)]; },
    // BindToCollisionSummaries(callback): written in Luau (luau/lib_callbacks.h: the callback on __CollisionSummaries,
    // which runtime/collisionsummaries.js fires once a frame).
    BindToCollisionSummaries() { return []; },
    GetVelocityAtPosition(self, at) {
      if (!(at instanceof V3)) throw new Error('Unable to cast value to Vector3');
      const v = self.props.AssemblyLinearVelocity, w = self.props.AssemblyAngularVelocity, c = assemblyCOM(self), r = [at.x - c[0], at.y - c[1], at.z - c[2]];
      return [new V3(v.x + w.y * r[2] - w.z * r[1], v.y + w.z * r[0] - w.x * r[2], v.z + w.x * r[1] - w.y * r[0])];
    },
    // The NoCollisionConstraints naming it (Part0 or Part1), anywhere in the game.
    GetNoCollisionConstraints(self) {
      const out = [], walk = i => { for (const c of i.children) { if (c.ClassName === 'NoCollisionConstraint' && (c.props.Part0 === self || c.props.Part1 === self)) out.push(c); walk(c); } };
      walk(self.dm.game);
      return [out];
    },
    // Resize(face, delta): grows (or shrinks) it by delta studs on that face, the opposite face staying put; false if
    // that would take the size below 0 (OURS: no collision check, and the face's axis ignores ResizeIncrement).
    Resize(self, face, delta) {
      const f = enumName(face), d = +delta, k = { Right: 0, Top: 1, Back: 2, Left: 0, Bottom: 1, Front: 2 }[f];
      if (k === undefined) throw new Error('Unable to cast value to NormalId');
      const S = self.props.Size, size = [S.x, S.y, S.z];
      if (size[k] + d < 0) return [false];
      size[k] += d;
      const sign = f === 'Right' || f === 'Top' || f === 'Back' ? 1 : -1, m = self.props.CFrame.m, ax = [m[3 + k], m[6 + k], m[9 + k]];
      self.dm.set(self, 'Size', new V3(...size));
      const c = self.props.CFrame; self.dm.set(self, 'CFrame', c.withPosition(c.x + ax[0] * sign * d / 2, c.y + ax[1] * sign * d / 2, c.z + ax[2] * sign * d / 2));
      return [true];
    },
    GetRootPart(self) { self.dm.assemblies.flush(); return [self.props.AssemblyRootPart || self]; },
    // The parts joined to this one by active rigid joints; recursive: its whole assembly, itself
    // included (UNSURE: whether Roblox's list includes the part itself).
    GetConnectedParts(self, recursive) {
      const a = self.dm.assemblies.assemblyOf(self);
      if (!a) return [[]];
      if (recursive) return [a.parts.slice()];
      const out = [];
      for (const [p, [q]] of a.edges) { if (q === self) out.push(p); if (p === self) out.push(q); }
      return [out];
    },
    GetJoints(self) {
      const a = self.dm.assemblies.assemblyOf(self);
      return [a ? [...a.edges.values()].map(([, j]) => j).filter(j => j.props.Part0 === self || j.props.Part1 === self) : []];
    },
    PivotTo(self, cf) { if (!(cf instanceof CF)) throw new Error('Unable to cast value to CFrame'); self.dm.set(self, 'CFrame', self.props.PivotOffset ? cf.mul(self.props.PivotOffset.inverse()) : cf); return []; },
    // Solid modelling (web/modeling/csg.js, through dm.hooks.csg): yields, and returns the new
    // operation with no Parent, as Roblox's do.
    UnionAsync(self, parts, cf, rf) { return solidModel(self, 'union', parts, cf, rf); },
    SubtractAsync(self, parts, cf, rf) { return solidModel(self, 'subtract', parts, cf, rf); },
    IntersectAsync(self, parts, cf, rf) { return solidModel(self, 'intersect', parts, cf, rf); },
  },
  events: ['Touched', 'TouchEnded', '__CollisionSummaries'],
});
// Smooth terrain (create.roblox.com/docs/reference/engine/classes/Terrain):
// workspace.Terrain, a grid of 4-stud cells (terrain/voxels.js), drawn and
// collided by runtime/terrain.js. Water defaults from Roblox's API dump.
const terrainMaterial = v => {
  const name = v instanceof EnumItem ? v.name : v;
  if (!TERRAIN_MATERIALS.includes(name)) throw new Error(`Unable to cast value to terrain Material (${name})`);
  return name;
};
const terrainChanged = t => t.dm.notify(t, 'Voxels');
// A grid-aligned box (studs) as cell counts and its lowest cell ([n], [o]); a 3D array (a Luau table or a JS array) as
// nested JS arrays, checked against the box.
function voxelBox(lo, hi) {
  const a = [lo.x, lo.y, lo.z], b = [hi.x, hi.y, hi.z];
  if (![...a, ...b].every(v => Math.abs(v / CELL - Math.round(v / CELL)) < 1e-6)) throw new Error('Region has to be aligned to the grid (use Region3:ExpandToGrid(4))');
  const n = a.map((v, i) => Math.max(0, Math.round((b[i] - v) / CELL))), o = a.map(v => Math.round(v / CELL));
  if (n[0] * n[1] * n[2] > 4194304) throw new Error('Region is larger than 4194304 voxels');
  return [n, o];
}
function grid3(t, n, what) {
  const list = v => (v instanceof LuaTable ? v.list() : Array.isArray(v) ? v : null), bad = () => { throw new Error(`Bad ${what} array: its size must be the region's in voxels (${n.join('x')})`); };
  const X = list(t); if (!X || X.length !== n[0]) bad();
  return X.map(y => { const Y = list(y); if (!Y || Y.length !== n[1]) bad(); return Y.map(z => { const Z = list(z); if (!Z || Z.length !== n[2]) bad(); return Z; }); });
}
const v3 = v => { if (!(v instanceof V3)) throw new Error('Unable to cast value to Vector3'); return v; };
const cframe = v => { if (!(v instanceof CF)) throw new Error('Unable to cast value to CFrame'); return v; };
defineClass('Terrain', 'BasePart', {
  creatable: false,
  // Decoration (animated grass on Grass) and GrassLength (0.1 to 1): kept, defaults robloxapi.github.io's (OURS: no grass is
  // drawn yet). Left out: MaxExtents (a Region3int16, a Luau-only type here) and the material slots (they need the voxel
  // channels and terrain MaterialVariants).
  props: { WaterColor: ['Color3', [0.05, 0.33, 0.36]], WaterReflectance: ['number', 1], WaterTransparency: ['number', 0.3], WaterWaveSize: ['number', 0.15], WaterWaveSpeed: ['number', 10], Decoration: ['bool', false], GrassLength: ['number', 0.7] },
  methods: {
    FillBlock(self, cf, size, mat) { cframe(cf); v3(size); const b = boxBounds(cf.m, size); self.voxels.fill(shapes.block(cf.m, size), b.min, b.max, terrainMaterial(mat)); terrainChanged(self); return []; },
    FillBall(self, c, r, mat) { v3(c); r = +r; self.voxels.fill(shapes.ball(c, r), [c.x - r, c.y - r, c.z - r], [c.x + r, c.y + r, c.z + r], terrainMaterial(mat)); terrainChanged(self); return []; },
    FillCylinder(self, cf, height, r, mat) { cframe(cf); height = +height; r = +r; const b = boxBounds(cf.m, new V3(2 * r, height, 2 * r)); self.voxels.fill(shapes.cylinder(cf.m, height, r), b.min, b.max, terrainMaterial(mat)); terrainChanged(self); return []; },
    FillWedge(self, cf, size, mat) { cframe(cf); v3(size); const b = boxBounds(cf.m, size); self.voxels.fill(shapes.wedge(cf.m, size), b.min, b.max, terrainMaterial(mat)); terrainChanged(self); return []; },
    Clear(self) { self.voxels.clear(); terrainChanged(self); return []; },
    CountCells(self) { return [self.voxels.count()]; },
    WorldToCell(self, p) { v3(p); return [new V3(Math.floor(p.x / CELL), Math.floor(p.y / CELL), Math.floor(p.z / CELL))]; },
    WorldToCellPreferSolid(self, p) { v3(p); return [new V3(Math.floor(p.x / CELL), Math.floor(p.y / CELL), Math.floor(p.z / CELL))]; },
    WorldToCellPreferEmpty(self, p) { v3(p); return [new V3(Math.floor(p.x / CELL), Math.floor(p.y / CELL), Math.floor(p.z / CELL))]; },
    CellCenterToWorld(self, x, y, z) { return [new V3((Math.floor(x) + 0.5) * CELL, (Math.floor(y) + 0.5) * CELL, (Math.floor(z) + 0.5) * CELL)]; },
    CellCornerToWorld(self, x, y, z) { return [new V3(Math.floor(x) * CELL, Math.floor(y) * CELL, Math.floor(z) * CELL)]; },
    // The voxel methods (classes/Terrain.yaml): ReadVoxels, WriteVoxels, ReadVoxelChannels, WriteVoxelChannels,
    // FillRegion, ReplaceMaterial (a Region3 on the 4-stud grid, resolution 4) and CopyRegion / PasteRegion (a
    // Region3int16 of cells, OURS: Max included). Their checks and the Region3s are in Luau (luau/lib_callbacks.h);
    // these get the region's corners in studs (cells for the int16 ones) from it.
    ReadVoxels() { return []; }, WriteVoxels() { return []; }, ReadVoxelChannels() { return []; }, WriteVoxelChannels() { return []; },
    FillRegion() { return []; }, ReplaceMaterial() { return []; }, CopyRegion() { return [null]; }, PasteRegion() { return []; },
    // Each cell of the box, x outermost: [materials, occupancies] as 3D arrays (Luau's [x][y][z]).
    __studioReadVoxels(self, lo, hi) {
      const [n, o] = voxelBox(lo, hi), mats = [], occs = [];
      for (let i = 0; i < n[0]; i++) { const mi = [], oi = []; mats.push(mi); occs.push(oi);
        for (let j = 0; j < n[1]; j++) { const mj = [], oj = []; mi.push(mj); oi.push(oj);
          for (let k = 0; k < n[2]; k++) { const c = self.voxels.get(o[0] + i, o[1] + j, o[2] + k); mj.push(enumItem('Material', TERRAIN_MATERIALS[c.mat] || 'Air')); oj.push(c.occ); } } }
      return [mats, occs];
    },
    __studioWriteVoxels(self, lo, hi, mats, occs) {
      const [n, o] = voxelBox(lo, hi), M = grid3(mats, n, 'materials'), O = grid3(occs, n, 'occupancy');
      for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
        const m = terrainMaterial(M[i][j][k]), oc = +O[i][j][k] || 0;
        self.voxels.set(o[0] + i, o[1] + j, o[2] + k, m === 'Air' ? 0 : oc, MATERIAL_INDEX[m]);
      }
      terrainChanged(self); return [];
    },
    // Channels: SolidMaterial and SolidOccupancy (a cell's own, when it isn't water), LiquidOccupancy (a water cell's).
    // OURS: a cell holds one material here, so writing both a solid and liquid keeps whichever is fuller.
    __studioReadVoxelChannels(self, lo, hi, ids) {
      const want = new Set((ids instanceof LuaTable ? ids.list() : ids || []).map(String)), [mats, occs] = CLASSES.Terrain.methods.__studioReadVoxels(self, lo, hi), out = [];
      for (const id of want) if (!['SolidMaterial', 'SolidOccupancy', 'LiquidOccupancy'].includes(id)) throw new Error(`ReadVoxelChannels: unknown channel ${id}`);
      const map = f => mats.map((mi, i) => mi.map((mj, j) => mj.map((m, k) => f(m.name, occs[i][j][k]))));
      if (want.has('SolidMaterial')) out.push(['SolidMaterial', map((m) => enumItem('Material', m === 'Water' ? 'Air' : m))]);
      if (want.has('SolidOccupancy')) out.push(['SolidOccupancy', map((m, oc) => m === 'Water' ? 0 : oc)]);
      if (want.has('LiquidOccupancy')) out.push(['LiquidOccupancy', map((m, oc) => m === 'Water' ? oc : 0)]);
      return [new LuaTable(out)];
    },
    __studioWriteVoxelChannels(self, lo, hi, channels) {
      const [n, o] = voxelBox(lo, hi), ch = channels instanceof LuaTable ? new Map(channels.entries) : new Map();
      for (const k of ch.keys()) if (!['SolidMaterial', 'SolidOccupancy', 'LiquidOccupancy'].includes(k)) throw new Error(`WriteVoxelChannels: unknown channel ${k}`);
      const g = k => (ch.has(k) ? grid3(ch.get(k), n, k) : null), SM = g('SolidMaterial'), SO = g('SolidOccupancy'), LO = g('LiquidOccupancy');
      for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
        const cur = self.voxels.get(o[0] + i, o[1] + j, o[2] + k), curName = TERRAIN_MATERIALS[cur.mat] || 'Air', water = curName === 'Water';
        let sm = SM ? terrainMaterial(SM[i][j][k]) : water ? 'Air' : curName, so = SO ? +SO[i][j][k] || 0 : water ? 0 : cur.occ, lq = LO ? +LO[i][j][k] || 0 : water ? cur.occ : 0;
        if (sm === 'Air' || sm === 'Water') so = sm === 'Water' ? Math.max(so, lq) : 0;
        if (so >= lq && so > 0) self.voxels.set(o[0] + i, o[1] + j, o[2] + k, so, MATERIAL_INDEX[sm]);
        else self.voxels.set(o[0] + i, o[1] + j, o[2] + k, lq, MATERIAL_INDEX.Water);
      }
      terrainChanged(self); return [];
    },
    __studioFillRegion(self, lo, hi, mat) {
      const [n, o] = voxelBox(lo, hi), m = terrainMaterial(mat);
      for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) self.voxels.set(o[0] + i, o[1] + j, o[2] + k, m === 'Air' ? 0 : 1, MATERIAL_INDEX[m]);
      terrainChanged(self); return [];
    },
    __studioReplaceMaterial(self, lo, hi, from, to) {
      const [n, o] = voxelBox(lo, hi), a = MATERIAL_INDEX[terrainMaterial(from)], b = terrainMaterial(to);
      for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
        const c = self.voxels.get(o[0] + i, o[1] + j, o[2] + k);
        if (c.occ > 0 && c.mat === a) self.voxels.set(o[0] + i, o[1] + j, o[2] + k, b === 'Air' ? 0 : c.occ, MATERIAL_INDEX[b]);
      }
      terrainChanged(self); return [];
    },
    // CopyRegion: the filled cells from cell lo to hi (both included), kept by their offset from lo.
    __studioCopyRegion(self, lo, hi) {
      const a = [lo.x, lo.y, lo.z].map(Math.floor), b = [hi.x, hi.y, hi.z].map(Math.floor), cells = new Map();
      for (const [key, c] of self.voxels.chunks) {
        const [cx, cy, cz] = key.split(',').map(Number);
        for (let i = 0; i < c.occ.length; i++) {
          if (!c.occ[i]) continue;
          const x = cx * 16 + (i % 16), y = cy * 16 + (Math.floor(i / 16) % 16), z = cz * 16 + Math.floor(i / 256);
          if (x >= a[0] && x <= b[0] && y >= a[1] && y <= b[1] && z >= a[2] && z <= b[2]) cells.set(`${x - a[0]},${y - a[1]},${z - a[2]}`, [c.occ[i] / 255, c.mat[i]]);
        }
      }
      const r = new Instance(self.dm, 'TerrainRegion');
      r.cells = cells; r.size = b.map((v, i) => Math.max(0, v - a[i] + 1));
      r.props.SizeInCells = new V3(...r.size);
      return [r];
    },
    // PasteRegion: its cells with their lowest corner at the cell `corner`; pasteEmptyCells: its empty cells empty the
    // terrain there too (only where there is terrain to empty).
    __studioPasteRegion(self, r, corner, empty) {
      if (!(r instanceof Instance) || r.ClassName !== 'TerrainRegion' || !r.cells) throw new Error('Unable to cast value to TerrainRegion');
      const o = [corner.x, corner.y, corner.z].map(Math.floor), n = r.size;
      if (empty) for (const [key, c] of [...self.voxels.chunks]) {
        const [cx, cy, cz] = key.split(',').map(Number);
        for (let i = 0; i < c.occ.length; i++) {
          if (!c.occ[i]) continue;
          const x = cx * 16 + (i % 16), y = cy * 16 + (Math.floor(i / 16) % 16), z = cz * 16 + Math.floor(i / 256), d = [x - o[0], y - o[1], z - o[2]];
          if (d.every((v, a) => v >= 0 && v < n[a]) && !r.cells.has(d.join())) self.voxels.set(x, y, z, 0, 0);
        }
      }
      for (const [key, [occ, mat]] of r.cells) { const d = key.split(',').map(Number); self.voxels.set(o[0] + d[0], o[1] + d[1], o[2] + d[2], occ, mat); }
      terrainChanged(self); return [];
    },
    GetMaterialColor(self, mat) { const c = self.voxels.colors[terrainMaterial(mat)]; if (!c) throw new Error('Material has no colour'); return [new C3(c[0] / 255, c[1] / 255, c[2] / 255)]; },
    SetMaterialColor(self, mat, col) { const name = terrainMaterial(mat); if (!(col instanceof C3)) throw new Error('Unable to cast value to Color3'); self.voxels.colors[name] = [col.r * 255, col.g * 255, col.b * 255].map(Math.round); for (const k of self.voxels.chunks.keys()) self.voxels.dirty.add(k); terrainChanged(self); return []; },
  },
});
// TerrainRegion (classes/TerrainRegion.yaml): a copy of Terrain cells (Terrain:CopyRegion), pasted back by PasteRegion.
// IsSmooth: always (only smooth terrain here). ConvertToSmooth: for plugins (nothing to convert).
defineClass('TerrainRegion', 'Instance', { props: { IsSmooth: ['bool', true], SizeInCells: ['Vector3', [0, 0, 0]] }, methods: { ConvertToSmooth() { return []; } } });
defineClass('FormFactorPart', 'BasePart', { creatable: false });
defineClass('Part', 'FormFactorPart', { props: { Shape: ['Enum.PartType', 'Block'] } });
// A new instance's Name is its ClassName, but for these (Roblox names a new SpecialMesh "Mesh", as in every
// character's head; the others: UNSURE, as Studio is commonly seen to show them).
const DEFAULT_NAMES = { SpecialMesh: 'Mesh', BlockMesh: 'Mesh', CylinderMesh: 'Mesh', FileMesh: 'Mesh' };
// Meshes (classes/DataModelMesh.yaml, BevelMesh, BlockMesh, CylinderMesh, FileMesh, SpecialMesh): under a BasePart
// the first one changes how the part looks, never its collisions (runtime/world.js special). Offset moves the look from
// the part's centre, Scale sizes it (by MeshType, DataModelMesh.Scale's rules), VertexColor tints a FileMesh's
// texture. MeshContent and TextureContent (Content values) aren't here; MeshId and TextureId are.
defineClass('DataModelMesh', 'Instance', { creatable: false, props: { Offset: ['Vector3', [0, 0, 0]], Scale: ['Vector3', [1, 1, 1]], VertexColor: ['Vector3', [1, 1, 1]] } });
defineClass('BevelMesh', 'DataModelMesh', { creatable: false });
defineClass('BlockMesh', 'BevelMesh');
defineClass('CylinderMesh', 'BevelMesh');
defineClass('FileMesh', 'DataModelMesh', { props: { MeshId: ['string', ''], TextureId: ['string', ''] } });
defineClass('SpecialMesh', 'FileMesh', { props: { MeshType: ['Enum.MeshType', 'Head'] } });
// SpawnLocation (classes/SpawnLocation.yaml): who may spawn on it (runtime/players.js spawnPoint): Enabled, and Neutral
// or its TeamColor the player's; AllowTeamChangeOnTouch: a touching character's player takes its TeamColor and Neutral.
// Duration: the spawn ForceField's seconds (runtime/players.js). TeamColor's default: UNSURE (Medium stone grey).
defineClass('SpawnLocation', 'Part', { props: { AllowTeamChangeOnTouch: ['bool', false], Duration: ['number', 10], Enabled: ['bool', true], Neutral: ['bool', true], TeamColor: ['BrickColor', 194] } });
// Seat (classes/Seat.yaml) and VehicleSeat (VehicleSeat.yaml), run by runtime/players.js (seats): a character touching
// one that isn't Disabled and has no Occupant sits on it: a Weld named SeatWeld in the seat (Part0 the seat, Part1 the
// HumanoidRootPart, "welded 2 studs above the seat": C0 (0, 0.5, 0), C1 (0, -1.5, 0), OURS the split), Occupant its
// Humanoid, Humanoid.Sit true and SeatPart the seat, Seated(true, seat). Jumping, the SeatWeld gone, Sit set false or
// the seat Disabled gets it up: Seated(false, nil), and that seat won't take it again for 3 s ("currently 3 seconds",
// per character per seat). Sit(humanoid) seats it (OURS: cooldown or not, if the seat is free). VehicleSeat, while its
// occupant drives: Throttle / Steer (-1, 0, 1) and ThrottleFloat / SteerFloat from the movement input (forward /
// right), back to 0 when no one sits; it drives the HingeConstraints between its assembly and parts outside it
// (AreHingesDetected counts them): a Motor's AngularVelocity rolls its wheel at ThrottleFloat x MaxSpeed studs/s
// along the seat's front, with torque to reach it at Torque x 2 studs/s/s (OURS); a Servo's TargetAngle turns
// SteerFloat x 30 degrees x TurnSpeed (at most 45; OURS). HeadsUpDisplay: the speed bar (runtime/vehiclehud.js).
const sitMethod = { Sit(self, hum) { if (hum instanceof Instance && hum.ClassName === 'Humanoid' && self.dm.hooks.sit) self.dm.hooks.sit(self, hum); return []; } };
defineClass('Seat', 'Part', { props: { Disabled: ['bool', false], Occupant: ['Instance', null] }, methods: sitMethod });
defineClass('VehicleSeat', 'BasePart', {
  props: {
    AreHingesDetected: ['number', 0], Disabled: ['bool', false], HeadsUpDisplay: ['bool', true], MaxSpeed: ['number', 25], Occupant: ['Instance', null],
    Steer: ['number', 0], SteerFloat: ['number', 0], Throttle: ['number', 0], ThrottleFloat: ['number', 0], Torque: ['number', 10], TurnSpeed: ['number', 1],
  },
  methods: sitMethod,
});
// A wedge: its sloped face is the front (-Z), rising to the back (+Z) top edge.
defineClass('WedgePart', 'FormFactorPart');
// CornerWedgePart (classes/CornerWedgePart.yaml): a pyramid on the part's bottom face, its apex over the front-right corner
// (centerOfMass, below; runtime/world.js wedgeMesh). Its size: BasePart's default (UNSURE: Roblox's isn't listed).
defineClass('CornerWedgePart', 'BasePart');
// TrussPart (classes/TrussPart.yaml): a lattice characters climb (runtime/character.js), colliding as its box. Its size
// is 2 x 2 x n, n a multiple of 2 up to 512 (the docs; OURS: any one axis is the long one, each rounded to its
// nearest multiple of 2, the other two 2). Defaults from rbx-dom (Size 2, 2, 2).
defineClass('TrussPart', 'BasePart', { props: { Size: ['Vector3', [2, 2, 2]], Style: ['Enum.Style', 'AlternatingSupports'] } });
export function trussSize(v) {
  const r = x => Math.min(512, Math.max(2, Math.round(x / 2) * 2)), a = [r(v.x), r(v.y), r(v.z)], long = a.indexOf(Math.max(...a));
  return new V3(...a.map((x, i) => (i === long ? x : 2)));
}
// Meshes from glTF 2.0 files, drawn by runtime/world.js through runtime/gltf.js
// (checked against Khronos's goldens: mashup-research/GLTF_FIDELITY_2026-10-09.md).
// Roblox's names and semantics: Size stretches the mesh's own bounding box
// (MeshSize, read-only); CollisionFidelity picks the collider. Beyond Roblox:
// scripts may set MeshId at run time (Roblox lets only Studio set it), MeshId
// takes a URL to a .glb/.gltf (no asset ids here), and the file's own PBR
// materials are kept (Roblox needs a SurfaceAppearance for that). Files are in
// glTF's metres, converted at Roblox's 1 stud = 0.28 m.
// CollisionPrecision (classes/TriangleMeshPart.yaml): with CollisionFidelity Tunable, 0 "favors maximum performance with
// the simplest collision mesh", 1 "maximum precision" (runtime/world.js: below 0.5 a hull, else as Default; OURS, as
// is the default 0.5); written only by Studio. FluidFidelity: the geometry aerodynamic forces use (OURS: kept; the
// fluid forces here use the part's box).
// MeshOffset (OURS, hidden like MeshData): where the mesh's box sits in the part's own space, at MeshSize's scale (Size
// stretches it with the mesh). Zero for every part but GeometryService's results, which keep the main part's CFrame
// with their geometry where it was ("their PVInstance.Origin positions are the same as the main part's ... the (0, 0, 0)
// of a returned part is not necessarily at the center of its body": create.roblox.com/docs/parts/solid-modeling).
// boxCFrame(part) is the centre of the part's box.
defineClass('TriangleMeshPart', 'BasePart', { creatable: false, props: { CollisionFidelity: ['Enum.CollisionFidelity', 'Default'], MeshSize: ['Vector3', [0, 0, 0]], CollisionPrecision: ['number', 0.5], FluidFidelity: ['Enum.FluidFidelity', 'Automatic'], MeshOffset: ['Vector3', [0, 0, 0]] } });
// MeshData is the studio's own (Roblox's nearest is EditableMesh): an editable
// mesh from the modeling kernel (web/modeling/), drawn instead of MeshId's file.
// ApplyMesh(source) (classes/MeshPart.yaml): "Overwrites the MeshContent, TextureContent, and collision geometry
// properties of this MeshPart from the given source": MeshContent (MeshId), TextureContent (TextureID), RenderFidelity,
// CollisionFidelity, FluidFidelity and MeshSize; here also MeshData (the studio's editable mesh). The part keeps its
// Size (the mesh scales to it); its collision geometry follows (runtime/world.js rebuilds the body).
defineClass('MeshPart', 'TriangleMeshPart', {
  props: { MeshId: ['string', ''], TextureID: ['string', ''], DoubleSided: ['bool', false], RenderFidelity: ['Enum.RenderFidelity', 'Automatic'], MeshData: ['string', ''], PartColors: ['string', ''] },
  methods: {
    ApplyMesh(self, src) {
      if (!(src instanceof Instance) || src.ClassName !== 'MeshPart') throw new Error('ApplyMesh: a MeshPart was expected');
      self.userSized = true;
      for (const k of ['MeshId', 'TextureID', 'RenderFidelity', 'CollisionFidelity', 'FluidFidelity', 'MeshData', 'MeshOffset', 'PartColors']) self.dm.set(self, k, scriptValue(src, k));
      for (const k of ['MeshContent', 'TextureContent']) { const o = src.contentObj && src.contentObj[k]; if (o) (self.contentObj || (self.contentObj = {}))[k] = o; else if (self.contentObj) delete self.contentObj[k]; }
      const ms = src.props.MeshSize;
      if (ms && !sameValue(self.props.MeshSize, ms)) { self.props.MeshSize = new V3(ms.x, ms.y, ms.z); self.dm.notify(self, 'MeshSize'); self.dm.fire(self, 'Changed', ['MeshSize']); }
      return [];
    },
  },
});
// Solid modelling's results (web/modeling/csg.js): drawn and collided like an editable MeshPart
// from MeshData (the result in studs, about its extent's centre; Roblox keeps its own MeshData and
// ChildData hidden too). ChildData holds the source parts, for Studio's Separate; PartColors (ours)
// each source part's colour, shown unless UsePartColor.
// SubstituteGeometry(source) (classes/PartOperation.yaml): this operation takes another's geometry, keeping its own
// properties, attributes, tags and children (GeometryService's results swapped in without "flicker"). Here: the mesh,
// its colours and source parts, and the Size it's drawn at (OURS: Size goes with the geometry, so it draws as the source
// does).
defineClass('PartOperation', 'TriangleMeshPart', {
  creatable: false,
  props: { UsePartColor: ['bool', false], RenderFidelity: ['Enum.RenderFidelity', 'Automatic'], SmoothingAngle: ['number', 0], TriangleCount: ['number', 0], MeshData: ['string', ''], ChildData: ['string', ''], PartColors: ['string', ''] },
  methods: {
    SubstituteGeometry(self, src) {
      if (!(src instanceof Instance) || !isA(src.ClassName, 'PartOperation')) throw new Error('SubstituteGeometry: a PartOperation was expected');
      for (const k of ['MeshSize', 'MeshOffset', 'Size', 'PartColors', 'ChildData', 'TriangleCount', 'MeshData']) self.dm.set(self, k, src.props[k]);
      return [];
    },
  },
});
defineClass('UnionOperation', 'PartOperation');
defineClass('NegateOperation', 'PartOperation');
defineClass('IntersectOperation', 'PartOperation');
function solidModel(self, op, parts, cf, rf) {
  const list = parts instanceof LuaTable ? parts.list() : Array.isArray(parts) ? parts : null;
  if (!list) throw new Error('Unable to cast value to Objects');
  if (!self.dm.hooks.csg) throw new Error('Solid modelling is not available here');
  const opts = { collisionFidelity: cf == null ? 'Default' : enumName(cf), renderFidelity: rf == null ? 'Automatic' : enumName(rf) };
  // Worked out before yielding, so a failure is an error in the calling script (as Roblox raises one);
  // the result comes back when the thread resumes, as a yielding call's does.
  const result = self.dm.hooks.csg(op, self, list, opts);
  return self.dm.async(self, Promise.resolve([result]));
}
// GeometryService (classes/GeometryService.yaml; the work: web/modeling/geometry.js, through dm.hooks.geometry, set by
// runtime/world.js as hooks.csg is). The Async calls yield and return their results when the thread resumes; a bad
// input is an error in the calling script. Options come as dictionaries (enum items, booleans, numbers, Vector3s).
const geometryOf = self => { if (!self.dm.hooks.geometry) throw new Error('Solid modelling is not available here'); return self.dm.hooks.geometry; };
const optionsOf = o => {
  const out = {};
  if (o == null) return out;
  if (!(o instanceof LuaTable)) throw new Error('options must be a dictionary');
  for (const [k, v] of o.entries) if (typeof k === 'string') out[k] = v instanceof EnumItem ? v.name : v;
  return out;
};
const partsArg = (v, what) => { if (!(v instanceof LuaTable) && !Array.isArray(v)) throw new Error(`${what}: an array of parts was expected`); return listOf(v); };
const geoList = a => new LuaTable(a.map((v, i) => [i + 1, Array.isArray(v) ? geoList(v) : v]));
const geoDict = o => new LuaTable(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));
const geoLater = (self, v) => self.dm.async(self, Promise.resolve([v]));
defineClass('GeometryService', 'Instance', {
  creatable: false, service: true,
  methods: {
    UnionAsync(self, part, parts, o) { return geoLater(self, geoList(geometryOf(self).operateAll(self.dm, 'union', part, partsArg(parts, 'UnionAsync'), optionsOf(o)))); },
    SubtractAsync(self, part, parts, o) { return geoLater(self, geoList(geometryOf(self).operateAll(self.dm, 'subtract', part, partsArg(parts, 'SubtractAsync'), optionsOf(o)))); },
    IntersectAsync(self, part, parts, o) { return geoLater(self, geoList(geometryOf(self).operateAll(self.dm, 'intersect', part, partsArg(parts, 'IntersectAsync'), optionsOf(o)))); },
    SplitApartAsync(self, parts, o) { return geoLater(self, geoList(geometryOf(self).splitApart(self.dm, partsArg(parts, 'SplitApartAsync'), optionsOf(o)).map(geoDict))); },
    FragmentAsync(self, part, sites, o) {
      const list = partsArg(sites, 'FragmentAsync').map(s => s instanceof LuaTable ? listOf(s) : s);
      return geoLater(self, geoList(geometryOf(self).fragment(self.dm, part, list, optionsOf(o)).map(geoDict)));
    },
    GenerateFragmentSites(self, part, o) {
      const opts = optionsOf(o);
      return [geoList(geometryOf(self).fragmentSites(part, opts, Math.random, w => self.dm.output ? self.dm.output(w, 1) : console.warn(w)))];
    },
    SweepPartAsync(self, part, cframes, o) { return geoLater(self, geometryOf(self).sweep(self.dm, part, partsArg(cframes, 'SweepPartAsync'), optionsOf(o))); },
    CalculateConstraintsToPreserve(self, source, dest, o) {
      return [geoList(geometryOf(self).constraintsToPreserve(self.dm, source, partsArg(dest, 'CalculateConstraintsToPreserve'), optionsOf(o)).map(geoDict))];
    },
  },
});
// EditableImage (classes/EditableImage.yaml): an image made and drawn by scripts (the pixels and drawing: web/editable/
// image.js), shown wherever an image Content property takes Content.fromObject(it). Size (read-only) in pixels; Draw*
// take a Color3 and a transparency; Read/WritePixelsBuffer RGBA bytes (with alpha). Destroy frees it; afterwards its
// methods are errors. OURS: an Instance here (an Object in Roblox); the error messages' words.
const imgOf = (self, what) => { if (!self.pixels) throw new Error(`${what}: the EditableImage has been destroyed`); return self.pixels; };
const v2 = (v, what, name) => { if (!(v instanceof V2)) throw new Error(`${what}: ${name} must be a Vector2`); return v; };
const c3 = (v, what) => { if (!(v instanceof C3)) throw new Error(`${what}: color must be a Color3`); return v; };
const tr = (v, what) => { if (v === null || v === undefined) return 0; if (typeof v !== 'number') throw new Error(`${what}: transparency must be a number`); return Math.min(1, Math.max(0, v)); };
const en_ = (v, type, d) => { const n = v === null || v === undefined ? d : enumName(v); if (!(type in ENUMS) || !(n in ENUMS[type])) throw new Error(`Invalid value for Enum.${type}`); return n; };
const otherImage = (v, what) => { if (!(v instanceof Instance) || v.ClassName !== 'EditableImage' || !v.pixels) throw new Error(`${what}: an EditableImage was expected`); return v.pixels; };
function region(self, pos, size, what) {
  const P = imgOf(self, what); v2(pos, what, 'position'); v2(size, what, 'size');
  const x = Math.round(pos.x), y = Math.round(pos.y), w = Math.round(size.x), h = Math.round(size.y);
  if (w < 1 || h < 1 || x < 0 || y < 0 || x + w > P.w || y + h > P.h) throw new Error(`${what}: the region must lie within the image's ${P.w}x${P.h} pixels`);
  return [P, x, y, w, h];
}
const touchedImage = self => { self.dm.notify(self, 'Pixels'); };
defineClass('EditableImage', 'Instance', {
  creatable: false,
  props: { Size: ['Vector2', [0, 0]] },
  methods: {
    DrawCircle(self, center, radius, color, transparency, combine, aa, alphaType) {
      const P = imgOf(self, 'DrawCircle'), w = 'DrawCircle'; v2(center, w, 'center');
      if (typeof radius !== 'number') throw new Error('DrawCircle: radius must be a number');
      P.circle(center.x, center.y, Math.trunc(radius), c3(color, w), 1 - tr(transparency, w), en_(combine, 'ImageCombineType', 'Overwrite'), en_(aa, 'AntiAliasing', 'Enabled') === 'Enabled', en_(alphaType, 'ImageAlphaType', 'Default'));
      touchedImage(self); return [];
    },
    DrawLine(self, a, b, color, transparency, combine, aa, alphaType) {
      const P = imgOf(self, 'DrawLine'), w = 'DrawLine'; v2(a, w, 'p1'); v2(b, w, 'p2');
      P.line(a.x, a.y, b.x, b.y, c3(color, w), 1 - tr(transparency, w), en_(combine, 'ImageCombineType', 'Overwrite'), en_(aa, 'AntiAliasing', 'Enabled') === 'Enabled', en_(alphaType, 'ImageAlphaType', 'Default'));
      touchedImage(self); return [];
    },
    DrawRectangle(self, pos, size, color, transparency, combine, alphaType) {
      const P = imgOf(self, 'DrawRectangle'), w = 'DrawRectangle'; v2(pos, w, 'position'); v2(size, w, 'size');
      P.rect(pos.x, pos.y, size.x, size.y, c3(color, w), 1 - tr(transparency, w), en_(combine, 'ImageCombineType', 'Overwrite'), en_(alphaType, 'ImageAlphaType', 'Default'));
      touchedImage(self); return [];
    },
    DrawImage(self, pos, image, combine, alphaType) {
      const P = imgOf(self, 'DrawImage'); v2(pos, 'DrawImage', 'position');
      P.image(pos.x, pos.y, otherImage(image, 'DrawImage'), en_(combine, 'ImageCombineType', 'AlphaBlend'), en_(alphaType, 'ImageAlphaType', 'Default'));
      touchedImage(self); return [];
    },
    DrawImageTransformed(self, pos, scale, rotation, image, options) {
      const P = imgOf(self, 'DrawImageTransformed'), w = 'DrawImageTransformed'; v2(pos, w, 'position'); v2(scale, w, 'scale');
      if (typeof rotation !== 'number') throw new Error('DrawImageTransformed: rotation must be a number');
      const src = otherImage(image, w), o = new Map(options instanceof LuaTable ? options.entries : []);
      P.imageTransformed(pos.x, pos.y, scale.x, scale.y, rotation, src, {
        mode: en_(o.get('CombineType'), 'ImageCombineType', 'AlphaBlend'), sampling: en_(o.get('SamplingMode'), 'ResamplerMode', 'Default'),
        pivot: o.has('PivotPoint') ? v2(o.get('PivotPoint'), w, 'PivotPoint') : null, at: en_(o.get('AlphaBlendType'), 'ImageAlphaType', 'Default'),
      });
      touchedImage(self); return [];
    },
    ReadPixelsBuffer(self, pos, size) { const [P, x, y, w, h] = region(self, pos, size, 'ReadPixelsBuffer'); return [new BufferV(P.read(x, y, w, h))]; },
    WritePixelsBuffer(self, pos, size, buf) {
      const [P, x, y, w, h] = region(self, pos, size, 'WritePixelsBuffer');
      if (!(buf instanceof BufferV)) throw new Error('WritePixelsBuffer: a buffer was expected');
      if (buf.bytes.length !== w * h * 4) throw new Error(`WritePixelsBuffer: the buffer must hold ${w * h * 4} bytes (${w}x${h} pixels, 4 each), not ${buf.bytes.length}`);
      P.write(x, y, w, h, buf.bytes); touchedImage(self); return [];
    },
    Destroy(self) { self.pixels = null; self.dm.destroy(self); return []; },
  },
});
export function newEditableImage(dm, w, h, data = null) {
  const e = new Instance(dm, 'EditableImage');
  e.props.Name = 'EditableImage'; e.props.Size = new V2(w, h); e.pixels = new PixelImage(w, h, data);
  return e;
}
const imageSize = (options, what) => {
  const o = new Map(options instanceof LuaTable ? options.entries : []), S = o.has('Size') ? o.get('Size') : new V2(512, 512);
  if (!(S instanceof V2)) throw new Error(`${what}: Size must be a Vector2`);
  const w = Math.round(S.x), h = Math.round(S.y);
  if (w < 1 || h < 1 || w > IMAGE_MAX || h > IMAGE_MAX) throw new Error(`${what}: Size must be between 1 and ${IMAGE_MAX} on each side`);
  return [w, h, o];
};
// EditableMesh (classes/EditableMesh.yaml): geometry made and changed by scripts (web/editable/mesh.js), shown by a
// MeshPart whose MeshContent holds it (AssetService:CreateMeshPartAsync(Content.fromObject(mesh)), ApplyMesh; drawn by
// runtime/world.js, again when it changes). Positions in the mesh's own space; the part scales them by Size / MeshSize.
// IDs are numbers (OURS: see mesh.js). Bones are kept (names, parents, bind CFrames, vertices' bones and weights) but
// don't deform the mesh yet (OURS); FACS poses aren't here. Destroy frees it; afterwards its methods are errors.
const meshOf = (self, what) => { if (!self.editMesh) throw new Error(`${what}: the EditableMesh has been destroyed`); return self.editMesh; };
const arr3 = (v, what) => { if (!(v instanceof V3)) throw new Error(`${what}: a Vector3 was expected`); return [v.x, v.y, v.z]; };
const toV3 = a => new V3(a[0], a[1], a[2]);
const ids = (v, what) => { const l = v instanceof LuaTable ? v.list() : Array.isArray(v) ? v : null; if (!l) throw new Error(`${what}: an array of IDs was expected`); return l; };
const changedMesh = self => { self.dm.notify(self, 'MeshGeometry'); };
const ATTR = { Vertex: 'v', Normal: 'n', UV: 'u', Color: 'c' };
const attrMap = (M, a) => ({ v: M.verts, n: M.normals, u: M.uvs, c: M.colors })[a];
const attrName = a => enumName(a);
// (the per-corner ids of one kind on faces using an id, or vertices using it)
function facesWith(M, id, kinds = ['v', 'n', 'u', 'c']) { const out = []; for (const [f, F] of M.faces) if (kinds.some(k => F[k].includes(id))) out.push(f); return out; }
function vertsWith(M, id, kinds = ['n', 'u', 'c']) { const out = new Set(); for (const F of M.faces.values()) F.v.forEach((v, k) => { if (kinds.some(x => F[x][k] === id)) out.add(v); }); return [...out]; }
const vertexAttrs = (M, v, k) => { const out = []; for (const f of M.vfaces.get(v) || []) { const F = M.faces.get(f), i = F.v.indexOf(v); if (i >= 0 && !out.includes(F[k][i])) out.push(F[k][i]); } return out; };
const boneOf = (M, b, what) => M.need(M.bones, b, what, 'bone');
defineClass('EditableMesh', 'Instance', {
  creatable: false,
  props: { FixedSize: ['bool', false] },
  methods: {
    AddVertex(self, p) { const r = meshOf(self, 'AddVertex').addVertex(arr3(p, 'AddVertex')); changedMesh(self); return [r]; },
    AddNormal(self, n) { const r = meshOf(self, 'AddNormal').addNormal(n === null || n === undefined ? null : arr3(n, 'AddNormal')); changedMesh(self); return [r]; },
    AddUV(self, uv) { if (!(uv instanceof V2)) throw new Error('AddUV: a Vector2 was expected'); const r = meshOf(self, 'AddUV').addUV([uv.x, uv.y]); return [r]; },
    AddColor(self, c, a) { if (!(c instanceof C3)) throw new Error('AddColor: a Color3 was expected'); const r = meshOf(self, 'AddColor').addColor([c.r, c.g, c.b], typeof a === 'number' ? a : 1); return [r]; },
    AddFace(self, ...vids) { const r = meshOf(self, 'AddFace').addFace(vids.filter(v => v !== null && v !== undefined)); changedMesh(self); return [r]; },
    AddTriangle(self, a, b, c) { const r = meshOf(self, 'AddTriangle').addFace([a, b, c], 'AddTriangle'); changedMesh(self); return [r]; },
    RemoveFace(self, f) { meshOf(self, 'RemoveFace').removeFace(f); changedMesh(self); return []; },
    RemoveUnused(self) { return [meshOf(self, 'RemoveUnused').removeUnused()]; },
    Clear(self) { meshOf(self, 'Clear').clear(); changedMesh(self); return []; },
    Triangulate(self) { meshOf(self, 'Triangulate').triangulate(); changedMesh(self); return []; },
    MergeVertices(self, tol) { const m = meshOf(self, 'MergeVertices').mergeVertices(typeof tol === 'number' ? tol : 0); changedMesh(self); return [new LuaTable([...m])]; },
    IdDebugString(self, id) { return [meshOf(self, 'IdDebugString').debug(id)]; },
    GetPosition(self, v) { return [toV3(meshOf(self, 'GetPosition').need(self.editMesh.verts, v, 'GetPosition', 'vertex').p)]; },
    SetPosition(self, v, p) { const M = meshOf(self, 'SetPosition'); M.need(M.verts, v, 'SetPosition', 'vertex').p = arr3(p, 'SetPosition'); M.touch(); changedMesh(self); return []; },
    __SetPosition(self, v, p) { return CLASSES.EditableMesh.methods.SetPosition(self, v, p); }, // (luau/lib_callbacks.h: ContextActionService's SetPosition is written in Luau)
    GetNormal(self, n) { const M = meshOf(self, 'GetNormal'); return [M.normals.has(n) ? toV3(M.normalOf(n)) : null]; },
    SetNormal(self, n, v) { const M = meshOf(self, 'SetNormal'); M.need(M.normals, n, 'SetNormal', 'normal').n = arr3(v, 'SetNormal'); M.touch(); changedMesh(self); return []; },
    ResetNormal(self, n) { const M = meshOf(self, 'ResetNormal'); M.need(M.normals, n, 'ResetNormal', 'normal').n = null; M.touch(); changedMesh(self); return []; },
    GetUV(self, u) { const M = meshOf(self, 'GetUV'), v = M.uvs.get(u); return [v ? new V2(v[0], v[1]) : null]; },
    SetUV(self, u, uv) { const M = meshOf(self, 'SetUV'); M.need(M.uvs, u, 'SetUV', 'UV'); if (!(uv instanceof V2)) throw new Error('SetUV: a Vector2 was expected'); M.uvs.set(u, [uv.x, uv.y]); M.touch(); changedMesh(self); return []; },
    GetColor(self, c) { const M = meshOf(self, 'GetColor'), v = M.colors.get(c); return [v ? new C3(...v.c) : null]; },
    SetColor(self, c, col) { const M = meshOf(self, 'SetColor'); if (!(col instanceof C3)) throw new Error('SetColor: a Color3 was expected'); M.need(M.colors, c, 'SetColor', 'color').c = [col.r, col.g, col.b]; M.touch(); changedMesh(self); return []; },
    GetColorAlpha(self, c) { const M = meshOf(self, 'GetColorAlpha'), v = M.colors.get(c); return [v ? v.a : null]; },
    SetColorAlpha(self, c, a) { const M = meshOf(self, 'SetColorAlpha'); M.need(M.colors, c, 'SetColorAlpha', 'color').a = Math.min(1, Math.max(0, +a || 0)); M.touch(); changedMesh(self); return []; },
    GetVertices(self) { return [[...meshOf(self, 'GetVertices').verts.keys()]]; },
    GetFaces(self) { return [[...meshOf(self, 'GetFaces').faces.keys()]]; },
    GetNormals(self) { return [[...meshOf(self, 'GetNormals').normals.keys()]]; },
    GetUVs(self) { return [[...meshOf(self, 'GetUVs').uvs.keys()]]; },
    GetColors(self) { return [[...meshOf(self, 'GetColors').colors.keys()]]; },
    GetFaceVertices(self, f) { const M = meshOf(self, 'GetFaceVertices'); return [[...M.need(M.faces, f, 'GetFaceVertices', 'face').v]]; },
    GetFaceNormals(self, f) { const M = meshOf(self, 'GetFaceNormals'); return [[...M.need(M.faces, f, 'GetFaceNormals', 'face').n]]; },
    GetFaceUVs(self, f) { const M = meshOf(self, 'GetFaceUVs'); return [[...M.need(M.faces, f, 'GetFaceUVs', 'face').u]]; },
    GetFaceColors(self, f) { const M = meshOf(self, 'GetFaceColors'); return [[...M.need(M.faces, f, 'GetFaceColors', 'face').c]]; },
    SetFaceVertices(self, f, l) { meshOf(self, 'SetFaceVertices').setFaceVertices(f, ids(l, 'SetFaceVertices')); changedMesh(self); return []; },
    SetFaceNormals(self, f, l) { const M = meshOf(self, 'SetFaceNormals'); M.setFaceAttr(f, 'n', ids(l, 'SetFaceNormals'), M.normals, 'Normal'); changedMesh(self); return []; },
    SetFaceUVs(self, f, l) { const M = meshOf(self, 'SetFaceUVs'); M.setFaceAttr(f, 'u', ids(l, 'SetFaceUVs'), M.uvs, 'UV'); changedMesh(self); return []; },
    SetFaceColors(self, f, l) { const M = meshOf(self, 'SetFaceColors'); M.setFaceAttr(f, 'c', ids(l, 'SetFaceColors'), M.colors, 'Color'); changedMesh(self); return []; },
    GetVertexFaces(self, v) { const M = meshOf(self, 'GetVertexFaces'); M.need(M.verts, v, 'GetVertexFaces', 'vertex'); return [[...(M.vfaces.get(v) || [])]]; },
    GetVertexNormals(self, v) { return [vertexAttrs(meshOf(self, 'GetVertexNormals'), v, 'n')]; },
    GetVertexUVs(self, v) { return [vertexAttrs(meshOf(self, 'GetVertexUVs'), v, 'u')]; },
    GetVertexColors(self, v) { return [vertexAttrs(meshOf(self, 'GetVertexColors'), v, 'c')]; },
    GetVertexFaceNormal(self, v, f) { const [F, k] = meshOf(self, 'GetVertexFaceNormal').vertexFace(v, f, 'n', 'GetVertexFaceNormal'); return [F.n[k]]; },
    GetVertexFaceUV(self, v, f) { const [F, k] = meshOf(self, 'GetVertexFaceUV').vertexFace(v, f, 'u', 'GetVertexFaceUV'); return [F.u[k]]; },
    GetVertexFaceColor(self, v, f) { const [F, k] = meshOf(self, 'GetVertexFaceColor').vertexFace(v, f, 'c', 'GetVertexFaceColor'); return [F.c[k]]; },
    SetVertexFaceNormal(self, v, f, id) { const M = meshOf(self, 'SetVertexFaceNormal'), [F, k] = M.vertexFace(v, f, 'n', 'SetVertexFaceNormal'); M.need(M.normals, id, 'SetVertexFaceNormal', 'normal'); F.n[k] = id; M.touch(); changedMesh(self); return []; },
    SetVertexFaceUV(self, v, f, id) { const M = meshOf(self, 'SetVertexFaceUV'), [F, k] = M.vertexFace(v, f, 'u', 'SetVertexFaceUV'); M.need(M.uvs, id, 'SetVertexFaceUV', 'UV'); F.u[k] = id; M.touch(); changedMesh(self); return []; },
    SetVertexFaceColor(self, v, f, id) { const M = meshOf(self, 'SetVertexFaceColor'), [F, k] = M.vertexFace(v, f, 'c', 'SetVertexFaceColor'); M.need(M.colors, id, 'SetVertexFaceColor', 'color'); F.c[k] = id; M.touch(); changedMesh(self); return []; },
    GetFacesWithAttribute(self, id) { return [facesWith(meshOf(self, 'GetFacesWithAttribute'), id)]; },
    GetFacesWithNormal(self, id) { return [facesWith(meshOf(self, 'GetFacesWithNormal'), id, ['n'])]; },
    GetFacesWithUV(self, id) { return [facesWith(meshOf(self, 'GetFacesWithUV'), id, ['u'])]; },
    GetFacesWithColor(self, id) { return [facesWith(meshOf(self, 'GetFacesWithColor'), id, ['c'])]; },
    GetVerticesWithAttribute(self, id) { return [vertsWith(meshOf(self, 'GetVerticesWithAttribute'), id)]; },
    GetVerticesWithNormal(self, id) { return [vertsWith(meshOf(self, 'GetVerticesWithNormal'), id, ['n'])]; },
    GetVerticesWithUV(self, id) { return [vertsWith(meshOf(self, 'GetVerticesWithUV'), id, ['u'])]; },
    GetVerticesWithColor(self, id) { return [vertsWith(meshOf(self, 'GetVerticesWithColor'), id, ['c'])]; },
    GetAdjacentVertices(self, v) { const M = meshOf(self, 'GetAdjacentVertices'); M.need(M.verts, v, 'GetAdjacentVertices', 'vertex'); return [M.adjacentVertices(v)]; },
    GetAdjacentFaces(self, f) { return [meshOf(self, 'GetAdjacentFaces').adjacentFaces(f)]; },
    GetCenter(self) { const b = meshOf(self, 'GetCenter').bounds(); return [new V3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2)]; },
    GetSize(self) { const b = meshOf(self, 'GetSize').bounds(); return [new V3(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2])]; },
    FindClosestVertex(self, p) { return [meshOf(self, 'FindClosestVertex').closestVertex(arr3(p, 'FindClosestVertex'))]; },
    FindVerticesWithinSphere(self, c, r) { return [meshOf(self, 'FindVerticesWithinSphere').within(arr3(c, 'FindVerticesWithinSphere'), +r || 0)]; },
    RaycastLocal(self, o, d) { const h = meshOf(self, 'RaycastLocal').raycast(arr3(o, 'RaycastLocal'), arr3(d, 'RaycastLocal')); return h ? [h.f, toV3(h.point), toV3(h.bary), h.vs] : [null]; },
    FindClosestPointOnSurface(self, p) { const h = meshOf(self, 'FindClosestPointOnSurface').closestOnSurface(arr3(p, 'FindClosestPointOnSurface')); return h ? [h.f, toV3(h.point), toV3(h.bary), h.vs] : [null]; },
    // Batches (Enum.MeshAttribute).
    BatchAdd(self, attr, data, alphas) {
      const M = meshOf(self, 'BatchAdd'), a = attrName(attr), l = ids(data, 'BatchAdd'), al = alphas === null || alphas === undefined ? null : ids(alphas, 'BatchAdd');
      const out = l.map((v, i) => a === 'Vertex' ? M.addVertex(arr3(v, 'BatchAdd')) : a === 'Normal' ? M.addNormal(v === null ? null : arr3(v, 'BatchAdd')) : a === 'UV' ? M.addUV([v.x, v.y]) : a === 'Color' ? M.addColor([v.r, v.g, v.b], al ? al[i] : 1) : (() => { throw new Error('BatchAdd: Vertex, Normal, UV or Color expected'); })());
      changedMesh(self); return [out];
    },
    BatchGetValues(self, l) {
      const M = meshOf(self, 'BatchGetValues'), list = ids(l, 'BatchGetValues');
      if (!list.length) return [[]];
      const k = M.kind(list[0]);
      if (k === 5) return [list.map(c => { const v = M.need(M.colors, c, 'BatchGetValues', 'color'); return new C3(...v.c); }), list.map(c => M.colors.get(c).a)];
      return [list.map(id => k === 1 ? toV3(M.need(M.verts, id, 'BatchGetValues', 'vertex').p) : k === 3 ? toV3(M.normalOf(id) || [0, 0, 0]) : k === 4 ? new V2(...M.need(M.uvs, id, 'BatchGetValues', 'UV')) : (() => { throw new Error('BatchGetValues: IDs of vertices, normals, UVs or colors expected'); })())];
    },
    BatchSetValues(self, l, values) {
      const M = meshOf(self, 'BatchSetValues'), list = ids(l, 'BatchSetValues'), vals = values === null || values === undefined ? null : ids(values, 'BatchSetValues');
      if (vals && vals.length !== list.length) throw new Error('BatchSetValues: ids and values must be the same length');
      list.forEach((id, i) => {
        const k = M.kind(id), v = vals && vals[i];
        if (k === 1) M.need(M.verts, id, 'BatchSetValues', 'vertex').p = arr3(v, 'BatchSetValues');
        else if (k === 3) M.need(M.normals, id, 'BatchSetValues', 'normal').n = vals ? arr3(v, 'BatchSetValues') : null;
        else if (k === 4) { M.need(M.uvs, id, 'BatchSetValues', 'UV'); M.uvs.set(id, [v.x, v.y]); }
        else if (k === 5) { const C = M.need(M.colors, id, 'BatchSetValues', 'color'); if (typeof v === 'number') C.a = v; else C.c = [v.r, v.g, v.b]; }
      });
      M.touch(); changedMesh(self); return [];
    },
    BatchGetFaceAttributes(self, attr, l) { const M = meshOf(self, 'BatchGetFaceAttributes'), k = ATTR[attrName(attr)]; if (!k) throw new Error('BatchGetFaceAttributes: Vertex, Normal, UV or Color expected'); return [ids(l, 'BatchGetFaceAttributes').map(f => [...M.need(M.faces, f, 'BatchGetFaceAttributes', 'face')[k]])]; },
    BatchSetFaceAttributes(self, l, arrays) {
      const M = meshOf(self, 'BatchSetFaceAttributes'), fs = ids(l, 'BatchSetFaceAttributes'), as = ids(arrays, 'BatchSetFaceAttributes');
      fs.forEach((f, i) => { const a = ids(as[i], 'BatchSetFaceAttributes'), k = M.kind(a[0]); if (k === 1) M.setFaceVertices(f, a); else M.setFaceAttr(f, { 3: 'n', 4: 'u', 5: 'c' }[k], a, attrMap(M, { 3: 'n', 4: 'u', 5: 'c' }[k]), { 3: 'Normal', 4: 'UV', 5: 'Color' }[k]); });
      changedMesh(self); return [];
    },
    BatchGetVertexAttributes(self, attr, l) {
      const M = meshOf(self, 'BatchGetVertexAttributes'), a = attrName(attr);
      return [ids(l, 'BatchGetVertexAttributes').map(v => a === 'Face' ? [...(M.vfaces.get(v) || [])] : a === 'Vertex' ? M.adjacentVertices(v) : vertexAttrs(M, v, ATTR[a]))];
    },
    BatchGetVertexFaceAttributes(self, attr, vl, fl) { const M = meshOf(self, 'BatchGetVertexFaceAttributes'), k = ATTR[attrName(attr)], fs = ids(fl, 'BatchGetVertexFaceAttributes'); return [ids(vl, 'BatchGetVertexFaceAttributes').map((v, i) => { const [F, j] = M.vertexFace(v, fs[i], k, 'BatchGetVertexFaceAttributes'); return F[k][j]; })]; },
    BatchSetVertexFaceAttributes(self, vl, fl, al) {
      const M = meshOf(self, 'BatchSetVertexFaceAttributes'), fs = ids(fl, 'BatchSetVertexFaceAttributes'), as = ids(al, 'BatchSetVertexFaceAttributes');
      ids(vl, 'BatchSetVertexFaceAttributes').forEach((v, i) => { const k = { 3: 'n', 4: 'u', 5: 'c' }[M.kind(as[i])]; if (!k) throw new Error('BatchSetVertexFaceAttributes: normal, UV or color IDs expected'); const [F, j] = M.vertexFace(v, fs[i], k, 'BatchSetVertexFaceAttributes'); F[k][j] = as[i]; });
      M.touch(); changedMesh(self); return [];
    },
    BatchRemove(self, l) { const M = meshOf(self, 'BatchRemove'); for (const f of ids(l, 'BatchRemove')) M.removeFace(f); changedMesh(self); return []; },
    // Bones (kept; they don't deform the mesh yet).
    AddBone(self, props) {
      const M = meshOf(self, 'AddBone'), o = new Map(props instanceof LuaTable ? props.entries : []), name = String(o.get('Name') ?? 'Bone'), parent = o.get('Parent') ?? null;
      if ([...M.bones.values()].some(b => b.name === name)) throw new Error(`AddBone: a bone named ${name} already exists`);
      if (parent !== null) boneOf(M, parent, 'AddBone');
      const id = M.id(6); M.bones.set(id, { name, parent, cf: o.get('CFrame') instanceof CF ? o.get('CFrame') : new CF(), virtual: !!o.get('Virtual') });
      return [id];
    },
    RemoveBone(self, b) { const M = meshOf(self, 'RemoveBone'); boneOf(M, b, 'RemoveBone'); M.bones.delete(b); for (const B of M.bones.values()) if (B.parent === b) B.parent = null; for (const V of M.verts.values()) if (V.bones) { const i = V.bones.indexOf(b); if (i >= 0) { V.bones.splice(i, 1); V.weights && V.weights.splice(i, 1); } } return []; },
    GetBones(self) { return [[...meshOf(self, 'GetBones').bones.keys()]]; },
    GetBoneByName(self, n) { for (const [id, B] of meshOf(self, 'GetBoneByName').bones) if (B.name === n) return [id]; return [null]; },
    GetBoneName(self, b) { return [boneOf(meshOf(self, 'GetBoneName'), b, 'GetBoneName').name]; },
    SetBoneName(self, b, n) { boneOf(meshOf(self, 'SetBoneName'), b, 'SetBoneName').name = String(n); return []; },
    GetBoneParent(self, b) { return [boneOf(meshOf(self, 'GetBoneParent'), b, 'GetBoneParent').parent]; },
    SetBoneParent(self, b, p) { const M = meshOf(self, 'SetBoneParent'); if (p !== null && p !== undefined) boneOf(M, p, 'SetBoneParent'); boneOf(M, b, 'SetBoneParent').parent = p ?? null; return []; },
    GetBoneCFrame(self, b) { return [boneOf(meshOf(self, 'GetBoneCFrame'), b, 'GetBoneCFrame').cf]; },
    SetBoneCFrame(self, b, cf) { if (!(cf instanceof CF)) throw new Error('SetBoneCFrame: a CFrame was expected'); boneOf(meshOf(self, 'SetBoneCFrame'), b, 'SetBoneCFrame').cf = cf; return []; },
    GetBoneIsVirtual(self, b) { return [boneOf(meshOf(self, 'GetBoneIsVirtual'), b, 'GetBoneIsVirtual').virtual]; },
    SetBoneIsVirtual(self, b, v) { boneOf(meshOf(self, 'SetBoneIsVirtual'), b, 'SetBoneIsVirtual').virtual = !!v; return []; },
    GetVertexBones(self, v) { const M = meshOf(self, 'GetVertexBones'); return [[...(M.need(M.verts, v, 'GetVertexBones', 'vertex').bones || [])]]; },
    SetVertexBones(self, v, l) { const M = meshOf(self, 'SetVertexBones'), V = M.need(M.verts, v, 'SetVertexBones', 'vertex'), bs = ids(l, 'SetVertexBones'); bs.forEach(b => boneOf(M, b, 'SetVertexBones')); V.bones = bs; return []; },
    GetVertexBoneWeights(self, v) { const M = meshOf(self, 'GetVertexBoneWeights'); return [[...(M.need(M.verts, v, 'GetVertexBoneWeights', 'vertex').weights || [])]]; },
    SetVertexBoneWeights(self, v, l) { const M = meshOf(self, 'SetVertexBoneWeights'); M.need(M.verts, v, 'SetVertexBoneWeights', 'vertex').weights = ids(l, 'SetVertexBoneWeights').map(Number); return []; },
    Destroy(self) { self.editMesh = null; self.dm.destroy(self); return []; },
  },
});
export function newEditableMesh(dm, mesh) { const e = new Instance(dm, 'EditableMesh'); e.props.Name = 'EditableMesh'; e.editMesh = mesh; e.props.FixedSize = mesh.fixed; return e; }
defineClass('AssetService', 'Instance', {
  creatable: false, service: true,
  methods: {
    // CreateEditableMesh(options): an empty mesh (options.FixedSize, default false). CreateEditableMeshAsync(content,
    // options): from another EditableMesh (a copy) or a mesh URI (read by the page: dm.hooks.meshTriangles); fixed-size
    // unless options.FixedSize is false ("By default ... fixed size").
    CreateEditableMesh(self, options) { const o = new Map(options instanceof LuaTable ? options.entries : []); return [newEditableMesh(self.dm, new EditMesh({ fixed: o.get('FixedSize') === true }))]; },
    CreateEditableMeshAsync(self, content, options) {
      const dm = self.dm, what = 'CreateEditableMeshAsync', o = new Map(options instanceof LuaTable ? options.entries : []), fixed = o.get('FixedSize') !== false;
      const c = content instanceof ContentV ? content : typeof content === 'string' ? ContentV.fromString(content) : null;
      if (!c || c.kind === 'None') throw new Error(`${what}: a mesh Content was expected`);
      if (c.kind === 'Object') { if (!(c.object instanceof Instance) || c.object.ClassName !== 'EditableMesh' || !c.object.editMesh) throw new Error(`${what}: an EditableMesh was expected`); return [newEditableMesh(dm, c.object.editMesh.clone(fixed))]; }
      if (!dm.hooks.meshTriangles) throw new Error(`${what}: meshes can't be read here`);
      return dm.async(self, dm.hooks.meshTriangles(c.uri).then(t => {
        const m = new EditMesh();
        const vs = []; for (let i = 0; i < t.positions.length; i += 3) vs.push(m.addVertex([t.positions[i], t.positions[i + 1], t.positions[i + 2]]));
        for (let i = 0; i < t.indices.length; i += 3) {
          const ix = [t.indices[i], t.indices[i + 1], t.indices[i + 2]], F = m.faces.get(m.addFace(ix.map(j => vs[j])));
          if (t.uvs) F.u.forEach((u, k) => m.uvs.set(u, [t.uvs[ix[k] * 2], t.uvs[ix[k] * 2 + 1]]));
        }
        m.fixed = fixed;
        return [newEditableMesh(dm, m)];
      }));
    },
    // CreateEditableImage(options): a clear image, 512x512 unless options.Size says otherwise (web/editable/image.js).
    CreateEditableImage(self, options) { const [w, h] = imageSize(options, 'CreateEditableImage'); return [newEditableImage(self.dm, w, h)]; },
    // CreateEditableImageAsync(content, options): an image from another EditableImage (a copy) or an image's URI
    // (decoded by the page: dm.hooks.imagePixels). OURS: options.Size resizes nothing; it's the image's own size.
    CreateEditableImageAsync(self, content, options) {
      const dm = self.dm, what = 'CreateEditableImageAsync';
      const c = content instanceof ContentV ? content : typeof content === 'string' ? ContentV.fromString(content) : null;
      if (!c || c.kind === 'None') throw new Error(`${what}: an image Content was expected`);
      if (c.kind === 'Object') { const P = otherImage(c.object, what); return [newEditableImage(dm, P.w, P.h, new Uint8ClampedArray(P.data))]; }
      if (!dm.hooks.imagePixels) throw new Error(`${what}: images can't be loaded here`);
      return dm.async(self, dm.hooks.imagePixels(c.uri).then(r => [newEditableImage(dm, r.w, r.h, new Uint8ClampedArray(r.data))])); // (a failure: nil)
    },
    // Yields until the file has loaded; the part comes back at the mesh's own size.
    // options: { CollisionFidelity = Enum.CollisionFidelity.X } (Roblox's option table).
    CreateMeshPartAsync(self, url, options) {
      if (url instanceof ContentV && url.kind === 'Uri') url = url.uri;
      if (url instanceof ContentV && url.kind === 'Object') { // an EditableMesh: the part shows it, at its size (runtime/world.js)
        const em = url.object;
        if (!(em instanceof Instance) || em.ClassName !== 'EditableMesh' || !em.editMesh) throw new Error('CreateMeshPartAsync: an EditableMesh was expected');
        const mp = self.dm.create('MeshPart'), b = em.editMesh.bounds(), size = [0, 1, 2].map(k => Math.max(0.05, b.max[k] - b.min[k]));
        const opt = options instanceof LuaTable ? new Map(options.entries) : new Map();
        for (const k of ['CollisionFidelity', 'RenderFidelity', 'FluidFidelity']) if (opt.get(k) !== undefined && opt.get(k) !== null) mp.props[k] = enumName(opt.get(k));
        (mp.contentObj = {}).MeshContent = em;
        mp.props.MeshSize = new V3(...size); mp.props.Size = new V3(...size); mp.userSized = true;
        return self.dm.defer(self, [mp]);
      }
      if (typeof url !== 'string' || !url) throw new Error('CreateMeshPartAsync expects a mesh URL');
      const mp = self.dm.create('MeshPart');
      const opt = options instanceof LuaTable ? options.entries.find(([k]) => k === 'CollisionFidelity') : null, cf = opt && opt[1];
      if (cf !== undefined && cf !== null) mp.props.CollisionFidelity = enumName(cf);
      mp.props.MeshId = url;
      return self.dm.async(self, self.dm.hooks.loadMesh(url).then(info => {
        mp.props.MeshSize = new V3(...info.size); mp.props.Size = new V3(...info.size);
        return [mp];
      }));
    },
  },
});
// Images on a part's face. Texture tiles in studs; Decal stretches. Built-in
// images: "studio://grid" (the baseplate grid). Roblox asset ids aren't available.
// UVOffset, UVScale, Rotation (classes/Decal.yaml): the image's UVs scaled, moved and turned clockwise; ZIndex: higher
// drawn over lower on the same face; ResampleMode Pixelated keeps texels sharp (defaults: rbx-dom; runtime/world.js).
// A Decal's PBR maps (classes/Decal.yaml; runtime/world.js decals): NormalMap, RoughnessMap, MetalnessMap and
// EmissiveMaskContent ("assigning a normal, roughness, metalness, or emissive map makes the Decal a PBR surface"), a glow
// of EmissiveTint x EmissiveStrength where the mask is white. ColorMap is Texture's newer name (not saved: setting one
// sets both). Shiny and Specular: deprecated, "non-functional", kept.
defineClass('Decal', 'FaceInstance', { props: { Texture: ['string', ''], Face: ['Enum.NormalId', 'Front'], Transparency: ['number', 0], Color3: ['Color3', [1, 1, 1]],
  UVOffset: ['Vector2', [0, 0]], UVScale: ['Vector2', [1, 1]], Rotation: ['number', 0], ZIndex: ['number', 1], ResampleMode: ['Enum.ResamplerMode', 'Default'],
  ColorMap: ['string', ''], NormalMap: ['string', ''], RoughnessMap: ['string', ''], MetalnessMap: ['string', ''], EmissiveMaskContent: ['Content', null],
  EmissiveStrength: ['number', 1], EmissiveTint: ['Color3', [1, 1, 1]], AutoLocalize: ['bool', true], Shiny: ['number', 20], Specular: ['number', 0] } });
defineClass('Texture', 'Decal', { props: { StudsPerTileU: ['number', 2], StudsPerTileV: ['number', 2], OffsetStudsU: ['number', 0], OffsetStudsV: ['number', 0] } });
// Scripts (Roblox's API dump: LuaSourceContainer > BaseScript > Script > LocalScript; ModuleScript beside BaseScript).
// BaseScript.Disabled is Enabled turned over (DataModel.set keeps the two together; place files keep Enabled). RunContext
// says where a Script runs (web/luau.js runsHere); LinkedSource: deprecated, kept as a string.
defineClass('LuaSourceContainer', 'Instance', { creatable: false, props: { Source: ['string', ''] } });
defineClass('BaseScript', 'LuaSourceContainer', { creatable: false, props: { Enabled: ['bool', true], Disabled: ['bool', false], RunContext: ['Enum.RunContext', 'Legacy'], LinkedSource: ['string', ''] } });
defineClass('Script', 'BaseScript');
defineClass('LocalScript', 'Script');
defineClass('ModuleScript', 'LuaSourceContainer');
// ---- Lighting (runtime/lighting.js draws it). Research and sources:
// mashup-research/ROBLOX_LIGHTING_2026-10-09.md. Defaults are a new Studio
// Baseplate's (Studio's own saved "File > New" place), not Instance.new's bare
// engine defaults, since that's the look a new place starts from.
const grey = v => [v / 255, v / 255, v / 255];
// The sun's direction (towards the sun). Roblox computes it in C++; this
// formula is what four community sources agree on, one checked against
// GetSunDirection() in Studio (UNSURE until checked here). a = time of day as
// an angle, L = latitude less the earth's tilt: rises at +X at 06:00, sets at -X.
export function sunDirection(clock, latitude) {
  const a = 2 * Math.PI * clock / 24, L = (latitude - 23.5) * Math.PI / 180;
  return [Math.cos(L) * Math.sin(a), -Math.cos(L) * Math.cos(a), Math.sin(L)];
}
const clockString = h => { const t = Math.round((((h % 24) + 24) % 24) * 3600); return [t / 3600 | 0, (t / 60 | 0) % 60, t % 60].map(n => String(n).padStart(2, '0')).join(':'); };
defineClass('Lighting', 'Instance', {
  creatable: false, service: true,
  props: {
    LightAttenuationMode: ['Enum.LightAttenuationMode', 'Legacy'], // (in the API dump, undescribed: kept; lights fall off as before)
    Ambient: ['Color3', grey(70)], OutdoorAmbient: ['Color3', grey(70)], Brightness: ['number', 3],
    ClockTime: ['number', 14.5], TimeOfDay: ['string', '14:30:00'], GeographicLatitude: ['number', 0],
    EnvironmentDiffuseScale: ['number', 1], EnvironmentSpecularScale: ['number', 1], ExposureCompensation: ['number', 0],
    GlobalShadows: ['bool', true], ShadowSoftness: ['number', 0.2], ColorShift_Top: ['Color3', [0, 0, 0]], ColorShift_Bottom: ['Color3', [0, 0, 0]],
    FogColor: ['Color3', grey(192)], FogStart: ['number', 0], FogEnd: ['number', 100000],
    LightingStyle: ['Enum.LightingStyle', 'Soft'], PrioritizeLightingQuality: ['bool', true],
    AmbientOcclusionIntensity: ['number', 1], // (scales LightingStyle Realistic's ambient occlusion, 0 to 1: runtime/lighting.js)
  },
  methods: {
    GetSunDirection(self) { return [new V3(...sunDirection(self.props.ClockTime, self.props.GeographicLatitude))]; },
    // "There is no way to change the moon's phase so this will always return 0.75" (classes/Lighting.yaml).
    GetMoonPhase() { return [0.75]; },
    // The moon mirrors the sun in X and Y (not simply opposite).
    GetMoonDirection(self) { const [x, y, z] = sunDirection(self.props.ClockTime, self.props.GeographicLatitude); return [new V3(-x, -y, z)]; },
    GetMinutesAfterMidnight(self) { return [self.props.ClockTime * 60]; },
    SetMinutesAfterMidnight(self, m) { self.dm.set(self, 'ClockTime', (+m || 0) / 60); return []; },
  },
  events: ['LightingChanged'],
});
// Post effects and the sky's look: children of Lighting (or the camera). Instance.new
// defaults from rbx-dom's reflection database. Which properties are drawn so far:
// runtime/lighting.js.
defineClass('PostEffect', 'Instance', { creatable: false, props: { Enabled: ['bool', true] } });
defineClass('BloomEffect', 'PostEffect', { props: { Intensity: ['number', 0.4], Size: ['number', 24], Threshold: ['number', 0.95] } });
// ColorLutContent, ColorLutIntensity (in the API dump, undescribed): kept; no colour lookup table is applied (OURS).
defineClass('ColorCorrectionEffect', 'PostEffect', { props: { Brightness: ['number', 0], Contrast: ['number', 0], Saturation: ['number', 0], TintColor: ['Color3', [1, 1, 1]], ColorLutContent: ['Content', null], ColorLutIntensity: ['number', 1] } });
defineClass('DepthOfFieldEffect', 'PostEffect', { props: { FarIntensity: ['number', 0.75], FocusDistance: ['number', 0.05], InFocusRadius: ['number', 10], NearIntensity: ['number', 0.75] } });
defineClass('SunRaysEffect', 'PostEffect', { props: { Intensity: ['number', 0.25], Spread: ['number', 1] } });
defineClass('BlurEffect', 'PostEffect', { props: { Size: ['number', 24] } });
// Only under Lighting, and only the most recently parented one counts (Roblox's docs).
// Claude Studio's own looks (STUDIO_OWN), placed like Roblox's effects (children of Lighting or the
// camera) and drawn by runtime/styles.js: cel shading, ink outlines, and a pixel look.
defineClass('ToonEffect', 'PostEffect', { props: { Bands: ['number', 3], Softness: ['number', 0.05] } });
defineClass('OutlineEffect', 'PostEffect', { props: { Color: ['Color3', [0, 0, 0]], Transparency: ['number', 0], Thickness: ['number', 1], DepthSensitivity: ['number', 0.5], NormalSensitivity: ['number', 0.5] } });
defineClass('PixelEffect', 'PostEffect', { props: { PixelSize: ['number', 4], Colors: ['number', 0], Dither: ['bool', false] } });
defineClass('ColorGradingEffect', 'PostEffect', { props: { TonemapperPreset: ['Enum.TonemapperPreset', 'Default'] } });
// Clouds (classes/Clouds.yaml; create.roblox.com/docs/environment/clouds): drawn only while under the Terrain
// (runtime/clouds.js). Defaults: Color white, Cover 0.5, Density 0.7 (robloxapi.github.io/ref/class/Clouds.html, read
// 2026-12-13), Enabled.
defineClass('Clouds', 'Instance', { props: { Color: ['Color3', [1, 1, 1]], Cover: ['number', 0.5], Density: ['number', 0.7], Enabled: ['bool', true] } });
defineClass('Atmosphere', 'Instance', { props: { Density: ['number', 0.395], Offset: ['number', 0], StartDistance: ['number', 0], Color: ['Color3', [0.7843, 0.6667, 0.4235]], Decay: ['Color3', [0.3608, 0.2353, 0.0549]], Glare: ['number', 0], Haze: ['number', 0] } });
// Sky (classes/Sky.yaml; defaults from the API dump): a place's own skybox (six images, drawn by runtime/sky.js when all
// six are loadable; Roblox's built-in rbxasset:// faces leave our sky photo) turned by SkyboxOrientation.
// SunTextureId and MoonTextureId are kept (OURS: the discs are still drawn).
defineClass('Sky', 'Instance', { props: { CelestialBodiesShown: ['bool', true], StarCount: ['number', 3000], SunAngularSize: ['number', 21], MoonAngularSize: ['number', 11],
  SkyboxBk: ['string', 'rbxasset://textures/sky/sky512_bk.tex'], SkyboxDn: ['string', 'rbxasset://textures/sky/sky512_dn.tex'], SkyboxFt: ['string', 'rbxasset://textures/sky/sky512_ft.tex'],
  SkyboxLf: ['string', 'rbxasset://textures/sky/sky512_lf.tex'], SkyboxRt: ['string', 'rbxasset://textures/sky/sky512_rt.tex'], SkyboxUp: ['string', 'rbxasset://textures/sky/sky512_up.tex'],
  SkyboxOrientation: ['Vector3', [0, 0, 0]], SunTextureId: ['string', 'rbxasset://sky/sun.jpg'], MoonTextureId: ['string', 'rbxasset://sky/moon.jpg'] } });
// Highlight (Roblox): a fill and an outline on its Adornee, or its Parent (a part or a model), drawn by
// runtime/highlights.js. Defaults from the API dump.
// Dialog and DialogChoice (classes/Dialog.yaml, DialogChoice.yaml; defaults from rbx-dom): a conversation with an NPC
// part, drawn and run by runtime/dialogs.js in our own look. InUse is read-only (the runtime sets it while the player
// talks); GetCurrentPlayers, those talking; DialogChoiceSelected(player, choice) when the player picks a choice.
defineClass('Dialog', 'Instance', {
  props: { BehaviorType: ['Enum.DialogBehaviorType', 'SinglePlayer'], ConversationDistance: ['number', 25], GoodbyeChoiceActive: ['bool', true], GoodbyeDialog: ['string', ''], InitialPrompt: ['string', ''],
    InUse: ['bool', false], Purpose: ['Enum.DialogPurpose', 'Help'], Tone: ['Enum.DialogTone', 'Neutral'], TriggerDistance: ['number', 0], TriggerOffset: ['Vector3', [0, 0, 0]] },
  methods: { GetCurrentPlayers(self) { return [[...(self.talking || [])].filter(p => !p.destroyed)]; } },
  events: ['DialogChoiceSelected'],
});
defineClass('DialogChoice', 'Instance', { props: { GoodbyeChoiceActive: ['bool', true], GoodbyeDialog: ['string', ''], ResponseDialog: ['string', ''], UserDialog: ['string', ''] } });
// 3D adornments (classes/GuiBase3d.yaml, PVAdornment, InstanceAdornment, HandleAdornment and the shapes, SelectionBox,
// SelectionSphere; defaults: the API dump's; runtime/adornments.js draws them). A handle's CFrame is relative to its
// Adornee, after SizeRelativeOffset (a share of the adornee's half size). WireframeHandleAdornment keeps the lines and
// texts its methods add, each in the Color3 it had then ("a multicolor wireframe").
const ADORN_BLUE = [0.0509804, 0.411765, 0.67451];
defineClass('GuiBase3d', 'GuiBase', { creatable: false, props: { Color3: ['Color3', ADORN_BLUE], Transparency: ['number', 0], Visible: ['bool', true] } });
defineClass('PVAdornment', 'GuiBase3d', { creatable: false, props: { Adornee: ['Instance', null] } });
defineClass('InstanceAdornment', 'GuiBase3d', { creatable: false, props: { Adornee: ['Instance', null] } });
defineClass('SelectionBox', 'InstanceAdornment', { props: { LineThickness: ['number', 0.15], SurfaceColor3: ['Color3', ADORN_BLUE], SurfaceTransparency: ['number', 1] } });
defineClass('SelectionSphere', 'PVAdornment', { props: { SurfaceColor3: ['Color3', ADORN_BLUE], SurfaceTransparency: ['number', 1] } });
// (ZIndex: -1 by default (rbx-dom), which the docs say overrides AlwaysOnTop: give a ZIndex of 0 to 10 to draw on top.)
// Handles and ArcHandles (classes/Handles.yaml, ArcHandles.yaml): 3D handles on the Adornee's faces (Style Resize: balls;
// Movement: arrows) or arcs about its axes, interactive in a player's PlayerGui (runtime/handles.js draws them in our own
// look and fires the mouse events: a face or an axis, MouseDrag's distance in studs or its angle in radians).
defineClass('PartAdornment', 'GuiBase3d', { creatable: false, props: { Adornee: ['Instance', null] } });
// SelectionPartLasso and SelectionPointLasso (classes/SelectionPartLasso.yaml, SelectionPointLasso.yaml, deprecated): a
// line from a Humanoid's torso to a part, or to a point; FloorWire (classes/FloorWire.yaml, deprecated): a wire from
// From's centre to To's, "the fastest route", textures flowing along it. Drawn by runtime/adornments.js in our look.
// Defaults: the API dump's.
defineClass('SelectionLasso', 'GuiBase3d', { creatable: false, props: { Humanoid: ['Instance', null] } });
defineClass('SelectionPartLasso', 'SelectionLasso', { props: { Part: ['Instance', null] } });
defineClass('SelectionPointLasso', 'SelectionLasso', { props: { Point: ['Vector3', [0, 0, 0]] } });
defineClass('FloorWire', 'GuiBase3d', { props: { CycleOffset: ['number', 0], From: ['Instance', null], StudsBetweenTextures: ['number', 4], Texture: ['string', ''], TextureSize: ['Vector2', [1, 1]], To: ['Instance', null], Velocity: ['number', 2], WireRadius: ['number', 0.0625] } });
defineClass('HandlesBase', 'PartAdornment', { creatable: false });
// SurfaceSelection (classes/SurfaceSelection.yaml): "highlights a particular face (TargetSurface) of its Adornee" in Color3
// (runtime/adornments.js: a panel over that face; OURS: its look).
defineClass('SurfaceSelection', 'PartAdornment', { props: { TargetSurface: ['Enum.NormalId', 'Right'] } });
defineClass('Handles', 'HandlesBase', { props: { Faces: ['Faces', 63], Style: ['Enum.HandlesStyle', 'Resize'] }, events: ['MouseButton1Down', 'MouseButton1Up', 'MouseDrag', 'MouseEnter', 'MouseLeave'] });
defineClass('ArcHandles', 'HandlesBase', { props: { Axes: ['Axes', 7] }, events: ['MouseButton1Down', 'MouseButton1Up', 'MouseDrag', 'MouseEnter', 'MouseLeave'] });
defineClass('HandleAdornment', 'PVAdornment', { creatable: false, props: { AdornCullingMode: ['Enum.AdornCullingMode', 'Automatic'], AlwaysOnTop: ['bool', false], CFrame: ['CFrame'], SizeRelativeOffset: ['Vector3', [0, 0, 0]], ZIndex: ['number', -1] },
  events: ['MouseButton1Down', 'MouseButton1Up', 'MouseEnter', 'MouseLeave'] });
// DoubleSided (Box, Sphere, Cylinder, Cone, Pyramid, Image; in the API dump, undescribed): kept. OURS: adornments draw
// both sides either way (runtime/adornments.js).
defineClass('BoxHandleAdornment', 'HandleAdornment', { props: { DoubleSided: ['bool', false], Shading: ['Enum.AdornShading', 'Default'], Size: ['Vector3', [1, 1, 1]] } });
defineClass('SphereHandleAdornment', 'HandleAdornment', { props: { DoubleSided: ['bool', false], Radius: ['number', 1], Shading: ['Enum.AdornShading', 'Default'] } });
defineClass('CylinderHandleAdornment', 'HandleAdornment', { props: { DoubleSided: ['bool', false], Angle: ['number', 360], Height: ['number', 1], InnerRadius: ['number', 0], Radius: ['number', 1], Shading: ['Enum.AdornShading', 'Default'] } });
defineClass('ConeHandleAdornment', 'HandleAdornment', { props: { DoubleSided: ['bool', false], Height: ['number', 2], Hollow: ['bool', false], Radius: ['number', 0.5], Shading: ['Enum.AdornShading', 'Default'] } });
defineClass('LineHandleAdornment', 'HandleAdornment', { props: { Length: ['number', 5], Thickness: ['number', 1] } });
defineClass('PyramidHandleAdornment', 'HandleAdornment', { props: { DoubleSided: ['bool', false], Height: ['number', 2], Shading: ['Enum.AdornShading', 'Default'], Sides: ['number', 4], Size: ['number', 1] } });
defineClass('ImageHandleAdornment', 'HandleAdornment', { props: { DoubleSided: ['bool', false], Image: ['string', 'rbxasset://textures/SurfacesDefault.png'], Size: ['Vector2', [1, 1]] } });
const wireV3 = (v, what) => { if (!(v instanceof V3)) throw new Error(`${what}: Vector3 expected`); return [v.x, v.y, v.z]; };
const wireList = (t, what) => { if (!(t instanceof LuaTable)) throw new Error(`${what}: an array of Vector3 expected`); return t.list().map(v => wireV3(v, what)); };
const wireChanged = self => { self.wireVersion = (self.wireVersion || 0) + 1; self.dm.notify(self, 'Wire'); };
const wireAdd = (self, segs) => { const c = self.props.Color3; (self.wire || (self.wire = { lines: [], texts: [] })).lines.push(...segs.map(([a, b]) => [a, b, [c.r, c.g, c.b]])); wireChanged(self); };
defineClass('WireframeHandleAdornment', 'HandleAdornment', {
  props: { Scale: ['Vector3', [1, 1, 1]], Thickness: ['number', 1] },
  methods: {
    AddLine(self, from, to) { wireAdd(self, [[wireV3(from, 'AddLine'), wireV3(to, 'AddLine')]]); return []; },
    AddLines(self, pts) { const p = wireList(pts, 'AddLines'), segs = []; for (let i = 0; i + 1 < p.length; i += 2) segs.push([p[i], p[i + 1]]); wireAdd(self, segs); return []; },
    AddPath(self, pts, loop) { const p = wireList(pts, 'AddPath'), segs = []; for (let i = 0; i + 1 < p.length; i++) segs.push([p[i], p[i + 1]]); if (loop && p.length > 2) segs.push([p[p.length - 1], p[0]]); wireAdd(self, segs); return []; },
    AddText(self, at, text, size) { const c = self.props.Color3; (self.wire || (self.wire = { lines: [], texts: [] })).texts.push({ at: wireV3(at, 'AddText'), text: String(text ?? ''), size: +size || 1, color: [c.r, c.g, c.b] }); wireChanged(self); return []; },
    Clear(self) { self.wire = { lines: [], texts: [] }; wireChanged(self); return []; },
  },
});
defineClass('Highlight', 'Instance', {
  props: {
    Adornee: ['Instance', null], DepthMode: ['Enum.HighlightDepthMode', 'AlwaysOnTop'], Enabled: ['bool', true],
    FillColor: ['Color3', [1, 0, 0]], FillTransparency: ['number', 0.5], LineThickness: ['number', 1],
    OutlineColor: ['Color3', [1, 1, 1]], OutlineTransparency: ['number', 0],
  },
});
// Attachment (Roblox): a point and orientation on its parent part. CFrame, Position and Orientation
// are relative to the part (one truth, CFrame, as for parts); the World* values are the part's CFrame
// times it, worked out when read (physics moves parts without telling their attachments) and settable
// (they set the local CFrame). Axis and SecondaryAxis are its X and Y directions. Under anything other
// than a BasePart, the world frame is its own. ParticleEmitters and lights may live in one.
defineClass('Attachment', 'Instance', {
  props: {
    CFrame: ['CFrame'], Position: ['Vector3', [0, 0, 0]], Orientation: ['Vector3', [0, 0, 0]], Visible: ['bool', false],
    Axis: ['Vector3', [1, 0, 0]], SecondaryAxis: ['Vector3', [0, 1, 0]],
    WorldCFrame: ['CFrame'], WorldPosition: ['Vector3', [0, 0, 0]], WorldOrientation: ['Vector3', [0, 0, 0]], WorldAxis: ['Vector3', [1, 0, 0]], WorldSecondaryAxis: ['Vector3', [0, 1, 0]],
  },
  methods: {
    // GetConstraints (classes/Attachment.yaml): "Constraints that use this attachment as either Attachment0 or
    // Attachment1", a snapshot (OURS: those in the DataModel or not yet parented, as long as they aren't destroyed; in
    // the order they were made).
    GetConstraints(self) { return [self.dm.byHandle.filter(i => i && !i.destroyed && isA(i.ClassName, 'Constraint') && (i.props.Attachment0 === self || i.props.Attachment1 === self))]; },
  },
});
// Bone (classes/Bone.yaml): an Attachment that skinned meshes follow. Transform is "the current animated offset of the bone
// relative to its CFrame" (set by animations, as Motor6D.Transform; scripts can set it); TransformedCFrame is CFrame *
// Transform, TransformedWorldCFrame the same in the world. Under another Bone "the child bone's world position will be
// relative to the parent bone's position" (attachmentParentCF); WorldCFrame and the other world properties "return the
// initial un-transformed position". (OURS, not yet: skinned meshes drawn by them.)
defineClass('Bone', 'Attachment', { props: { Transform: ['CFrame'], TransformedCFrame: ['CFrame'], TransformedWorldCFrame: ['CFrame'] } });
// Bodies. HumanoidDescription (Roblox): a character's look, here its body scales and six body colours
// (defaults from the API dump: the colours start black, as Roblox's do). BodyColors (Roblox): a
// character's six colours as worn. BodyShape (Claude Studio's own): the shape of a generated R15 body
// (runtime/bodygen.js), every proportion in studs, the defaults our studio body's; a HumanoidDescription's
// BodyShape child gives the shape its scales and colours apply to. A HumanoidDescription in StarterPlayer
// is every player's body (OURS: Roblox keeps a game's avatar settings in Game Settings, outside the
// place's tree). ProportionScale and BodyTypeScale are kept and change nothing: they blend towards
// Roblox's own bodies' proportions, which ours don't have.
// HumanoidDescription (classes/HumanoidDescription.yaml; defaults from the API dump). Scales and colours shape the body
// (runtime/bodygen.js). The asset ids (body parts, clothing, face, animations) and accessories are kept as given
// (OURS: Roblox's catalogue assets aren't loaded here).
// - Rigid accessories: comma-separated asset ids per kind (HatAccessory ...). Layered ones: AccessoryBlob, "A JSON
//   formatted array" of { AssetId, AccessoryType, Order, Puffiness }. GetAccessories(includeRigid) lists the layered
//   ones (and the rigid ones when asked: OURS, without an Order); SetAccessories(list, includeRigid) is the reverse: "any
//   table entry that does not have an Order will be considered a rigid accessory" (only with includeRigid; OURS: dropped
//   otherwise).
// - Emotes: names to arrays of ids (AddEmote, RemoveEmote, SetEmotes, GetEmotes; EmotesChanged), and the equipped ones
//   by slot (SetEquippedEmotes takes names or { Name, Slot } tables; GetEquippedEmotes; EquippedEmotesChanged).
const RIGID_ACCESSORIES = { HatAccessory: 'Hat', HairAccessory: 'Hair', FaceAccessory: 'Face', NeckAccessory: 'Neck', ShouldersAccessory: 'Shoulder', FrontAccessory: 'Front', BackAccessory: 'Back', WaistAccessory: 'Waist' };
const idsOf = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean).map(Number).filter(n => Number.isFinite(n));
const tableOf = v => v instanceof LuaTable ? Object.fromEntries(v.entries) : v && typeof v === 'object' ? v : {};
const listOf = v => Array.isArray(v) ? v : v instanceof LuaTable ? v.entries.filter(([k]) => typeof k === 'number').sort((a, b) => a[0] - b[0]).map(([, x]) => x) : [];
function emotesTable(h) { return new LuaTable(Object.entries(h.emotes || {}).map(([k, ids]) => [k, ids.slice()])); }
// AvatarRules (classes/AvatarRules.yaml and its five categories' pages; defaults from them): a tree of avatar settings a
// script applies to one character (Humanoid:ApplyAvatarRulesAsync, Player:LoadCharacterWithAvatarRulesAsync, or as a
// HumanoidDescription's child with UseAvatarSettings): applyAvatarRules, below. Overrides: -1 not overridden, 0 nothing
// (the standard part, or the slot emptied), an asset id that asset.
const OVERRIDE = ['number', -1];
const ACCESSORY_SLOTS = { HeadAccessoryOverride: 'Hat', HairAccessoryOverride: 'Hair', FaceAccessoryOverride: 'Face', NeckAccessoryOverride: 'Neck', ShoulderAccessoryOverride: 'Shoulder', FrontAccessoryOverride: 'Front', BackAccessoryOverride: 'Back', WaistAccessoryOverride: 'Waist' };
const CLOTHING_SLOTS = { TShirtAccessoryOverride: 'TShirt', ShirtAccessoryOverride: 'Shirt', PantsAccessoryOverride: 'Pants', JacketAccessoryOverride: 'Jacket', SweaterAccessoryOverride: 'Sweater', ShortsAccessoryOverride: 'Shorts', LeftShoeAccessoryOverride: 'LeftShoe', RightShoeAccessoryOverride: 'RightShoe', DressSkirtAccessoryOverride: 'DressSkirt' };
const BODY_PART_OVERRIDES = { HeadOverride: 'Head', TorsoOverride: 'Torso', LeftArmOverride: 'LeftArm', RightArmOverride: 'RightArm', LeftLegOverride: 'LeftLeg', RightLegOverride: 'RightLeg' };
const ANIMATION_OVERRIDES = ['Cheer', 'Dance', 'Dance2', 'Dance3', 'Laugh', 'Point', 'Wave'].map(k => k + 'EmoteOverride').concat(['Climb', 'Fall', 'IdleAlt', 'Idle', 'Jump', 'Mood', 'Run', 'SwimIdle', 'Swim', 'Walk'].map(k => k + 'AnimationOverride'));
const RULE_CLASSES = {
  AvatarBodyRules: { AvatarType: ['Enum.GameAvatarType', 'R15'], BuildMode: ['Enum.AvatarSettingsBuildMode', 'PlayerChoice'], ScaleMode: ['Enum.AvatarSettingsScaleMode', 'PlayerChoice'],
    CustomBuildHeight: ['NumberRange', '0.9 1.05 '], CustomBuildWidth: ['NumberRange', '0.7 1 '], CustomBuildHead: ['NumberRange', '0.95 1 '], CustomBuildBodyType: ['NumberRange', '0 1 '], CustomBuildProportions: ['NumberRange', '0 1 '],
    CustomWorldHeight: ['NumberRange', '5.5 5.5 '], ...Object.fromEntries(Object.keys(BODY_PART_OVERRIDES).map(k => [k, OVERRIDE])) },
  AvatarAnimationRules: { AnimationPacksMode: ['Enum.AvatarSettingsAnimationPacksMode', 'PlayerChoice'], ...Object.fromEntries(ANIMATION_OVERRIDES.map(k => [k, OVERRIDE])) },
  AvatarCollisionRules: { BodyPartsCollidableOnDeath: ['bool', true], CollisionMode: ['Enum.AvatarSettingsCollisionMode', 'Default'], HitboxSize: ['Vector3', [2, 5.5, 1]], SingleColliderSize: ['Vector3', [2, 3, 1]],
    TouchAndQueryDetectionMode: ['Enum.AvatarSettingsTouchAndQueryDetectionMode', 'UseParts'] },
  AvatarAccessoryRules: { AccessoryMode: ['Enum.AvatarSettingsAccessoryMode', 'PlayerChoice'], LimitBounds: ['Vector3', [0, 0, 0]], LimitMethod: ['Enum.AvatarSettingsAccessoryLimitMethod', 'Remove'],
    EnableEmissives: ['bool', true], EnableSound: ['bool', true], EnableSpawnEffects: ['bool', true], EnableVFX: ['bool', true], ...Object.fromEntries(Object.keys(ACCESSORY_SLOTS).map(k => [k, OVERRIDE])) },
  AvatarClothingRules: { ClothingMode: ['Enum.AvatarSettingsClothingMode', 'PlayerChoice'], LimitBounds: ['Vector3', [0, 0, 0]], ClassicShirtOverride: OVERRIDE, ClassicPantsOverride: OVERRIDE, ClassicTShirtOverride: OVERRIDE,
    ...Object.fromEntries(Object.keys(CLOTHING_SLOTS).map(k => [k, OVERRIDE])) },
};
defineClass('AvatarRules', 'Instance', {});
for (const [name, props] of Object.entries(RULE_CLASSES)) defineClass(name, 'Instance', { props });
// WrapLayer and WrapTarget (classes/WrapLayer.yaml, WrapTarget.yaml, BaseWrap.yaml): layered clothing's cages, kept as
// data (OURS: a layered accessory isn't deformed onto the body; it is worn as a rigid one). CageOriginWorld,
// ImportOriginWorld and ReferenceOriginWorld are their origins from the parent part's CFrame (read only). Defaults: OURS
// where the pages give none (Enabled on, Order 1, TargetShaping 0).
const BASE_WRAP = { CageMeshContent: ['Content', null], CageMeshId: ['string', ''], CageOrigin: ['CFrame'], CageOriginWorld: ['CFrame'], ImportOrigin: ['CFrame'], ImportOriginWorld: ['CFrame'] };
defineClass('BaseWrap', 'Instance', { creatable: false, props: BASE_WRAP });
defineClass('WrapLayer', 'BaseWrap', { props: { AutoSkin: ['Enum.WrapLayerAutoSkin', 'Disabled'], BindOffset: ['CFrame'], Enabled: ['bool', true], NonUniformScaleContent: ['Content', null], Order: ['number', 1], Puffiness: ['number', 1],
  ReferenceMeshContent: ['Content', null], ReferenceMeshId: ['string', ''], ReferenceOrigin: ['CFrame'], ReferenceOriginWorld: ['CFrame'], RotateUniformScaleContent: ['Content', null], ShrinkFactor: ['number', 0.5], TargetShaping: ['number', 0], UniformScaleContent: ['Content', null] } });
defineClass('WrapTarget', 'BaseWrap', { props: { Stiffness: ['number', 0.9] } });
// TeleportAsyncResult (classes/TeleportAsyncResult.yaml): what TeleportAsync returns (PrivateServerId,
// ReservedServerAccessCode, read only). OURS: never made, as TeleportAsync has nowhere to go here and errors.
defineClass('TeleportAsyncResult', 'Instance', { creatable: false, props: { PrivateServerId: ['string', ''], ReservedServerAccessCode: ['string', ''] } });
// SerializationService (classes/SerializationService.yaml): SerializeValue and DeserializeValue are written in Luau
// (luau/lib_serialize.h; these stubs are never reached). SerializeInstancesAsync and DeserializeInstancesAsync "can only
// be called from Studio plugins or Open Cloud Luau Execution Sessions": every script here is a game's, so they error
// (OURS wording, as for the Plugin-only properties).
const pluginOrCloud = name => () => { throw new Error(`The current thread cannot call '${name}' (lacking capability PluginOrOpenCloud)`); };
defineClass('SerializationService', 'Instance', {
  creatable: false, service: true,
  methods: {
    SerializeValue() { return []; }, DeserializeValue() { return []; },
    SerializeInstancesAsync: pluginOrCloud('SerializeInstancesAsync'), DeserializeInstancesAsync: pluginOrCloud('DeserializeInstancesAsync'),
  },
});
// AccessoryDescription, BodyPartDescription and MakeupDescription (classes/*.yaml): placed under a HumanoidDescription,
// "in order to work with Humanoid:ApplyDescriptionAsync()" (applyDescription, wearDescribed): a BodyPartDescription's
// Color and AssetId stand for its BodyPart's in the description; an AccessoryDescription's Instance (an Accessory: "used
// instead of AssetId to apply accessories without uploading them") is worn as a copy, a rigid one turned and moved by
// Rotation (degrees) and Position at its attachment and sized by Scale (OURS, UNSURE: in the character attachment's
// frame), IsLayered then corrected to whether it has a WrapLayer; a MakeupDescription's Instance (a Decal) goes on the
// Head's front as a copy, in Order (a higher Order on top: OURS, a ZIndex; not composed into one Decal). GetAppliedInstance:
// what it applied, while its description is the one applied under a Humanoid; else nil. AssetIds aren't fetched (the
// asset gate). Defaults: the API dump's types (OURS: Scale 1, Puffiness 1, Color black as HumanoidDescription's).
defineClass('AccessoryDescription', 'Instance', {
  props: { AccessoryType: ['Enum.AccessoryType', 'Unknown'], AssetId: ['number', 0], Instance: ['Instance', null], IsLayered: ['bool', false], Order: ['number', 0], Position: ['Vector3', [0, 0, 0]], Puffiness: ['number', 1], Rotation: ['Vector3', [0, 0, 0]], Scale: ['Vector3', [1, 1, 1]] },
  methods: { GetAppliedInstance(self) { return [appliedBy(self)]; } },
});
defineClass('BodyPartDescription', 'Instance', { props: { AssetId: ['number', 0], BodyPart: ['Enum.BodyPart', 'Head'], Color: ['Color3', [0, 0, 0]], HeadShape: ['string', ''], Instance: ['Instance', null] } });
defineClass('MakeupDescription', 'Instance', {
  props: { AssetId: ['number', 0], Instance: ['Instance', null], MakeupType: ['Enum.MakeupType', 'Face'], Order: ['number', 0] },
  methods: { GetAppliedInstance(self) { return [appliedBy(self)]; } },
});
function appliedBy(d) {
  const desc = d.parent, hum = desc && desc.parent;
  return desc && desc.ClassName === 'HumanoidDescription' && hum && hum.ClassName === 'Humanoid' && d.applied && !d.applied.destroyed ? d.applied : null;
}
// A description's BodyPartDescriptions into its own properties (before its body is built).
function bodyPartsInto(desc) {
  for (const b of desc.children) {
    if (b.ClassName !== 'BodyPartDescription') continue;
    const part = enumName(b.props.BodyPart);
    if (!(part + 'Color' in desc.props)) continue;
    desc.props[part + 'Color'] = b.props.Color;
    if (b.props.AssetId) desc.props[part] = b.props.AssetId;
  }
}
// Its AccessoryDescriptions' and MakeupDescriptions' Instances worn by the humanoid's character (what the last applied
// description put on goes first).
function wearDescribed(hum, desc) {
  const dm = hum.dm, ch = hum.parent;
  for (const i of hum.describedWear || []) if (!i.destroyed) dm.destroy(i);
  hum.describedWear = [];
  if (!ch) return;
  for (const a of desc.children) {
    if (a.ClassName !== 'AccessoryDescription') continue;
    const src = a.props.Instance;
    if (!(src instanceof Instance) || src.destroyed || !isA(src.ClassName, 'Accoutrement')) continue;
    const acc = dm.clone(src);
    if (!acc) continue;
    const handle = acc.children.find(c => c.props.Name === 'Handle' && isA(c.ClassName, 'BasePart'));
    const layered = !!handle && handle.children.some(c => c.ClassName === 'WrapLayer');
    a.props.IsLayered = layered;
    const S = a.props.Scale;
    if (!layered && handle && S && (S.x !== 1 || S.y !== 1 || S.z !== 1)) {
      handle.props.Size = new V3(handle.props.Size.x * S.x, handle.props.Size.y * S.y, handle.props.Size.z * S.z);
      for (const m of handle.children) if (m.ClassName === 'SpecialMesh') m.props.Scale = new V3(m.props.Scale.x * S.x, m.props.Scale.y * S.y, m.props.Scale.z * S.z);
      for (const at of handle.children) if (isA(at.ClassName, 'Attachment')) { const c = at.props.CFrame; at.props.CFrame = new CF([c.x * S.x, c.y * S.y, c.z * S.z, ...c.m.slice(3)]); }
    }
    dm.setParent(acc, ch);
    const w = attachAccessory(dm, ch, acc), P = a.props.Position, R = a.props.Rotation;
    if (w && !layered && ((P && (P.x || P.y || P.z)) || (R && (R.x || R.y || R.z)))) { dm.set(w, 'C1', w.props.C1.mul(CF.fromOrientation(P.x, P.y, P.z, R.x, R.y, R.z))); placeAccessory(dm, acc); }
    a.applied = acc; hum.describedWear.push(acc);
  }
  const head = ch.children.find(c => c.props.Name === 'Head' && isA(c.ClassName, 'BasePart'));
  const makeup = desc.children.filter(m => m.ClassName === 'MakeupDescription' && m.props.Instance instanceof Instance && !m.props.Instance.destroyed && m.props.Instance.ClassName === 'Decal')
    .sort((x, y) => x.props.Order - y.props.Order || x.props.AssetId - y.props.AssetId);
  makeup.forEach((m, i) => {
    if (!head) return;
    const d = dm.clone(m.props.Instance);
    if (!d) return;
    d.props.Face = 'Front'; d.props.ZIndex = 1 + i;
    dm.setParent(d, head);
    m.applied = d; hum.describedWear.push(d);
  });
}
defineClass('HumanoidDescription', 'Instance', {
  props: {
    BodyTypeScale: ['number', 0.3], DepthScale: ['number', 1], HeadScale: ['number', 1], HeightScale: ['number', 1], ProportionScale: ['number', 1], WidthScale: ['number', 1],
    HeadColor: ['Color3', [0, 0, 0]], TorsoColor: ['Color3', [0, 0, 0]], LeftArmColor: ['Color3', [0, 0, 0]], RightArmColor: ['Color3', [0, 0, 0]], LeftLegColor: ['Color3', [0, 0, 0]], RightLegColor: ['Color3', [0, 0, 0]],
    Head: ['number', 0], Torso: ['number', 0], LeftArm: ['number', 0], RightArm: ['number', 0], LeftLeg: ['number', 0], RightLeg: ['number', 0], Face: ['number', 0],
    Shirt: ['number', 0], Pants: ['number', 0], GraphicTShirt: ['number', 0],
    IdleAnimation: ['number', 0], WalkAnimation: ['number', 0], RunAnimation: ['number', 0], JumpAnimation: ['number', 0], FallAnimation: ['number', 0], ClimbAnimation: ['number', 0], SwimAnimation: ['number', 0], MoodAnimation: ['number', 0],
    ...Object.fromEntries(Object.keys(RIGID_ACCESSORIES).map(k => [k, ['string', '']])), AccessoryBlob: ['string', '[]'],
    StaticFacialAnimation: ['bool', false], UseAvatarSettings: ['bool', false],
  },
  methods: {
    GetAccessories(self, includeRigid) {
      let layered = []; try { layered = JSON.parse(self.props.AccessoryBlob || '[]'); } catch { layered = []; }
      const out = (Array.isArray(layered) ? layered : []).map(a => new LuaTable([['AssetId', +a.AssetId || 0], ['AccessoryType', enumItem('AccessoryType', a.AccessoryType) || enumItem('AccessoryType', 'Unknown')], ['IsLayered', true], ['Order', +a.Order || 0], ...(a.Puffiness != null ? [['Puffiness', +a.Puffiness]] : [])]));
      if (includeRigid) for (const [prop, kind] of Object.entries(RIGID_ACCESSORIES)) for (const id of idsOf(self.props[prop])) out.push(new LuaTable([['AssetId', id], ['AccessoryType', enumItem('AccessoryType', kind)], ['IsLayered', false]]));
      return [out];
    },
    SetAccessories(self, list, includeRigid) {
      const layered = [], rigid = Object.fromEntries(Object.keys(RIGID_ACCESSORIES).map(k => [k, []]));
      for (const raw of listOf(list)) {
        const a = tableOf(raw), kind = a.AccessoryType instanceof EnumItem ? a.AccessoryType.name : enumName(a.AccessoryType) || String(a.AccessoryType || 'Unknown');
        if (a.Order != null) layered.push({ AssetId: +a.AssetId || 0, AccessoryType: kind, Order: +a.Order, ...(a.Puffiness != null ? { Puffiness: +a.Puffiness } : {}) });
        else if (includeRigid) { const prop = Object.keys(RIGID_ACCESSORIES).find(k => RIGID_ACCESSORIES[k] === kind); if (prop) rigid[prop].push(+a.AssetId || 0); }
      }
      self.dm.set(self, 'AccessoryBlob', JSON.stringify(layered));
      if (includeRigid) for (const [prop, ids] of Object.entries(rigid)) self.dm.set(self, prop, ids.join(','));
      return [];
    },
    AddEmote(self, name, id) { const e = self.emotes || (self.emotes = {}); (e[String(name)] = e[String(name)] || []).push(+id || 0); self.dm.fire(self, 'EmotesChanged', [emotesTable(self)]); return []; },
    RemoveEmote(self, name) { const e = self.emotes || {}; if (!(String(name) in e)) return []; delete e[String(name)]; self.dm.fire(self, 'EmotesChanged', [emotesTable(self)]); return []; },
    SetEmotes(self, emotes) { self.emotes = {}; for (const [k, v] of Object.entries(tableOf(emotes))) self.emotes[String(k)] = listOf(v).map(Number); self.dm.fire(self, 'EmotesChanged', [emotesTable(self)]); return []; },
    GetEmotes(self) { return [emotesTable(self)]; },
    SetEquippedEmotes(self, list) {
      self.equipped = listOf(list).map((x, i) => { const t = tableOf(x); return typeof x === 'string' ? { Name: x, Slot: i + 1 } : { Name: String(t.Name ?? ''), Slot: +t.Slot || i + 1 }; });
      self.dm.fire(self, 'EquippedEmotesChanged', [(self.equipped || []).map(e => new LuaTable([['Name', e.Name], ['Slot', e.Slot]]))]);
      return [];
    },
    GetEquippedEmotes(self) { return [(self.equipped || []).map(e => new LuaTable([['Name', e.Name], ['Slot', e.Slot]]))]; },
  },
  events: ['EmotesChanged', 'EquippedEmotesChanged'],
});
// Clothing (classes/Shirt.yaml, Pants.yaml, ShirtGraphic.yaml; defaults: the API dump's): kept (OURS: not drawn yet;
// their templates are Roblox assets and our bodies have their own UVs).
defineClass('Clothing', 'CharacterAppearance', { creatable: false, props: { Color3: ['Color3', [1, 1, 1]] } });
defineClass('Shirt', 'Clothing', { props: { ShirtTemplate: ['string', ''] } });
defineClass('Pants', 'Clothing', { props: { PantsTemplate: ['string', ''] } });
defineClass('ShirtGraphic', 'CharacterAppearance', { props: { Color3: ['Color3', [1, 1, 1]], Graphic: ['string', ''] } });
defineClass('BodyColors', 'CharacterAppearance', {
  props: {
    HeadColor3: ['Color3', [0.992157, 0.917647, 0.552941]], TorsoColor3: ['Color3', [0.156863, 0.498039, 0.278431]], LeftArmColor3: ['Color3', [0.992157, 0.917647, 0.552941]],
    RightArmColor3: ['Color3', [0.992157, 0.917647, 0.552941]], LeftLegColor3: ['Color3', [0.0509804, 0.411765, 0.67451]], RightLegColor3: ['Color3', [0.0509804, 0.411765, 0.67451]],
    // The older BrickColor views of the same colours (each the nearest named colour; setting one sets its Color3).
    HeadColor: ['BrickColor', null], TorsoColor: ['BrickColor', null], LeftArmColor: ['BrickColor', null], RightArmColor: ['BrickColor', null], LeftLegColor: ['BrickColor', null], RightLegColor: ['BrickColor', null],
  },
});
const BODY_BRICK = ['HeadColor', 'TorsoColor', 'LeftArmColor', 'RightArmColor', 'LeftLegColor', 'RightLegColor'];
defineClass('BodyShape', 'Instance', { props: Object.fromEntries(SHAPE_PROPS.map(([prop, k]) => [prop, ['number', BODY_PRESETS.studio[k]]])) });
// Joints (web/assembly.js holds what they do). JointInstance: Part1 sits at Part0 * C0 * C1:Inverse()
// (a Motor turned CurrentAngle about Z between them, a Motor6D its Transform: what Animators write).
// WeldConstraint keeps the offset its parts had when it became active. Active is the engine's (a
// joint in a cycle, or joining two anchored assemblies, is inactive). ChildName mirrors Part1's Name.
defineClass('JointInstance', 'Instance', { creatable: false, props: { Part0: ['Instance', null], Part1: ['Instance', null], C0: ['CFrame'], C1: ['CFrame'], Enabled: ['bool', true], Active: ['bool', false] } });
defineClass('Weld', 'JointInstance', {});
defineClass('Snap', 'JointInstance', {});
// The old surface joints (deprecated, still loaded and made): ManualWeld "functions identically to Weld"; Glue "can break
// when enough force is applied" and ManualGlue "functions identically to the Glue class" (OURS: neither breaks; both
// hold as a Weld does: web/assembly.js). Glue's F0-F3 (its faces) are kept.
defineClass('ManualSurfaceJointInstance', 'JointInstance', { creatable: false });
defineClass('ManualWeld', 'ManualSurfaceJointInstance', {});
defineClass('ManualGlue', 'ManualSurfaceJointInstance', {});
defineClass('Glue', 'JointInstance', { props: { F0: ['Vector3', [0, 0, 0]], F1: ['Vector3', [0, 0, 0]], F2: ['Vector3', [0, 0, 0]], F3: ['Vector3', [0, 0, 0]] } });
defineClass('Motor', 'JointInstance', { props: { CurrentAngle: ['number', 0], DesiredAngle: ['number', 0], MaxVelocity: ['number', 0] },
  methods: { SetDesiredAngle(self, a) { self.dm.set(self, 'DesiredAngle', +a || 0); return []; } } }); // "Sets DesiredAngle" (classes/Motor.yaml)
defineClass('Motor6D', 'Motor', { props: { Transform: ['CFrame'], ChildName: ['string', ''] } });
// Constraints (mashup-research/ROBLOX_CONSTRAINTS_2026-11-26.md; runtime/constraints.js does what they do): between
// two Attachments' parts. Defaults: rbx-dom's (Instance.new's; its nulls are infinities). Color: a BrickColor (UNSURE:
// its default, Medium stone grey here); Visible ropes, rods and springs are drawn in it (runtime/constraintdraw.js).
// The Softlock*UponReachingTarget flags aren't kept (no docs). Active, CurrentAngle, CurrentDistance,
// CurrentLength, CurrentPosition: the engine's.
const ANG = { AngularResponsiveness: ['number', 45], AngularSpeed: ['number', 0], AngularVelocity: ['number', 0], LowerAngle: ['number', -45], UpperAngle: ['number', 45], ServoMaxTorque: ['number', 0], TargetAngle: ['number', 0] };
defineClass('Constraint', 'Instance', { creatable: false, props: { Active: ['bool', false], Attachment0: ['Instance', null], Attachment1: ['Instance', null], Color: ['BrickColor', 194], Enabled: ['bool', true], Visible: ['bool', false] } });
// RigidConstraint (classes/RigidConstraint.yaml): its two attachments "stay in the same relative position/orientation"
// (web/assembly.js joins their parts as one assembly, the attachments made to meet).
defineClass('RigidConstraint', 'Constraint');
// AnimationConstraint (classes/AnimationConstraint.yaml; devforum.roblox.com/t/4298561, /t/3266099): Attachment1 held
// at Attachment0 * Transform (what Animators write, as a Motor6D's). IsKinematic: exactly, its parts one assembly
// (web/assembly.js). Not kinematic: driven there by a force and a torque (runtime/constraints.js), springs of natural
// frequency Strength * 60 Hz and damping ratio Damping, capped at MaxForce and MaxTorque. C0, C1, Part0, Part1:
// read-only aliases of Attachment0.CFrame, Attachment1.CFrame and their parts (DataModel.readout). Defaults:
// robloxapi.github.io's (IsKinematic false: "AnimationConstraints, outside of the Avatar Joint Upgrade, spawn with
// IsKinematic = False").
// The part an Animator's pose for a joint moves: a Motor6D's Part1, an AnimationConstraint's Attachment1's part.
function posedPart(j) {
  if (j.ClassName === 'Motor6D') return j.props.Part1 || null;
  if (j.ClassName !== 'AnimationConstraint') return null;
  const a = j.props.Attachment1, p = a && !a.destroyed && isA(a.ClassName, 'Attachment') ? a.parent : null;
  return p && isA(p.ClassName, 'BasePart') ? p : null;
}
defineClass('AnimationConstraint', 'Constraint', { props: { AngularDamping: ['number', 1], AngularStrength: ['number', 1], IsKinematic: ['bool', false], LinearDamping: ['number', 1], LinearStrength: ['number', 1], MaxForce: ['number', 10000], MaxTorque: ['number', 10000], Transform: ['CFrame'], C0: ['CFrame'], C1: ['CFrame'], Part0: ['Instance', null], Part1: ['Instance', null] } });
defineClass('HingeConstraint', 'Constraint', { props: { ...ANG, ActuatorType: ['Enum.ActuatorType', 'None'], CurrentAngle: ['number', 0], LimitsEnabled: ['bool', false], MotorMaxAcceleration: ['number', 500000], MotorMaxTorque: ['number', 0], Radius: ['number', 0.15], Restitution: ['number', 0] } });
defineClass('BallSocketConstraint', 'Constraint', { props: { LimitsEnabled: ['bool', false], MaxFrictionTorque: ['number', 0], Radius: ['number', 0.15], Restitution: ['number', 0], TwistLimitsEnabled: ['bool', false], TwistLowerAngle: ['number', -45], TwistUpperAngle: ['number', 45], UpperAngle: ['number', 45] } });
defineClass('PlaneConstraint', 'Constraint', {}); // (Attachment1 kept on the plane through Attachment0 normal to its primary axis)
defineClass('Plane', 'PlaneConstraint', {}); // (classes/Plane.yaml, deprecated: PlaneConstraint's old name; runtime/constraints.js treats it as one)
defineClass('RopeConstraint', 'Constraint', { props: { CurrentDistance: ['number', 0], Length: ['number', 5], Restitution: ['number', 0], Thickness: ['number', 0.1], WinchEnabled: ['bool', false], WinchForce: ['number', 10000], WinchResponsiveness: ['number', 45], WinchSpeed: ['number', 2], WinchTarget: ['number', 5] } });
defineClass('RodConstraint', 'Constraint', { props: { CurrentDistance: ['number', 0], Length: ['number', 5], LimitAngle0: ['number', 90], LimitAngle1: ['number', 90], LimitsEnabled: ['bool', false], Thickness: ['number', 0.1] } });
defineClass('SpringConstraint', 'Constraint', { props: { Coils: ['number', 3], CurrentLength: ['number', 0], Damping: ['number', 0], FreeLength: ['number', 1], LimitsEnabled: ['bool', false], MaxForce: ['number', Infinity], MaxLength: ['number', 5], MinLength: ['number', 0], Radius: ['number', 0.4], Stiffness: ['number', 0], Thickness: ['number', 0.1] } });
defineClass('SlidingBallConstraint', 'Constraint', { creatable: false, props: { ActuatorType: ['Enum.ActuatorType', 'None'], CurrentPosition: ['number', 0], LimitsEnabled: ['bool', false], LinearResponsiveness: ['number', 45], LowerLimit: ['number', 0], MotorMaxAcceleration: ['number', Infinity], MotorMaxForce: ['number', 0], Restitution: ['number', 0], ServoMaxForce: ['number', 0], Size: ['number', 0.15], Speed: ['number', 0], TargetPosition: ['number', 0], UpperLimit: ['number', 5], Velocity: ['number', 0] } });
defineClass('PrismaticConstraint', 'SlidingBallConstraint', {});
// WorldRotationAxis (read-only): the rotation axis in world space, Attachment0's X turned by InclinationAngle toward its Y
// (worked out when read).
defineClass('CylindricalConstraint', 'SlidingBallConstraint', { props: { ...ANG, WorldRotationAxis: ['Vector3', [1, 0, 0]], AngularActuatorType: ['Enum.ActuatorType', 'None'], AngularLimitsEnabled: ['bool', false], AngularRestitution: ['number', 0], CurrentAngle: ['number', 0], InclinationAngle: ['number', 0], MotorMaxAngularAcceleration: ['number', 500000], MotorMaxTorque: ['number', 0], RotationAxisVisible: ['bool', false] } });
defineClass('UniversalConstraint', 'Constraint', { props: { LimitsEnabled: ['bool', false], MaxAngle: ['number', 45], Radius: ['number', 0.2], Restitution: ['number', 0] } });
// BuoyancySensor (classes/BuoyancySensor.yaml): under a part, whether it's all under Terrain water and whether any of
// it touches water (runtime/constraints.js, every physics step while UpdateType is OnRead: OURS, always current rather
// than worked out on read). UpdateType Manual: never recomputed; scripts set the outputs (SensorBase.yaml), and any
// change to one fires OnSensorOutputChanged.
defineClass('SensorBase', 'Instance', { creatable: false, props: { UpdateType: ['Enum.SensorUpdateType', 'OnRead'] }, methods: { Sense() { return []; } }, events: ['OnSensorOutputChanged'] }); // (Sense: its outputs are already this step's)
defineClass('BuoyancySensor', 'SensorBase', { props: { FullySubmerged: ['bool', false], TouchingSurface: ['bool', false] } });
// Physics-based character controllers (classes/ControllerManager.yaml and its controllers; runtime/controllers.js moves
// the RootPart, through the movers' force path in runtime/constraints.js). Defaults from robloxapi.github.io (the docs
// give none). A ControllerManager activates its ActiveController, a ControllerBase among its children, while its
// RootPart is in the Workspace: a GroundController only while its GroundSensor senses a part, a ClimbController only
// while its ClimbSensor does (else it stays set and is tried again each step, as documented). The active one's Active is
// true, every other controller's false. FacingDirection and UpDirection are unitized when set (a zero, NaN or infinite
// one ignored); MovingDirection is used at most 1 long. StandForce, StandSpeed and AccelerationLean are public but
// undocumented: StandForce caps the stand force and StandSpeed the speed it rises at (OURS); AccelerationLean is kept
// (no lean here). AirController.LinearImpulse is Hidden (left out).
defineClass('ControllerManager', 'Instance', { props: { ActiveController: ['Instance', null], BaseMoveSpeed: ['number', 16], BaseTurnSpeed: ['number', 8], ClimbSensor: ['Instance', null], FacingDirection: ['Vector3', [0, 0, 1]], GroundSensor: ['Instance', null], MovingDirection: ['Vector3', [0, 0, 0]], RootPart: ['Instance', null], UpDirection: ['Vector3', [0, 1, 0]] } });
defineClass('ControllerBase', 'Instance', { creatable: false, props: { Active: ['bool', false], BalanceRigidityEnabled: ['bool', false], MoveSpeedFactor: ['number', 1] } });
defineClass('GroundController', 'ControllerBase', { props: { AccelerationLean: ['number', 1], AccelerationTime: ['number', 0], BalanceMaxTorque: ['number', 10000], BalanceSpeed: ['number', 100], DecelerationTime: ['number', 0], Friction: ['number', 2], FrictionWeight: ['number', 1], GroundOffset: ['number', 1], StandForce: ['number', 10000], StandSpeed: ['number', 100], TurnSpeedFactor: ['number', 1] } });
defineClass('AirController', 'ControllerBase', { props: { BalanceMaxTorque: ['number', 10000], BalanceSpeed: ['number', 100], MaintainAngularMomentum: ['bool', true], MaintainLinearMomentum: ['bool', true], MoveMaxForce: ['number', 1000], TurnMaxTorque: ['number', 10000], TurnSpeedFactor: ['number', 1] } });
defineClass('ClimbController', 'ControllerBase', { props: { AccelerationTime: ['number', 0], BalanceMaxTorque: ['number', 10000], BalanceSpeed: ['number', 100], MoveMaxForce: ['number', 10000] } });
defineClass('SwimController', 'ControllerBase', { props: { AccelerationTime: ['number', 0], PitchMaxTorque: ['number', 10000], PitchSpeedFactor: ['number', 1], RollMaxTorque: ['number', 10000], RollSpeedFactor: ['number', 1] } });
// ControllerPartSensor (classes/ControllerPartSensor.yaml), under a part: Floor (and ClassicFloor) senses straight down
// from the part, SearchDistance studs from its position (UNSURE: from its centre); Ladder (and ClassicLadder) senses
// along the part's LookVector, SearchDistance studs, at heights from LadderSearchHeight - LadderSearchOffset down to
// -LadderSearchOffset about it (OURS: TrussParts are the ladders, as our Humanoid climbs). Outputs: SensedPart, HitFrame
// (at the hit, unturned: UNSURE), HitNormal, SensedMaterial (Air with nothing sensed; HitFrame and HitNormal then keep
// their last values). Updated every physics step while UpdateType is OnRead (OURS: always current, as BuoyancySensor).
// GetExtents (NotBrowsable, undocumented) is left out.
defineClass('ControllerSensor', 'SensorBase', { creatable: false });
defineClass('ControllerPartSensor', 'ControllerSensor', { props: { HitFrame: ['CFrame', null], HitNormal: ['Vector3', [0, 1, 0]], LadderSearchHeight: ['number', 6], LadderSearchOffset: ['number', 5], SearchDistance: ['number', 0], SensedMaterial: ['Enum.Material', 'Air'], SensedPart: ['Instance', null], SensorMode: ['Enum.SensorMode', 'Floor'] } });
// AtmosphereSensor (classes/AtmosphereSensor.yaml): the air at its part: AirDensity (the Workspace's: UNSURE whether
// Roblox's thins with height) and RelativeWindVelocity (GlobalWind less the part's own velocity at its position).
defineClass('AtmosphereSensor', 'SensorBase', { props: { AirDensity: ['number', 0], RelativeWindVelocity: ['Vector3', [0, 0, 0]] } });
// NoCollisionConstraint: no Attachments; Part0 and Part1 don't collide with each other.
defineClass('NoCollisionConstraint', 'Instance', { props: { Enabled: ['bool', true], Part0: ['Instance', null], Part1: ['Instance', null] } });
defineClass('VectorForce', 'Constraint', { props: { ApplyAtCenterOfMass: ['bool', false], Force: ['Vector3', [1000, 0, 0]], RelativeTo: ['Enum.ActuatorRelativeTo', 'Attachment0'] } });
// LineForce (classes/LineForce.yaml): Magnitude along the line from Attachment0 (or its assembly's centre of mass) to
// Attachment1, on Attachment0's part (and the opposite on Attachment1's, ReactionForceEnabled); InverseSquareLaw divides it
// by the distance squared, then held to MaxForce. TorsionSpringConstraint (classes/TorsionSpringConstraint.yaml): turns the
// attachments' secondary axes toward each other, Stiffness x the angle between them less Damping x how fast they turn
// apart, at most MaxTorque; CurrentAngle that angle (runtime/constraints.js).
defineClass('LineForce', 'Constraint', { props: { ApplyAtCenterOfMass: ['bool', false], InverseSquareLaw: ['bool', false], Magnitude: ['number', 1000], MaxForce: ['number', Infinity], ReactionForceEnabled: ['bool', false] } });
defineClass('TorsionSpringConstraint', 'Constraint', { props: { Coils: ['number', 8], CurrentAngle: ['number', 0], Damping: ['number', 0.01], LimitsEnabled: ['bool', false], MaxAngle: ['number', 45], MaxTorque: ['number', Infinity], Radius: ['number', 0.4], Restitution: ['number', 0], Stiffness: ['number', 100] }, aliases: { LimitEnabled: 'LimitsEnabled' } }); // (LimitEnabled: an undocumented second name, as the API dump has it)
defineClass('Torque', 'Constraint', { props: { RelativeTo: ['Enum.ActuatorRelativeTo', 'Attachment0'], Torque: ['Vector3', [0, 0, 0]] } });
defineClass('LinearVelocity', 'Constraint', { props: { ForceLimitMode: ['Enum.ForceLimitMode', 'Magnitude'], ForceLimitsEnabled: ['bool', true], LineDirection: ['Vector3', [1, 0, 0]], LineVelocity: ['number', 0], MaxAxesForce: ['Vector3', [1000, 1000, 1000]], MaxForce: ['number', 1000], MaxPlanarAxesForce: ['Vector2', [1000, 1000]], PlaneVelocity: ['Vector2', [0, 0]], PrimaryTangentAxis: ['Vector3', [1, 0, 0]], ReactionForceEnabled: ['bool', true], RelativeTo: ['Enum.ActuatorRelativeTo', 'World'], SecondaryTangentAxis: ['Vector3', [0, 1, 0]], VectorVelocity: ['Vector3', [0, 0, 0]], VelocityConstraintMode: ['Enum.VelocityConstraintMode', 'Vector'] } });
defineClass('AngularVelocity', 'Constraint', { props: { AngularVelocity: ['Vector3', [0, 0, 0]], MaxTorque: ['number', 0], ReactionTorqueEnabled: ['bool', false], RelativeTo: ['Enum.ActuatorRelativeTo', 'World'] } });
defineClass('AlignPosition', 'Constraint', { props: { ApplyAtCenterOfMass: ['bool', false], ForceLimitMode: ['Enum.ForceLimitMode', 'Magnitude'], ForceRelativeTo: ['Enum.ActuatorRelativeTo', 'World'], MaxAxesForce: ['Vector3', [10000, 10000, 10000]], MaxForce: ['number', 10000], MaxVelocity: ['number', Infinity], Mode: ['Enum.PositionAlignmentMode', 'TwoAttachment'], Position: ['Vector3', [0, 0, 0]], ReactionForceEnabled: ['bool', false], Responsiveness: ['number', 10], RigidityEnabled: ['bool', false] } });
// AlignOrientation (classes/AlignOrientation.yaml; runtime/constraints.js): PrimaryAxis, SecondaryAxis and LookAtPosition
// are views of CFrame (not saved, as the API dump has them: DataModel.set, place, readout; alignViews).
defineClass('AlignOrientation', 'Constraint', { props: { AlignType: ['Enum.AlignType', 'AllAxes'], CFrame: ['CFrame'],
  PrimaryAxis: ['Vector3', [1, 0, 0]], SecondaryAxis: ['Vector3', [0, 1, 0]], LookAtPosition: ['Vector3', [0, 0, 0]], MaxAngularVelocity: ['number', Infinity], MaxTorque: ['number', 10000], Mode: ['Enum.OrientationAlignmentMode', 'TwoAttachment'], PrimaryAxisOnly: ['bool', false], ReactionTorqueEnabled: ['bool', false], Responsiveness: ['number', 10], RigidityEnabled: ['bool', false] } });
defineClass('WeldConstraint', 'Instance', { props: { Part0: ['Instance', null], Part1: ['Instance', null], Enabled: ['bool', true], Active: ['bool', false] } });
// Local lights: direct children of a BasePart (mashup-research/ROBLOX_LIGHTING_2026-10-09.md
// section 7). Instance.new defaults from rbx-dom's reflection database; Range is
// clamped to 120 studs and Angle to [0, 180] when set (Roblox clamps them). Drawn
// by runtime/locallights.js.
defineClass('Light', 'Instance', { creatable: false, props: { Brightness: ['number', 1], Color: ['Color3', [1, 1, 1]], Enabled: ['bool', true], Shadows: ['bool', false] } });
defineClass('PointLight', 'Light', { props: { Range: ['number', 8] } });
// ParticleEmitter: Roblox's properties and defaults, from the API dump (as its serialised strings);
// ProximityPrompt and ProximityPromptService (classes/ProximityPrompt.yaml, ProximityPromptService.yaml;
// mashup-research/ROBLOX_PROMPTS_2026-11-29.md): which prompts show, holds and triggers run in runtime/prompts.js; the
// default UI is Roblox's own ProximityPrompt CoreScript (web/corescripts/ProximityPrompt.luau). InputHoldBegin /
// InputHoldEnd: a hold begun or ended as by the prompt's key.
defineClass('ProximityPrompt', 'Instance', {
  props: {
    ActionText: ['string', 'Interact'], AutoLocalize: ['bool', true], ClickablePrompt: ['bool', true], Enabled: ['bool', true], Exclusivity: ['Enum.ProximityPromptExclusivity', 'OnePerButton'],
    GamepadKeyCode: ['Enum.KeyCode', 'ButtonX'], HoldDuration: ['number', 0], KeyboardKeyCode: ['Enum.KeyCode', 'E'], MaxActivationDistance: ['number', 10], MaxIndicatorDistance: ['number', 0],
    ObjectText: ['string', ''], RequiresLineOfSight: ['bool', true], RootLocalizationTable: ['Instance', null], Style: ['Enum.ProximityPromptStyle', 'Default'], UIOffset: ['Vector2', [0, 0]],
    CollisionGroup: ['string', 'Default'], // (in the API dump, undescribed. UNSURE: the line-of-sight ray's group; runtime/prompts.js)
  },
  methods: {
    InputHoldBegin(self) { if (self.dm.hooks.prompts) self.dm.hooks.prompts.holdBegin(self); return []; },
    InputHoldEnd(self) { if (self.dm.hooks.prompts) self.dm.hooks.prompts.holdEnd(self); return []; },
  },
  events: ['IndicatorHidden', 'IndicatorShown', 'PromptButtonHoldBegan', 'PromptButtonHoldEnded', 'PromptHidden', 'PromptShown', 'TriggerEnded', 'Triggered'],
});
defineClass('ProximityPromptService', 'Instance', {
  creatable: false, service: true,
  props: { Enabled: ['bool', true], MaxIndicatorsVisible: ['number', 16], MaxPromptsVisible: ['number', 16] },
  events: ['IndicatorHidden', 'IndicatorShown', 'PromptButtonHoldBegan', 'PromptButtonHoldEnded', 'PromptHidden', 'PromptShown', 'PromptTriggerEnded', 'PromptTriggered'],
});
// Fire, Smoke, Sparkles (classes/Fire.yaml, Smoke.yaml, Sparkles.yaml): preset particle effects under a BasePart or an
// Attachment, drawn by runtime/legacyeffects.js as particle emitters of its own (no script can reach them).
defineClass('Fire', 'Instance', {
  props: { Color: ['Color3', [0.92549, 0.545098, 0.27451]], Enabled: ['bool', true], Heat: ['number', 9], LocalTransparencyModifier: ['number', 0], SecondaryColor: ['Color3', [0.545098, 0.313726, 0.215686]], Size: ['number', 5], TimeScale: ['number', 1] },
  aliases: { size: 'Size' },
});
defineClass('Smoke', 'Instance', { props: { Color: ['Color3', [1, 1, 1]], Enabled: ['bool', true], LocalTransparencyModifier: ['number', 0], Opacity: ['number', 0.5], RiseVelocity: ['number', 1], Size: ['number', 1], TimeScale: ['number', 1] } });
// Sparkles.Color: hidden, "functions identically" to SparkleColor (an alias here).
defineClass('Sparkles', 'Instance', { props: { Enabled: ['bool', true], LocalTransparencyModifier: ['number', 0], SparkleColor: ['Color3', [0.564706, 0.0980392, 1]], TimeScale: ['number', 1] }, aliases: { Color: 'SparkleColor' } });
// Beam and Trail (classes/Beam.yaml, Trail.yaml): ribbons between two Attachments, drawn by runtime/ribbons.js with
// the particles' shading (LightEmission, LightInfluence, Brightness). Beam:SetTextureOffset and Trail:Clear reach the
// renderer as hidden events (__TextureOffset: ours; OnClearRequested: Roblox's).
const RIBBON = {
  Attachment0: ['Attachment', null], Attachment1: ['Attachment', null], Brightness: ['number', 1], Color: ['ColorSequence', '0 1 1 1 0 1 1 1 1 0 '],
  Enabled: ['bool', true], FaceCamera: ['bool', false], LightEmission: ['number', 0], LightInfluence: ['number', 0], LocalTransparencyModifier: ['number', 0],
  Texture: ['string', ''], TextureLength: ['number', 1], TextureMode: ['Enum.TextureMode', 'Stretch'], Transparency: ['NumberSequence', '0 0.5 0 1 0.5 0 '],
};
defineClass('Beam', 'Instance', {
  props: { ...RIBBON, CurveSize0: ['number', 0], CurveSize1: ['number', 0], Segments: ['number', 10], TextureSpeed: ['number', 1], Width0: ['number', 1], Width1: ['number', 1], ZOffset: ['number', 0] },
  methods: { SetTextureOffset(self, offset = 0) { self.dm.fire(self, '__TextureOffset', [+offset || 0]); return []; } },
  events: ['__TextureOffset'],
});
defineClass('Trail', 'Instance', {
  props: { ...RIBBON, Lifetime: ['number', 2], MaxLength: ['number', 0], MinLength: ['number', 0.1], WidthScale: ['NumberSequence', '0 1 0 1 1 0 '] },
  methods: { Clear(self) { self.dm.fire(self, 'OnClearRequested', []); return []; } },
  events: ['OnClearRequested'],
});
// behaviour in mashup-research/ROBLOX_PARTICLES_2026-11-13.md. Emit and Clear fire the hidden events
// Roblox has for them (OnEmitRequested, OnClearRequested); the renderer (runtime/particles.js) does
// the rest. LightInfluence is 0 from Instance.new, 1 when inserted with the editor's tools.
defineClass('ParticleEmitter', 'Instance', {
  props: {
    Acceleration: ['Vector3', [0, 0, 0]], Brightness: ['number', 1], Color: ['ColorSequence', '0 1 1 1 0 1 1 1 1 0 '], Drag: ['number', 0],
    EmissionDirection: ['Enum.NormalId', 'Top'], Enabled: ['bool', true], FlipbookBlendFrames: ['bool', true], FlipbookFramerate: ['NumberRange', '1 1 '],
    FlipbookLayout: ['Enum.ParticleFlipbookLayout', 'None'], FlipbookMode: ['Enum.ParticleFlipbookMode', 'Loop'], FlipbookSizeX: ['number', 1], FlipbookSizeY: ['number', 1],
    FlipbookStartRandom: ['bool', false], Lifetime: ['NumberRange', '5 10 '], LightEmission: ['number', 0], LightInfluence: ['number', 0], LockedToPart: ['bool', false],
    Orientation: ['Enum.ParticleOrientation', 'FacingCamera'], Rate: ['number', 20], RotSpeed: ['NumberRange', '0 0 '], Rotation: ['NumberRange', '0 0 '],
    Shape: ['Enum.ParticleEmitterShape', 'Box'], ShapeInOut: ['Enum.ParticleEmitterShapeInOut', 'Outward'], ShapePartial: ['number', 1], ShapeStyle: ['Enum.ParticleEmitterShapeStyle', 'Volume'],
    Size: ['NumberSequence', '0 1 0 1 1 0 '], Speed: ['NumberRange', '5 5 '], SpreadAngle: ['Vector2', [0, 0]], Squash: ['NumberSequence', '0 0 0 1 0 0 '],
    Texture: ['string', 'rbxasset://textures/particles/sparkles_main.dds'], TimeScale: ['number', 1], Transparency: ['NumberSequence', '0 0 0 1 0 0 '],
    VelocityInheritance: ['number', 0], WindAffectsDrag: ['bool', false], ZOffset: ['number', 0],
    // The detail and warp textures and their animation, AlphaErosion, BaseWarpStrength (in the API dump, undescribed): kept
    // (OURS: not drawn). FlipbookIncompatible ("The error message to display if the Texture is incompatible for a
    // flipbook"): read-only, the dump's message (OURS: textures aren't checked).
    AlphaErosion: ['NumberSequence', '0 0 0 1 0 0 '], BaseWarpStrength: ['NumberSequence', '0 1 0 1 1 0 '], FlipbookIncompatible: ['string', 'Particle texture must be 1024 by 1024 to use flipbooks.'],
    DetailContent: ['Content', null], DetailEnabled: ['bool', false], DetailRotSpeed: ['NumberRange', '0 0 '], DetailRotation: ['NumberRange', '0 0 '], DetailScrollSpeedX: ['NumberSequence', '0 0 0 1 0 0 '], DetailScrollSpeedY: ['NumberSequence', '0 0 0 1 0 0 '], DetailSize: ['NumberSequence', '0 1 0 1 1 0 '], DetailSquash: ['NumberSequence', '0 0 0 1 0 0 '], DetailWarpStrength: ['NumberSequence', '0 1 0 1 1 0 '],
    WarpContent: ['Content', null], WarpEnabled: ['bool', false], WarpRotSpeed: ['NumberRange', '0 0 '], WarpRotation: ['NumberRange', '0 0 '], WarpScrollSpeedX: ['NumberSequence', '0 0 0 1 0 0 '], WarpScrollSpeedY: ['NumberSequence', '0 0 0 1 0 0 '], WarpSize: ['NumberSequence', '0 1 0 1 1 0 '], WarpSquash: ['NumberSequence', '0 0 0 1 0 0 '],
    // Claude Studio's own extras (not in Roblox; STUDIO_OWN): the particles light their surroundings
    // (LightRange studs), and collide with parts. The fidelity tier budgets both (runtime/quality.js).
    CastLight: ['bool', false], LightRange: ['number', 8], Collision: ['Enum.ParticleCollision', 'None'], Bounciness: ['number', 0.5],
  },
  methods: {
    Emit(self, n = 16) { self.dm.fire(self, 'OnEmitRequested', [Math.max(0, Math.floor(+n || 0))]); return []; },
    Clear(self) { self.dm.fire(self, 'OnClearRequested', []); return []; },
    FastForward(self, frames) { self.dm.fire(self, 'OnFastForwardRequested', [Math.max(0, Math.floor(+frames || 0))]); return []; },
  },
  events: ['OnEmitRequested', 'OnClearRequested', 'OnFastForwardRequested'],
});
// ParticleEmitter2D (classes/ParticleEmitter2D.yaml; NotBrowsable, beta): 2D particles for UI, emitted from its parent
// GuiObject and drawn over it (runtime/particles2d.js). Defaults: the API dump's. Emit, Clear and FastForward fire the
// hidden events the dump lists (OnEmitRequested, OnClearRequested; FastForward's: our own, as ParticleEmitter's).
// The detail and warp textures, AlphaErosion and BaseWarpStrength (in the dump, undescribed): kept (OURS: not drawn).
defineClass('ParticleEmitter2D', 'Instance', {
  props: {
    Acceleration: ['Vector2', [0, 0]], Blend: ['number', 0], Brightness: ['number', 1], Color: ['ColorSequence', '0 1 1 1 0 1 1 1 1 0 '], Drag: ['number', 0],
    EmissionAngle: ['number', 0], EmissionMode: ['Enum.ParticleEmitter2DEmissionMode', 'BoundingBox'], EmissionOffset: ['Vector2', [0, 0]], EmissionSpread: ['Vector2', [0, 0]],
    Enabled: ['bool', true], FlipbookBlendFrames: ['bool', true], FlipbookFramerate: ['NumberRange', '1 1 '], FlipbookLayout: ['Enum.ParticleFlipbookLayout', 'None'],
    FlipbookMode: ['Enum.ParticleFlipbookMode', 'Loop'], FlipbookSizeX: ['number', 1], FlipbookSizeY: ['number', 1], FlipbookStartRandom: ['bool', false],
    Lifetime: ['NumberRange', '5 10 '], LightInfluence: ['number', 0], LockedToParent: ['bool', false], Rate: ['number', 20], RotSpeed: ['NumberRange', '0 0 '],
    Rotation: ['NumberRange', '0 0 '], Size: ['NumberSequence', '0 32 0 1 32 0 '], Speed: ['NumberRange', '64 64 '], SpreadAngle: ['number', 0],
    Squash: ['NumberSequence', '0 0 0 1 0 0 '], TextureContent: ['Content', null], TimeScale: ['number', 1], Transparency: ['NumberSequence', '0 0 0 1 0 0 '], ZIndex: ['number', 1],
    AlphaErosion: ['NumberSequence', '0 0 0 1 0 0 '], BaseWarpStrength: ['NumberSequence', '0 1 0 1 1 0 '],
    DetailContent: ['Content', null], DetailEnabled: ['bool', false], DetailRotSpeed: ['NumberRange', '0 0 '], DetailRotation: ['NumberRange', '0 0 '], DetailScrollSpeedX: ['NumberSequence', '0 0 0 1 0 0 '], DetailScrollSpeedY: ['NumberSequence', '0 0 0 1 0 0 '], DetailSize: ['NumberSequence', '0 1 0 1 1 0 '], DetailSquash: ['NumberSequence', '0 0 0 1 0 0 '], DetailWarpStrength: ['NumberSequence', '0 1 0 1 1 0 '],
    WarpContent: ['Content', null], WarpEnabled: ['bool', false], WarpRotSpeed: ['NumberRange', '0 0 '], WarpRotation: ['NumberRange', '0 0 '], WarpScrollSpeedX: ['NumberSequence', '0 0 0 1 0 0 '], WarpScrollSpeedY: ['NumberSequence', '0 0 0 1 0 0 '], WarpSize: ['NumberSequence', '0 1 0 1 1 0 '], WarpSquash: ['NumberSequence', '0 0 0 1 0 0 '],
  },
  methods: {
    Emit(self, n = 16) { self.dm.fire(self, 'OnEmitRequested', [Math.max(0, Math.floor(+n || 0))]); return []; },
    Clear(self) { self.dm.fire(self, 'OnClearRequested', []); return []; },
    FastForward(self, frames) { self.dm.fire(self, 'OnFastForwardRequested', [Math.max(0, Math.floor(+frames || 0))]); return []; },
  },
  events: ['OnEmitRequested', 'OnClearRequested', 'OnFastForwardRequested'],
});
defineClass('SpotLight', 'Light', { props: { Range: ['number', 16], Angle: ['number', 90], Face: ['Enum.NormalId', 'Front'] } });
defineClass('SurfaceLight', 'Light', { props: { Range: ['number', 16], Angle: ['number', 90], Face: ['Enum.NormalId', 'Front'] } });
export const LIGHT_RANGE_MAX = 120;
// The camera (create.roblox.com/docs/reference/engine/classes/Camera). The engine
// writes CFrame and Focus each frame unless CameraType is Scriptable, when the
// script's CFrame is what's drawn (runtime/camera.js). FieldOfView is vertical, in
// degrees, clamped to [1, 120]. Projections are cameraLens's (a pinhole, or orthographic) from these properties:
// viewport pixels from the top-left, depth in studs along LookVector; the screen
// is the viewport less the GUI inset at the top (runtime/gui.js).
defineClass('Camera', 'PVInstance', {
  props: {
    CFrame: ['CFrame', null], Focus: ['CFrame', null], FieldOfView: ['number', 70], CameraType: ['Enum.CameraType', 'Custom'],
    CameraSubject: ['Instance', null], ViewportSize: ['Vector2', [1, 1]], NearPlaneZ: ['number', -0.1],
    // DiagonalFieldOfView and MaxAxisFieldOfView (classes/Camera.yaml): FieldOfView (vertical) seen across the viewport's
    // diagonal and its longer side; setting one sets FieldOfView (DataModel.set; read: readout). FieldOfViewMode, HeadLocked,
    // HeadScale, VRTiltAndRollEnabled: kept (OURS: a resize keeps the vertical field of view; no VR).
    DiagonalFieldOfView: ['number', 88.8765335], MaxAxisFieldOfView: ['number', 70], FieldOfViewMode: ['Enum.FieldOfViewMode', 'Vertical'],
    HeadLocked: ['bool', true], HeadScale: ['number', 1], VRTiltAndRollEnabled: ['bool', false],
    // ProjectionType Orthographic: parallel lines stay parallel, sizes don't shrink with distance; OrthographicSize studs
    // span the viewport's axis OrthographicMode picks. ViewStretch stretches the other axis, up to 2:1 (both
    // projections). Drawn, projected and picked through cameraLens below.
    ProjectionType: ['Enum.ProjectionType', 'Perspective'], OrthographicSize: ['number', 35], OrthographicMode: ['Enum.OrthographicMode', 'Vertical'], ViewStretch: ['number', 1],
  },
  methods: {
    // SetRoll (Scriptable only, else a warning; lost when CameraType leaves Scriptable): a turn about the camera's Z kept
    // beside CFrame; GetRoll gives it back; GetRenderCFrame is CFrame with it (runtime/camera.js draws that).
    GetRoll(self) { return [self.roll || 0]; },
    // Camera is a PVInstance (Roblox's class tree): its pivot is its CFrame.
    GetPivot(self) { return [self.props.CFrame || new CF()]; },
    PivotTo(self, cf) { if (!(cf instanceof CF)) throw new Error('Unable to cast value to CFrame'); self.dm.set(self, 'CFrame', cf); return []; },
    SetRoll(self, r) {
      if (enumName(self.props.CameraType) !== 'Scriptable') { console.warn('Camera:SetRoll works only while CameraType is Scriptable'); return []; }
      self.roll = +r || 0; self.dm.notify(self, 'Roll'); return [];
    },
    GetRenderCFrame(self) { return [renderCFrame(self)]; },
    // GetPartsObscuringTarget(castPoints, ignoreList): the parts in the way of the lines from the camera to the points
    // (each line cast again past what it hit; queryable parts, as Raycast's; OURS: CanCollide doesn't matter).
    GetPartsObscuringTarget(self, points, ignore) {
      const list = (points instanceof LuaTable ? points.list() : points || []).filter(p => p instanceof V3);
      const skip = (ignore instanceof LuaTable ? ignore.list() : ignore || []).filter(i => i instanceof Instance);
      const cf = self.props.CFrame || new CF(), o = new V3(cf.x, cf.y, cf.z), found = new Set();
      for (const p of list) {
        const filter = [...skip];
        for (let k = 0; k < 64; k++) {
          const [hit] = self.dm.raycast(o, new V3(p.x - o.x, p.y - o.y, p.z - o.z), { filter: [...filter, ...found] });
          if (!hit || hit.ClassName === 'Terrain') break;
          found.add(hit); filter.push(hit);
        }
      }
      return [[...found]];
    },
    // ZoomToExtents(boxCFrame, boxSize): the camera keeps its direction and moves back from the box's centre until the
    // box's bounding sphere fits the narrower field of view (OURS: the page doesn't give the fit).
    ZoomToExtents(self, cf, size) {
      if (!(cf instanceof CF) || !(size instanceof V3)) throw new Error('Unable to cast value to CFrame');
      const P = self.props, cam = P.CFrame || new CF(), m = cam.m, a = P.ViewportSize.x / P.ViewportSize.y;
      const v = P.FieldOfView * Math.PI / 180, h = 2 * Math.atan(Math.tan(v / 2) * a), r = Math.hypot(size.x, size.y, size.z) / 2;
      const dist = r / Math.sin(Math.min(v, h) / 2), back = [m[5], m[8], m[11]];
      self.dm.set(self, 'CFrame', cam.withPosition(cf.x + back[0] * dist, cf.y + back[1] * dist, cf.z + back[2] * dist));
      self.dm.set(self, 'Focus', new CF([cf.x, cf.y, cf.z, 1, 0, 0, 0, 1, 0, 0, 0, 1]));
      return [];
    },
    WorldToViewportPoint(self, p) { return cameraProject(self, p, 0); },
    WorldToScreenPoint(self, p) { return cameraProject(self, p, GUI_INSET_PX); },
    // The engine half of ViewportPointToRay / ScreenPointToRay (luau/lib_raycast.h builds the Ray).
    __studioPointToRay(self, x, y, depth, inset) {
      const { o, u } = cameraRay(self, x, y + inset);
      return [new V3(o[0] + u[0] * (depth || 0), o[1] + u[1] * (depth || 0), o[2] + u[2] * (depth || 0)), new V3(u[0], u[1], u[2])];
    },
    // Interpolate(endPos, endFocus, duration) (deprecated, still used): a linear tween of CFrame's position and Focus,
    // stepped each frame (stepCameraTweens), CFrame turned towards Focus throughout; InterpolationFinished at the end.
    // Another call stops the older tween without the event. Scriptable only, else an error. UNSURE: whether the end
    // keeps endPos's own rotation (here it faces endFocus, as throughout).
    Interpolate(self, endPos, endFocus, duration) {
      if (!(endPos instanceof CF) || !(endFocus instanceof CF)) throw new Error('Interpolate: endPos and endFocus must be CFrames');
      if (enumName(self.props.CameraType) !== 'Scriptable') throw new Error('Interpolate can only be used when CameraType is Scriptable');
      const dm = self.dm, P = self.props, c0 = P.CFrame || new CF(), f0 = P.Focus || new CF();
      (dm.cameraTweens || (dm.cameraTweens = new Map())).set(self, { c0, f0, c1: endPos, f1: endFocus, t: 0, d: Math.max(0, +duration || 0) });
      return [];
    },
  },
  events: ['InterpolationFinished'],
});
// ViewportCamera (classes/ViewportCamera.yaml): "a Camera that replicates and is saved as authored content, for use with
// ViewportFrames or as a ThumbnailCamera": a Camera in every other way.
defineClass('ViewportCamera', 'Camera', {});
// A CFrame at `at` looking at `to` (Roblox's CFrame.lookAt, up +Y).
function lookAtCF(at, to) {
  let lx = to[0] - at[0], ly = to[1] - at[1], lz = to[2] - at[2];
  const n = Math.hypot(lx, ly, lz);
  if (n < 1e-9) return new CF([at[0], at[1], at[2], 1, 0, 0, 0, 1, 0, 0, 0, 1]);
  lx /= n; ly /= n; lz /= n;
  let rx = -lz, rz = lx, ry = 0; // look x up
  let rn = Math.hypot(rx, ry, rz);
  if (rn < 1e-9) { rx = 1; ry = 0; rz = 0; rn = 1; } // (looking straight up or down)
  rx /= rn; rz /= rn;
  const ux = ry * lz - rz * ly, uy = rz * lx - rx * lz, uz = rx * ly - ry * lx;
  return new CF([at[0], at[1], at[2], rx, ux, -lx, ry, uy, -ly, rz, uz, -lz]);
}
function stepCameraTweens(dm, dt) {
  for (const [cam, w] of dm.cameraTweens) {
    if (cam.destroyed) { dm.cameraTweens.delete(cam); continue; }
    w.t += dt;
    const a = w.d > 0 ? Math.min(1, w.t / w.d) : 1, L = (p, q) => p + (q - p) * a;
    const pos = [L(w.c0.x, w.c1.x), L(w.c0.y, w.c1.y), L(w.c0.z, w.c1.z)], focus = w.f0.lerp(w.f1, a);
    dm.set(cam, 'Focus', focus);
    dm.set(cam, 'CFrame', lookAtCF(pos, [focus.x, focus.y, focus.z]));
    if (a >= 1) { dm.cameraTweens.delete(cam); dm.fire(cam, 'InterpolationFinished', []); }
  }
}
const GUI_INSET_PX = 58; // Roblox's top bar (runtime/gui.js GUI_INSET)
export function renderCFrame(cam) { const cf = cam.props.CFrame || new CF(); return cam.roll ? cf.mul(CF.fromOrientation(0, 0, 0, 0, 0, cam.roll * 180 / Math.PI)) : cf; }
// FieldOfView (vertical, degrees) and the diagonal and longer-side ones, for a viewport W x H.
const fovs = (v, W, H) => { const t = Math.tan(v * Math.PI / 360), a = W / H, deg = x => Math.atan(x) * 360 / Math.PI; return { diagonal: deg(t * Math.hypot(1, a)), maxAxis: a >= 1 ? deg(t * a) : v }; };
const fovFrom = (key, f, W, H) => { const t = Math.tan(f * Math.PI / 360), a = W / H; return Math.atan(key === 'DiagonalFieldOfView' ? t / Math.hypot(1, a) : a >= 1 ? t / a : t) * 360 / Math.PI; };
// The camera's lens: half the view's width and height, in studs at 1 stud out (perspective) or in studs (orthographic).
// OrthographicMode picks the axis OrthographicSize spans (the diagonal: both, at the viewport's shape; MaxAxis: the
// longer, the horizontal when square) and ViewStretch stretches the other (perspective: the horizontal, FieldOfView being
// vertical). OURS: the pages don't say which way the stretch goes; ViewStretch 2 draws things twice as wide on that axis
// (it spans half the studs), and it is held to the 2:1 they give, [0.5, 2].
// aspect: the view's width over its height (a ViewportFrame's camera: the frame's; else its ViewportSize's).
export function cameraLens(cam, aspect = null) {
  const P = cam.props, a = aspect || P.ViewportSize.x / Math.max(1e-6, P.ViewportSize.y), s = Math.min(2, Math.max(0.5, +P.ViewStretch || 1));
  if (enumName(P.ProjectionType) !== 'Orthographic') { const t = Math.tan(P.FieldOfView * Math.PI / 360); return { ortho: false, x: t * a / s, y: t }; }
  const S = Math.max(1e-3, +P.OrthographicSize || 0) / 2;
  switch (enumName(P.OrthographicMode)) {
    case 'Horizontal': return { ortho: true, x: S, y: S / a / s };
    case 'Diagonal': { const y = S / Math.hypot(a, 1); return { ortho: true, x: y * a / s, y }; }
    case 'MaxAxis': return a > 1 ? { ortho: true, x: S, y: S / a / s } : { ortho: true, x: S * a / s, y: S };
    default: return { ortho: true, x: S * a / s, y: S };
  }
}
// The camera's ray through viewport pixel (x, y) (from the viewport's top left): { o, u } (u a unit vector). Perspective:
// from the camera through the pixel; orthographic: along LookVector from the pixel's point on the camera's plane.
export function cameraRay(cam, x, y) {
  const P = cam.props, m = (P.CFrame || new CF()).m, L = cameraLens(cam);
  const cx = (2 * x / P.ViewportSize.x - 1) * L.x, cy = (1 - 2 * y / P.ViewportSize.y) * L.y;
  // Camera space (looking down -Z) into the world: columns are right, up, back.
  if (L.ortho) return { o: [0, 1, 2].map(k => m[k] + m[3 + k * 3] * cx + m[4 + k * 3] * cy), u: [-m[5], -m[8], -m[11]] };
  const d = [0, 1, 2].map(k => m[3 + k * 3] * cx + m[4 + k * 3] * cy - m[5 + k * 3]), l = Math.hypot(...d);
  return { o: [m[0], m[1], m[2]], u: d.map(v => v / l) };
}
function cameraProject(cam, p, inset) {
  const P = cam.props, m = (P.CFrame || new CF()).m, W = P.ViewportSize.x, H = P.ViewportSize.y;
  const d = [p.x - m[0], p.y - m[1], p.z - m[2]];
  const col = k => [m[3 + k], m[6 + k], m[9 + k]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const x = dot(d, col(0)), y = dot(d, col(1)), depth = -dot(d, col(2));
  const L = cameraLens(cam), z = L.ortho ? 1 : depth;
  const sx = (x / (z * L.x) + 1) / 2 * W, sy = (1 - y / (z * L.y)) / 2 * H;
  const on = depth > 0 && sx >= 0 && sx <= W && sy >= 0 && sy <= H;
  return [new V3(sx, sy - inset, depth), on];
}
// A new Studio Baseplate's Lighting children (Studio 0.727's saved place).
export function baseplateLighting(dm) {
  const L = dm.service('Lighting');
  const add = (cls, name, props) => { const i = dm.create(cls); i.props.Name = name; Object.assign(i.props, props); dm.setParent(i, L); };
  add('Sky', 'Sky', {});
  add('SunRaysEffect', 'SunRays', { Intensity: 0.01, Spread: 0.1 });
  add('Atmosphere', 'Atmosphere', { Density: 0.3, Offset: 0.25, Color: new C3(199 / 255, 199 / 255, 199 / 255), Decay: new C3(106 / 255, 112 / 255, 125 / 255), Glare: 0, Haze: 0 });
  add('BloomEffect', 'Bloom', { Intensity: 1, Size: 24, Threshold: 2 });
  add('DepthOfFieldEffect', 'DepthOfField', { Enabled: false, FarIntensity: 0.1, FocusDistance: 0.05, InFocusRadius: 30, NearIntensity: 0.75 });
}
// The player's own settings, outside the game tree: UserSettings():GetService("UserGameSettings").
// SavedQualityLevel is the graphics quality the player chose (Automatic or 1..10); scripts may read
// and set it (Roblox: no security on it), the in-game menu sets it, runtime/quality.js follows it.
defineClass('UserSettings', 'GenericSettings', {
  creatable: false,
  methods: {
    GetService(self, name) {
      const have = self.children.find(c => c.ClassName === name);
      if (have) return [have];
      if (name !== 'UserGameSettings') throw new Error(`'${name}' is not a valid Service name`);
      const g = new Instance(self.dm, 'UserGameSettings'); self.dm.setParent(g, self); return [g];
    },
  },
});
defineClass('UserGameSettings', 'Instance', {
  creatable: false,
  // GamepadCameraSensitivity: times the gamepad camera's turn (runtime/controls.js; UNSURE: Roblox's default isn't given,
  // OURS 1). MouseSensitivity: kept. GetCameraYInvertValue: 1 (OURS: no inverted setting yet).
  // The player's control settings (classes/UserGameSettings.yaml; the API dump gives no defaults, they're each player's:
  // OURS, the first item, and ControlMode MouseLockSwitch so Shift-lock works). RotationType: the camera sets it to
  // CameraRelative in first person and Shift-lock, and puts back what was there after (runtime/camera.js, as Roblox's
  // CameraUtils.setRotationTypeOverride); CameraRelative turns the character with the camera (runtime/character.js).
  // ControlMode MouseLockSwitch lets Shift toggle the mouse lock (runtime/input.js). InFullScreen: the page's; InStudioMode
  // false (the play page is the game, not the editor). Onboarding: "DynamicThumbstick" only, one-way (OURS: kept for the
  // session). VignetteEnabled, VRSmoothRotationEnabled: read-only to scripts.
  props: { SavedQualityLevel: ['Enum.SavedQualitySetting', 'Automatic'], GamepadCameraSensitivity: ['number', 1], MouseSensitivity: ['number', 1],
    RotationType: ['Enum.RotationType', 'MovementRelative'], ComputerMovementMode: ['Enum.ComputerMovementMode', 'Default'], ComputerCameraMovementMode: ['Enum.ComputerCameraMovementMode', 'Default'],
    ControlMode: ['Enum.ControlMode', 'MouseLockSwitch'], TouchMovementMode: ['Enum.TouchMovementMode', 'Default'], TouchCameraMovementMode: ['Enum.TouchCameraMovementMode', 'Default'],
    VignetteEnabled: ['bool', true], VRSmoothRotationEnabled: ['bool', false], RCCProfilerRecordFrameRate: ['number', 0], RCCProfilerRecordTimeFrame: ['number', 0] },
  methods: {
    GetCameraYInvertValue() { return [1]; }, SetCameraYInvertVisible() { return []; }, SetGamepadCameraSensitivityVisible() { return []; },
    InFullScreen(self) { return [!!(self.dm.hooks.fullscreen && self.dm.hooks.fullscreen())]; },
    InStudioMode() { return [false]; },
    GetOnboardingCompleted(self, id) { if (String(id) !== 'DynamicThumbstick') throw new Error(`GetOnboardingCompleted: ${id} is not an onboarding id`); return [!!(self.onboarded && self.onboarded.has(String(id)))]; },
    SetOnboardingCompleted(self, id) { if (String(id) !== 'DynamicThumbstick') throw new Error(`SetOnboardingCompleted: ${id} is not an onboarding id`); (self.onboarded = self.onboarded || new Set()).add(String(id)); return []; },
  },
  events: ['FullscreenChanged', 'StudioModeChanged'],
});

// Players and characters. Single-player for now: one Player joins after the
// place's scripts have run (so PlayerAdded handlers see it, as in Roblox).
defineClass('Players', 'Instance', {
  creatable: false, service: true,
  props: { BanningEnabled: ['bool', true], LocalPlayer: ['Instance', null], RespawnTime: ['number', 5], CharacterAutoLoads: ['bool', true], MaxPlayers: ['number', 1], PreferredPlayers: ['number', 1], BubbleChat: ['bool', true], ClassicChat: ['bool', false], UseStrafingAnimations: ['bool', false] },
  methods: {
    // Names and ids: only the players in this game are known (OURS: there's no Roblox account service to ask), others
    // fail as an unknown user does. A thumbnail: the rbxthumb:// address Roblox documents (OURS: not drawn yet).
    GetNameFromUserIdAsync(self, id) { const p = self.children.find(c => c.ClassName === 'Player' && c.props.UserId === id); if (!p) throw new Error('Players:GetNameFromUserIdAsync() failed: Unknown user'); return [p.props.Name]; },
    GetUserIdFromNameAsync(self, name) { const p = self.children.find(c => c.ClassName === 'Player' && String(c.props.Name).toLowerCase() === String(name).toLowerCase()); if (!p) throw new Error('Players:GetUserIdFromNameAsync() failed: Unknown user'); return [p.props.UserId]; },
    // GetProfileConfigurationFromUserIdAsync(userId) (classes/Players.yaml): the profile's BackgroundAssetId and FrameAssetId
    // when it has them. OURS: users here have no profile decorations, so it's an empty dictionary; "can only be called
    // from the server" isn't enforced (one machine runs both sides).
    GetProfileConfigurationFromUserIdAsync(self, id) {
      if (typeof id !== 'number' || !Number.isFinite(id)) throw new Error('GetProfileConfigurationFromUserIdAsync: userId must be a number');
      return self.dm.defer(self, [new LuaTable([])]);
    },
    GetUserThumbnailAsync(self, id, type, size) {
      const t = enumName(type) || 'HeadShot', n = (/(\d+)x\d+/.exec(enumName(size) || '') || [0, 150])[1];
      return [`rbxthumb://type=${t === 'HeadShot' ? 'AvatarHeadShot' : t === 'AvatarBust' ? 'AvatarBust' : 'Avatar'}&id=${id}&w=${n}&h=${n}`, true];
    },
    GetPlayers(self) { return [self.children.filter(c => c.ClassName === 'Player')]; },
    GetPlayerFromCharacter(self, m) { return [self.children.find(p => p.ClassName === 'Player' && m && p.props.Character === m) || null]; },
    GetPlayerByUserId(self, id) { return [self.children.find(p => p.ClassName === 'Player' && p.props.UserId === id) || null]; },
    CreateHumanoidModelFromDescriptionAsync(self, desc, rigType) { return [modelFromDescription(self.dm, desc, rigType)]; },
    CreateHumanoidModelFromDescription(self, desc, rigType) { return [modelFromDescription(self.dm, desc, rigType)]; }, // (deprecated in Roblox for the Async one)
    // Avatars by user id (OURS: no Roblox accounts here): a player in this game is described by their character's body
    // colours and scales; anyone else by the default avatar's (BodyColors' defaults, every scale at its default). No
    // outfits exist. CreateHumanoidModelFromUserIdAsync makes that description's rig ("whether that character is
    // currently R6 or R15": the player's own rig, else R15).
    GetHumanoidDescriptionFromUserIdAsync(self, id) { return self.dm.defer(self, [avatarDescription(self.dm, id)]); },
    GetHumanoidDescriptionFromOutfitIdAsync(self, id) { throw new Error(`Players:GetHumanoidDescriptionFromOutfitIdAsync() failed: outfit ${id} not found`); },
    CreateHumanoidModelFromUserIdAsync(self, id) {
      const p = playerByUserId(self.dm, id), hum = p && p.props.Character && p.props.Character.children.find(c => c.ClassName === 'Humanoid');
      return self.dm.defer(self, [modelFromDescription(self.dm, avatarDescription(self.dm, id), hum ? enumName(hum.props.RigType) || 'R15' : 'R15')]);
    },
    GetCharacterAppearanceInfoAsync(self, id) {
      const d = avatarDescription(self.dm, id).props, bc = k => BrickColor.nearest(d[k].r, d[k].g, d[k].b).number, c3 = k => [Math.round(d[k].r * 255), Math.round(d[k].g * 255), Math.round(d[k].b * 255)];
      const parts = ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'], props = ['HeadColor', 'TorsoColor', 'LeftArmColor', 'RightArmColor', 'LeftLegColor', 'RightLegColor'];
      const p = playerByUserId(self.dm, id), hum = p && p.props.Character && p.props.Character.children.find(c => c.ClassName === 'Humanoid');
      return self.dm.defer(self, [new LuaTable([
        ['assets', []], ['emotes', []], ['defaultShirtApplied', false], ['defaultPantsApplied', false], ['playerAvatarType', hum ? enumName(hum.props.RigType) || 'R15' : 'R15'],
        ['bodyColors', new LuaTable(parts.map((n, i) => [n + 'ColorId', bc(props[i])]))],
        ['bodyColor3s', new LuaTable(parts.map((n, i) => [n + 'Color', c3(props[i]).map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()]))],
        ['scales', new LuaTable([['bodyType', d.BodyTypeScale], ['head', d.HeadScale], ['height', d.HeightScale], ['proportion', d.ProportionScale], ['depth', d.DepthScale], ['width', d.WidthScale]])],
      ])]);
    },
    // GetFriendsAsync: FriendPages of { Id, Username, DisplayName, IsOnline } (OURS: nobody has friends here).
    GetFriendsAsync(self) { const pg = standardPages(self.dm, [], 50, 'FriendPages'); return self.dm.defer(self, [pg]); },
    // Bans "will only succeed on production servers and not on client devices or in Studio" (GetBanHistoryAsync; OURS for
    // BanAsync and UnbanAsync too).
    BanAsync() { throw new Error('Players:BanAsync() only works on Roblox servers, not here'); },
    UnbanAsync() { throw new Error('Players:UnbanAsync() only works on Roblox servers, not here'); },
    GetBanHistoryAsync() { throw new Error('Players:GetBanHistoryAsync() only works on Roblox servers, not here'); },
  },
  events: ['PlayerAdded', 'PlayerRemoving', 'PlayerMembershipChanged', 'UserSubscriptionStatusChanged'],
});
defineClass('Player', 'Instance', {
  creatable: false,
  props: {
    // (User: a stub; Player.User is read in Luau, luau/lib_raycast.h)
    UserId: ['number', 1], User: ['User', null], DisplayName: ['string', ''], Character: ['Instance', null], RespawnLocation: ['Instance', null], AutoJumpEnabled: ['bool', true], Team: ['Instance', null], TeamColor: ['BrickColor', 1], Neutral: ['bool', true],
    // The camera's zoom limits and first-person lock (runtime/camera.js); from StarterPlayer on joining. Kept: the Dev* modes,
    // DevEnableMouseLock, the display distances, CanLoadCharacterAppearance, MembershipType (None), AccountAge (0).
    CameraMaxZoomDistance: ['number', 400], CameraMinZoomDistance: ['number', 0.5], CameraMode: ['Enum.CameraMode', 'Classic'], DevEnableMouseLock: ['bool', true],
    DevCameraOcclusionMode: ['Enum.DevCameraOcclusionMode', 'Zoom'], DevComputerCameraMode: ['Enum.DevComputerCameraMovementMode', 'UserChoice'], DevComputerMovementMode: ['Enum.DevComputerMovementMode', 'UserChoice'],
    DevTouchCameraMode: ['Enum.DevTouchCameraMovementMode', 'UserChoice'], DevTouchMovementMode: ['Enum.DevTouchMovementMode', 'UserChoice'],
    HealthDisplayDistance: ['number', 100], NameDisplayDistance: ['number', 100], CanLoadCharacterAppearance: ['bool', true], MembershipType: ['Enum.MembershipType', 'None'], AccountAge: ['number', 0],
    // LocaleId: the browser's (LocalizationService); FollowUserId "0 if the player did not follow anyone in".
    LocaleId: ['string', 'en-us'], FollowUserId: ['number', 0],
    // CharacterAppearanceId: the UserId by default (runtime/players.js); ReplicationFocus: kept (one machine).
    CharacterAppearanceId: ['number', 0], ReplicationFocus: ['Instance', null], HasVerifiedBadge: ['bool', false],
    HasRobloxSubscription: ['bool', false], // (no account here)
  },
  aliases: { userId: 'UserId' }, // (deprecated)
  methods: {
    LoadCharacter(self) { self.dm.hooks.loadCharacter && self.dm.hooks.loadCharacter(self); return []; },
    GetMouse(self) { return [self.dm.mouseOf(self)]; },
    // No groups or friends here (OURS: no account; mashup-research/ROBLOX_PLATFORM_SERVICES_2026-12-01.md): rank "0 is a
    // non-member"; the role is "Guest if the player isn't part of the group". GetFriendsOnline "can only be called on the
    // LocalPlayer". GetJoinData: none of its fields apply (no teleport, no invite). One machine: no ping.
    IsInGroup(self) { return self.dm.defer(self, [false]); }, IsInGroupAsync(self) { return self.dm.defer(self, [false]); },
    GetRankInGroup(self) { return self.dm.defer(self, [0]); }, GetRankInGroupAsync(self) { return self.dm.defer(self, [0]); },
    GetRoleInGroup(self) { return self.dm.defer(self, ['Guest']); }, GetRoleInGroupAsync(self) { return self.dm.defer(self, ['Guest']); },
    IsFriendsWith(self) { return self.dm.defer(self, [false]); }, IsFriendsWithAsync(self) { return self.dm.defer(self, [false]); },
    GetFriendsOnline(self) { return friendsOnline(self, 'GetFriendsOnline'); }, GetFriendsOnlineAsync(self) { return friendsOnline(self, 'GetFriendsOnlineAsync'); },
    GetJoinData() { return [new LuaTable([])]; },
    GetNetworkPing() { return [0]; },
    // Kick(message?): the local player's session ends behind a notice (dm.hooks.kick, runtime/disconnect.js: OURS look);
    // another player leaves the game. "the custom message can be at most 500 bytes long. If the message is longer, it's
    // discarded and the user sees the default notice message instead" (OURS: the default's wording).
    Kick(self, message) {
      const dm = self.dm, msg = typeof message === 'string' && new TextEncoder().encode(message).length <= 500 && message !== '' ? message : 'You were removed from this game.';
      if (self.kicked) return [];
      self.kicked = true;
      if (self === localPlayer(dm)) { if (dm.hooks.kick) dm.hooks.kick(msg); }
      else { dm.fire(dm.service('Players'), 'PlayerRemoving', [self]); if (self.props.Character && !self.props.Character.destroyed) dm.destroy(self.props.Character); dm.setParent(self, null); }
      return [];
    },
    // DistanceFromCharacter(point): "the distance between the character's head and the given Vector3 point, or 0 if the
    // player has no Character" (OURS: 0 too without a Head).
    DistanceFromCharacter(self, p) {
      const ch = self.props.Character, head = ch && !ch.destroyed && ch.children.find(c => c.props.Name === 'Head' && c.props.CFrame);
      if (!head || !(p instanceof V3)) return [0];
      const c = head.props.CFrame; return [Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z)];
    },
    // HasAppearanceLoaded: whether the character's appearance has loaded (OURS: it loads with the character, so once
    // there's one); CharacterAppearanceLoaded fires right after CharacterAdded (runtime/players.js).
    HasAppearanceLoaded(self) { return [!!self.appearanceLoaded]; },
    // ClearCharacterAppearance: "removes all Accessory, Shirt, Pants, CharacterMesh, and BodyColors" (and the T-shirt):
    // here the accessories and BodyColors (OURS: no clothing classes yet; "The character's body part colors and face will
    // remain unchanged").
    ClearCharacterAppearance(self) {
      const ch = self.props.Character;
      if (ch && !ch.destroyed) for (const c of ch.children.slice()) if (isA(c.ClassName, 'Accoutrement') || c.ClassName === 'BodyColors') self.dm.destroy(c);
      return [];
    },
    // Move(direction, relativeToCamera): the character's Humanoid:Move.
    Move(self, dir, rel) { const ch = self.props.Character, hum = ch && ch.children.find(c => c.ClassName === 'Humanoid'); if (hum) methodOf('Humanoid', 'Move')(hum, dir, rel); return []; },
    IsVerified() { return [false]; }, // ("will always return false in Studio")
    RequestStreamAroundAsync(self) { return self.dm.defer(self, []); }, // (no streaming: everything is here)
    LoadCharacterAsync(self) { self.dm.hooks.loadCharacter && self.dm.hooks.loadCharacter(self); return self.dm.defer(self, []); },
    // LoadCharacterWithHumanoidDescriptionAsync(description): "spawns a player character with everything equipped in the
    // passed in HumanoidDescription": a new character, then the description applied to its Humanoid (as
    // ApplyDescriptionAsync; it yields until that's done).
    LoadCharacterWithHumanoidDescriptionAsync(self, desc) { return loadWithDescription(self, desc); },
    // LoadCharacterWithAvatarRulesAsync(rules): spawns the character, then applies the rules to it (this spawn only); not
    // when LoadCharacterAppearance or CanLoadCharacterAppearance is off (classes/Player.yaml).
    LoadCharacterWithAvatarRulesAsync(self, rules) {
      if (rules == null) throw new Error('LoadCharacterWithAvatarRulesAsync: avatar rules are required');
      const R = avatarRulesOf(self.dm, rules, 'LoadCharacterWithAvatarRulesAsync'), dm = self.dm;
      if (dm.hooks.loadCharacter) dm.hooks.loadCharacter(self);
      const ch = self.props.Character, hum = ch && !ch.destroyed && ch.children.find(c => c.ClassName === 'Humanoid'), sp = dm.services.StarterPlayer;
      if (!hum || (sp && sp.props.LoadCharacterAppearance === false) || self.props.CanLoadCharacterAppearance === false) return dm.defer(self, []);
      return dm.async(self, applyAvatarRules(hum, R).then(() => []));
    },
    LoadCharacterWithHumanoidDescription(self, desc) { return loadWithDescription(self, desc); }, // (deprecated for the Async one)
    // ClearCachedAvatarAppearance: nothing is cached from a backend here (the avatar is this machine's own).
    ClearCachedAvatarAppearance() { return []; },
    // GetFriendsInServerAsync / GetFriendsWhoPlayedAsync: no friends here (above), so none in the server or who played.
    GetFriendsInServerAsync(self) { return self.dm.defer(self, [[]]); },
    GetFriendsWhoPlayedAsync(self) { return self.dm.defer(self, [[]]); },
  },
  // Chatted: when a chat bar sends a message (not yet: no chat). Idled(time): "approximately two minutes after the engine
  // classifies the player as idle ... continues to fire every 30 seconds" (runtime/players.js; time: seconds since the
  // last input, UNSURE). OnTeleport: no teleports here.
  events: ['CharacterAdded', 'CharacterRemoving', 'CharacterAppearanceLoaded', 'Chatted', 'Idled', 'OnTeleport'],
});
// The player's Mouse (runtime/mouse.js moves it and fires its events): X, Y in pixels under the top bar; Hit, Target,
// TargetSurface and Origin worked out when read (DataModel.readout): the ray through X, Y from the camera, 1000 studs,
// TargetFilter and its descendants skipped; nothing hit, Hit is 1000 studs out, Target nil, TargetSurface Right.
defineClass('Mouse', 'Instance', {
  creatable: false,
  props: { Hit: ['CFrame'], Icon: ['string', ''], Origin: ['CFrame'], Target: ['Instance', null], TargetFilter: ['Instance', null], TargetSurface: ['Enum.NormalId', 'Right'], ViewSizeX: ['number', 0], ViewSizeY: ['number', 0], X: ['number', 0], Y: ['number', 0] },
  events: ['Button1Down', 'Button1Up', 'Button2Down', 'Button2Up', 'Idle', 'Move', 'WheelBackward', 'WheelForward'],
});
defineClass('PlayerMouse', 'Mouse', { creatable: false });
function friendsOnline(self, method) { if (self !== localPlayer(self.dm)) throw new Error(`${method} can only be called on the LocalPlayer`); return self.dm.defer(self, [[]]); }
// ClickDetector: clicks and hovers on its parent part, Model or Folder (runtime/mouse.js).
defineClass('ClickDetector', 'Instance', { props: { CursorIcon: ['string', ''], MaxActivationDistance: ['number', 32] }, events: ['MouseClick', 'MouseHoverEnter', 'MouseHoverLeave', 'RightMouseClick'] });
// DragDetector (classes/DragDetector.yaml, ui/3D-drag-detectors.md; a ClickDetector): under a BasePart or Model, a press on
// it drags it (runtime/dragdetectors.js). Axis is the motion's primary axis and SecondaryAxis its second, as an
// Attachment's (Orientation the rotation they make; setting one sets the others); in the reference frame
// (ReferenceInstance's pivot or world CFrame; without one, the dragged pivot's position at the drag's start, world
// axes). DragFrame: the pivot in that frame. WorldAxis / WorldSecondaryAxis: read out in the world. The functions
// (SetDragStyleFunction, AddConstraintFunction, SetPermissionPolicyFunction) are written in Luau (luau/lib_callbacks.h)
// and run on the engine's __DragPropose / __DragPermit; their answers come back through __studioDragAnswer / Permit.
defineClass('DragDetector', 'ClickDetector', {
  props: {
    ActivatedCursorIcon: ['string', ''], ApplyAtCenterOfMass: ['bool', false], Axis: ['Vector3', [0, 1, 0]], DragFrame: ['CFrame'],
    DragStyle: ['Enum.DragDetectorDragStyle', 'TranslatePlane'], Enabled: ['bool', true], GamepadModeSwitchKeyCode: ['Enum.KeyCode', 'ButtonR1'],
    KeyboardModeSwitchKeyCode: ['Enum.KeyCode', 'LeftControl'], MaxDragAngle: ['number', 0], MaxDragTranslation: ['Vector3', [0, 0, 0]], MaxForce: ['number', 10000000],
    MaxTorque: ['number', 10000], MinDragAngle: ['number', 0], MinDragTranslation: ['Vector3', [0, 0, 0]], Orientation: ['Vector3', [0, 180, 90]],
    PermissionPolicy: ['Enum.DragDetectorPermissionPolicy', 'Everybody'], ReferenceInstance: ['Instance', null], ResponseStyle: ['Enum.DragDetectorResponseStyle', 'Physical'],
    Responsiveness: ['number', 10], RunLocally: ['bool', false], SecondaryAxis: ['Vector3', [1, 0, 0]], TrackballRadialPullFactor: ['number', 1], TrackballRollFactor: ['number', 1],
    VRSwitchKeyCode: ['Enum.KeyCode', 'ButtonL2'], WorldAxis: ['Vector3', [0, 1, 0]], WorldSecondaryAxis: ['Vector3', [1, 0, 0]],
  },
  methods: {
    GetReferenceFrame(self) { return [self.dm.hooks.dragReference ? self.dm.hooks.dragReference(self) : dragReference(self)]; },
    RestartDrag(self) { self.restart = true; return []; },
    // (Written in Luau, luau/lib_callbacks.h; these stubs are what the VM replaces.)
    AddConstraintFunction() { return [null]; }, SetDragStyleFunction() { return []; }, SetPermissionPolicyFunction() { return []; },
    // The Luau half: which functions it holds (so the engine asks it), and its answers.
    __studioDragFunctions(self, style, constraints, permit) { self.dragFns = { style: !!style, constraints: !!constraints, permit: !!permit }; return []; },
    __studioDragAnswer(self, cf) { if (self.dm.hooks.dragAnswer) self.dm.hooks.dragAnswer(self, cf instanceof CF ? cf : null); return []; },
    __studioDragPermit(self, ok) { if (self.dm.hooks.dragPermit) self.dm.hooks.dragPermit(self, !!ok); return []; },
  },
  events: ['DragStart', 'DragContinue', 'DragEnd', '__DragPropose', '__DragPermit'],
});
// A DragDetector's reference frame when not dragging: ReferenceInstance's pivot (a PVInstance) or world CFrame (an
// Attachment); else the parent's pivot's position, world axes (OURS: the docs say only "based on the pivot").
export function dragReference(d) {
  const R = d.props.ReferenceInstance, dm = d.dm;
  if (R && !R.destroyed) {
    if (isA(R.ClassName, 'Attachment')) return dm.attachmentWorld(R).WorldCFrame;
    if (isA(R.ClassName, 'PVInstance')) { const g = lookup(R.ClassName, 'methods', 'GetPivot'); if (g) return g(R)[0]; }
  }
  const P = d.parent, g = P && lookup(P.ClassName, 'methods', 'GetPivot'), pv = g ? g(P)[0] : null;
  return pv ? new CF([pv.x, pv.y, pv.z, 1, 0, 0, 0, 1, 0, 0, 0, 1]) : new CF();
}
// A DragDetector's Axis, SecondaryAxis and Orientation, one from another (an Attachment's convention: Axis the X column,
// SecondaryAxis the Y column of Orientation's rotation).
function dragAxes(P, key, value) {
  if (key === 'Orientation') { const R = CF.fromOrientation(0, 0, 0, value.x, value.y, value.z).m; return { Axis: new V3(R[3], R[6], R[9]), SecondaryAxis: new V3(R[4], R[7], R[10]) }; }
  const a = key === 'Axis' ? value : P.Axis, b = key === 'SecondaryAxis' ? value : P.SecondaryAxis;
  const n = v => { const l = Math.hypot(...v); return l > 1e-9 ? v.map(c => c / l) : null; };
  const x = n([a.x, a.y, a.z]) || [1, 0, 0];
  let y = [b.x, b.y, b.z], d = x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  y = n(y.map((c, i) => c - x[i] * d));
  if (!y) { const e = Math.abs(x[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], k = x[0] * e[0] + x[1] * e[1] + x[2] * e[2]; y = n(e.map((c, i) => c - x[i] * k)); } // (along the Axis: any square to it)
  const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  const cf = new CF([0, 0, 0, x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]), o = cf.toOrientation();
  return { Axis: new V3(...x), SecondaryAxis: new V3(...y), Orientation: new V3(o[0], o[1], o[2]) };
}
// An AlignOrientation's views of its CFrame: PrimaryAxis its X column and SecondaryAxis its Y (an Attachment's convention;
// one set keeps PrimaryAxis and squares SecondaryAxis to it, as dragAxes does); LookAtPosition, UNSURE, its position (the
// docs ignore CFrame's translation otherwise, and only CFrame is saved).
const ALIGN_VIEWS = new Set(['PrimaryAxis', 'SecondaryAxis', 'LookAtPosition']);
function alignViews(cf) { const m = cf.m; return { PrimaryAxis: new V3(m[3], m[6], m[9]), SecondaryAxis: new V3(m[4], m[7], m[10]), LookAtPosition: new V3(cf.x, cf.y, cf.z) }; }
function alignCFrame(cf, key, v) {
  if (key === 'LookAtPosition') return cf.withPosition(v.x, v.y, v.z);
  const cur = alignViews(cf), a = dragAxes({ Axis: cur.PrimaryAxis, SecondaryAxis: cur.SecondaryAxis }, key === 'PrimaryAxis' ? 'Axis' : 'SecondaryAxis', v);
  const x = [a.Axis.x, a.Axis.y, a.Axis.z], y = [a.SecondaryAxis.x, a.SecondaryAxis.y, a.SecondaryAxis.z], z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return new CF([cf.x, cf.y, cf.z, x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]);
}
// Input (classes/UserInputService.yaml, InputObject.yaml; runtime/input.js makes the InputObjects and fires the events;
// mashup-research/ROBLOX_INPUT_2026-11-28.md). An InputObject lives from its input's start to its end, the same object
// updated (Changed fires); the service's methods ask the runtime (dm.hooks.input), or answer as a page with no input
// would (the editor, node tests).
defineClass('InputObject', 'Instance', {
  creatable: false,
  props: { Delta: ['Vector3', [0, 0, 0]], KeyCode: ['Enum.KeyCode', 'None'], Position: ['Vector3', [0, 0, 0]], UserInputState: ['Enum.UserInputState', 'None'], UserInputType: ['Enum.UserInputType', 'None'] },
  methods: { IsModifierKeyDown(self, key) { const h = self.dm.hooks.input; return [!!(h && h.modifierDown(enumName(key)))]; } },
});
const uis = (self, name, ...a) => { const h = self.dm.hooks.input; return h && h[name] ? h[name](...a) : undefined; };
// The Input Action System's classes (classes/InputContext.yaml, InputAction.yaml, InputBinding.yaml); web/inputactions.js
// works out the actions' states from the devices (dm.hooks.inputActions; without a page, GetState is the type's zero).
// PreferredBinding: the first binding for UserInputService.PreferredInput's device (a gamepad's KeyCodes for Gamepad, a
// UIButton for Touch, the others for KeyboardAndMouse; OURS: nil when none matches).
const KEYNONE = ['Enum.KeyCode', 'None'];
const ZERO_STATE = { Bool: false, Direction1D: 0, Direction2D: () => new V2(0, 0), Direction3D: () => new V3(0, 0, 0), ViewportPosition: () => new V2(0, 0) };
function zeroState(type) { const z = ZERO_STATE[type]; return typeof z === 'function' ? z() : z ?? false; }
function checkState(type, v, what) {
  const ok = type === 'Bool' ? typeof v === 'boolean' : type === 'Direction1D' ? typeof v === 'number' : type === 'Direction3D' ? v instanceof V3 : v instanceof V2;
  if (!ok) throw new Error(`${what}: a ${type} action takes ${{ Bool: 'a boolean', Direction1D: 'a number', Direction2D: 'a Vector2', Direction3D: 'a Vector3', ViewportPosition: 'a Vector2' }[type] || 'no state'}`);
  return type === 'Bool' || type === 'Direction1D' ? v : type === 'Direction3D' ? [v.x, v.y, v.z] : [v.x, v.y];
}
defineClass('InputContext', 'Instance', { props: { Enabled: ['bool', true], Priority: ['number', 1000], Sink: ['bool', false] } });
defineClass('InputAction', 'Instance', {
  props: { DisplayName: ['string', ''], Enabled: ['bool', true], PreferredBinding: ['Instance', null], Type: ['Enum.InputActionType', 'Bool'] },
  methods: {
    GetState(self) { const ia = self.dm.hooks.inputActions; return [ia ? ia.stateOf(self) : zeroState(enumName(self.props.Type))]; },
    // Fire(state) (deprecated: "Use InputBinding:Fire() with a Scriptable binding instead"): sets the state as a binding would.
    Fire(self, v) { const t = enumName(self.props.Type), st = checkState(t, v, 'InputAction:Fire'), ia = self.dm.hooks.inputActions; if (ia) ia.fireAction(self, st); return []; },
  },
  events: ['Pressed', 'Released', 'StateChanged'],
});
defineClass('InputBinding', 'Instance', {
  props: {
    KeyCode: KEYNONE, Up: KEYNONE, Down: KEYNONE, Left: KEYNONE, Right: KEYNONE, Forward: KEYNONE, Backward: KEYNONE, PrimaryModifier: KEYNONE, SecondaryModifier: KEYNONE,
    ClampMagnitudeToOne: ['bool', true], Deadzone: ['NumberRange', '0.1 1 '], DisplayImage: ['Content', null], DisplayName: ['string', ''], PointerIndex: ['number', 0],
    PressedThreshold: ['number', 0.5], ReleasedThreshold: ['number', 0.2], ResponseCurve: ['number', 1], Scale: ['number', 1], Type: ['Enum.InputBindingType', 'Automatic'],
    UIButton: ['Instance', null], UIModifier: ['Instance', null], Vector2Scale: ['Vector2', [1, 1]], Vector3Scale: ['Vector3', [1, 1, 1]],
  },
  methods: {
    // Fire(state): only a Scriptable binding ("Calling it on an Automatic binding will throw an error"); "silently
    // ignored" when its action or context isn't Enabled (web/inputactions.js leaves such actions out).
    Fire(self, v) {
      if (enumName(self.props.Type) !== 'Scriptable') throw new Error('InputBinding:Fire: only a Scriptable binding can be fired');
      const a = self.parent;
      if (!(a instanceof Instance) || a.ClassName !== 'InputAction') return [];
      const st = checkState(enumName(a.props.Type), v, 'InputBinding:Fire'), ia = self.dm.hooks.inputActions;
      if (ia) ia.fireBinding(self, st);
      return [];
    },
  },
});
// VirtualInput (classes/VirtualInput.yaml): simulated mouse, keyboard, touch and pointer input, sent by the page as its
// own events (runtime/virtualinput.js says how, and what's refused). Positions are measured from the target
// LayerCollector's top-left corner; with no target, from the corner of the area ScreenInsets names (in the API dump, not
// described; UNSURE: read as ScreenGui.ScreenInsets is): CoreUISafeInsets (the default here, as ScreenGui's) below the
// top bar, as InputObject.Position and AbsolutePosition are; None and DeviceSafeInsets the window's corner;
// TopbarSafeInsets GuiService.TopbarInset's.
function virtualSend(self, method, args) {
  const t = self.target, dm = self.dm;
  if (!dm.hooks.virtualInput) throw new Error(`VirtualInput:${method}: no page to send input to`);
  let off = [0, 0];
  if (t) { const a = t.props.AbsolutePosition; off = [a ? a.x : 0, (a ? a.y : 0) + 58]; } // (AbsolutePosition: from below the top bar)
  else {
    const k = self.props.ScreenInsets;
    if (k === 'CoreUISafeInsets') off = [0, 58];
    else if (k === 'TopbarSafeInsets') { const r = dm.service('GuiService').props.TopbarInset; off = [r ? r.x0 : 0, r ? r.y0 : 0]; }
  }
  dm.hooks.virtualInput(method, args, off);
  return [];
}
const vec2Arg = (v, method, what) => { if (!(v instanceof V2)) throw new Error(`VirtualInput:${method}: ${what} must be a Vector2`); return v; };
defineClass('VirtualInput', 'Instance', {
  creatable: false,
  props: { ScreenInsets: ['Enum.ScreenInsets', 'CoreUISafeInsets'] },
  methods: {
    SendKey(self, down, keyCode, repeat) { if (!(enumName(keyCode) in ENUMS.KeyCode)) throw new Error('VirtualInput:SendKey: keyCode must be an Enum.KeyCode'); return virtualSend(self, 'SendKey', [!!down, enumName(keyCode), !!repeat]); },
    SendMouseButton(self, pos, button, down, count) { return virtualSend(self, 'SendMouseButton', [vec2Arg(pos, 'SendMouseButton', 'position'), enumName(button), !!down, +count || 0]); },
    SendMouseDelta(self, d) { return virtualSend(self, 'SendMouseDelta', [vec2Arg(d, 'SendMouseDelta', 'positionDelta')]); },
    SendMousePosition(self, pos) { return virtualSend(self, 'SendMousePosition', [vec2Arg(pos, 'SendMousePosition', 'position')]); },
    SendPointerAction(self, pos, action) {
      const m = action instanceof LuaTable ? new Map(action.entries) : new Map(), pan = m.get('Pan');
      return virtualSend(self, 'SendPointerAction', [vec2Arg(pos, 'SendPointerAction', 'position'), { Wheel: +m.get('Wheel') || 0, Pan: pan instanceof V2 ? pan : null, Pinch: +m.get('Pinch') || 0 }]);
    },
    SendTextInput(self, text) { return virtualSend(self, 'SendTextInput', [String(text ?? '')]); },
    SendTouch(self, id, state, pos) { return virtualSend(self, 'SendTouch', [Math.trunc(+id || 0), enumName(state), vec2Arg(pos, 'SendTouch', 'position')]); },
  },
});
defineClass('UserInputService', 'Instance', {
  creatable: false, service: true,
  props: {
    AccelerometerEnabled: ['bool', false], GamepadEnabled: ['bool', false], GyroscopeEnabled: ['bool', false], KeyboardEnabled: ['bool', true],
    MouseBehavior: ['Enum.MouseBehavior', 'Default'], MouseDeltaSensitivity: ['number', 1], MouseEnabled: ['bool', true], MouseIcon: ['string', ''],
    MouseIconEnabled: ['bool', true], OnScreenKeyboardPosition: ['Vector2', [0, 0]], OnScreenKeyboardSize: ['Vector2', [0, 0]], OnScreenKeyboardVisible: ['bool', false],
    PreferredInput: ['Enum.PreferredInput', 'KeyboardAndMouse'], TouchEnabled: ['bool', false], VREnabled: ['bool', false],
  },
  methods: {
    IsKeyDown(self, kc) { return [!!uis(self, 'isKeyDown', enumName(kc))]; },
    GetKeysPressed(self) { return [uis(self, 'keysPressed') || []]; },
    IsMouseButtonPressed(self, t) { return [!!uis(self, 'isButtonDown', enumName(t))]; },
    GetMouseButtonsPressed(self) { return [uis(self, 'buttonsPressed') || []]; },
    GetMouseLocation(self) { return [uis(self, 'mouseLocation') || new V2(0, 0)]; },
    // CreateVirtualInput(target): a VirtualInput (below), or nil "if the feature is not available" (no page here).
    // target: nil (the main view) or a LayerCollector, whose top-left corner positions are then measured from.
    CreateVirtualInput(self, target) {
      if (target != null && !(target instanceof Instance && isA(target.ClassName, 'LayerCollector'))) throw new Error('CreateVirtualInput: target must be a LayerCollector or nil');
      if (!self.dm.hooks.virtualInput) return [null];
      const v = new Instance(self.dm, 'VirtualInput'); v.target = target || null;
      return [v];
    },
    // Device motion (GetDeviceGravity, GetDeviceAcceleration, GetDeviceRotation): tracked only with a gyroscope or an
    // accelerometer, which aren't read here (GyroscopeEnabled and AccelerometerEnabled are false): still InputObjects.
    GetDeviceGravity(self) { const o = new Instance(self.dm, 'InputObject'); Object.assign(o.props, { UserInputType: 'Gyro', UserInputState: 'Change' }); return [o]; },
    GetDeviceAcceleration(self) { const o = new Instance(self.dm, 'InputObject'); Object.assign(o.props, { UserInputType: 'Accelerometer', UserInputState: 'Change' }); return [o]; },
    GetDeviceRotation(self) { const o = new Instance(self.dm, 'InputObject'); Object.assign(o.props, { UserInputType: 'Gyro', UserInputState: 'Change' }); return [o, new CF()]; },
    GetMouseDelta(self) { return [uis(self, 'mouseDelta') || new V2(0, 0)]; },
    GetLastInputType(self) { return [enumItem('UserInputType', uis(self, 'lastInputType') || 'None')]; },
    GetFocusedTextBox(self) { return [self.dm.focusedTextBox || null]; },
    GetStringForKeyCode(self, kc, format) { return [keyString(enumName(kc), enumName(format) === 'Abbreviated')]; },
    GetImageForKeyCode() { return ['']; }, // (Roblox: an image for gamepad buttons; OURS: none)
    // Gamepads (runtime/gamepad.js, input.js): the connected pads (Gamepad1..8 in order), a pad's InputObjects (each
    // button and stick as last seen), its buttons held, the KeyCodes a standard pad has (its 16 buttons and two sticks);
    // navigation pads: every connected one unless SetNavigationGamepad(pad, false) (OURS: GuiObject navigation isn't
    // driven by them yet).
    GetConnectedGamepads(self) { return [(uis(self, 'connectedPads') || []).map(t => enumItem('UserInputType', t))]; },
    GetGamepadConnected(self, t) { return [(uis(self, 'connectedPads') || []).includes(enumName(t))]; },
    GetGamepadState(self, t) { return [uis(self, 'padState', enumName(t)) || []]; },
    IsGamepadButtonDown(self, t, kc) { return [!!uis(self, 'padDown', enumName(t), enumName(kc))]; },
    GetSupportedGamepadKeyCodes(self, t) { return [(uis(self, 'padKeyCodes', enumName(t)) || []).map(k => enumItem('KeyCode', k))]; },
    GamepadSupports(self, t, kc) { return [(uis(self, 'padKeyCodes', enumName(t)) || []).includes(enumName(kc))]; },
    GetNavigationGamepads(self) { return [(uis(self, 'navigationPads') || []).map(t => enumItem('UserInputType', t))]; },
    IsNavigationGamepad(self, t) { return [(uis(self, 'navigationPads') || []).includes(enumName(t))]; },
    SetNavigationGamepad(self, t, on) { uis(self, 'setNavigationPad', enumName(t), on !== false); return []; },
    RecenterUserHeadCFrame() { return []; },
    // ContextActionService's (luau/lib_callbacks.h): an input it was handed, after its actions; sunk, a key it took.
    __FireInput(self, ev, io, processed, sunk) {
      if (io instanceof Instance && self.dm.hooks.input && /^(Keyboard|Gamepad)/.test(enumName(io.props.UserInputType))) self.dm.hooks.input.casSink(enumName(io.props.KeyCode), ev, !!sunk);
      self.dm.fire(self, ev, [io, !!processed]); return [];
    },
  },
  events: ['InputBegan', 'InputChanged', 'InputEnded', 'JumpRequest', 'LastInputTypeChanged', 'PointerAction', 'TextBoxFocused', 'TextBoxFocusReleased',
    'TouchStarted', 'TouchMoved', 'TouchEnded', 'TouchTap', 'TouchTapInWorld', 'TouchLongPress', 'TouchPan', 'TouchPinch', 'TouchRotate', 'TouchSwipe', 'TouchDrag',
    'WindowFocused', 'WindowFocusReleased', 'GamepadConnected', 'GamepadDisconnected', 'DeviceAccelerationChanged', 'DeviceGravityChanged', 'DeviceRotationChanged'],
});
// ContextActionService (classes/ContextActionService.yaml): its methods are written in Luau (luau/lib_callbacks.h), as an
// action's function can't cross to the engine; these stubs only make them members. The engine keeps which inputs some
// action is bound to (__SetBound: "K:<KeyCode>" or "T:<UserInputType>"), and runtime/input.js hands those to the Luau
// side through __Input. __CancelObject: the InputObject a Cancel comes with (KeyCode Unknown, UserInputType None).
// LocalToolEquipped / LocalToolUnequipped: a Tool entering or leaving the local player's Character (setParent).
const casStub = () => [];
defineClass('ContextActionService', 'Instance', {
  creatable: false, service: true,
  methods: {
    BindAction: casStub, BindActionAtPriority: casStub, BindActionToInputTypes: casStub, UnbindAction: casStub, UnbindAllActions: casStub,
    GetBoundActionInfo: casStub, GetAllBoundActionInfo: casStub, GetButton: casStub, SetTitle: casStub, SetImage: casStub, SetPosition: casStub,
    SetDescription: casStub, BindActivate: casStub, UnbindActivate: casStub, GetCurrentLocalToolIcon: casStub,
    __SetBound(self, list) { self.bound = new Set((list instanceof LuaTable ? list.list() : Array.isArray(list) ? list : []).filter(k => typeof k === 'string')); return []; },
    __CancelObject(self) { const o = new Instance(self.dm, 'InputObject'); Object.assign(o.props, { UserInputType: 'None', KeyCode: 'Unknown', UserInputState: 'Cancel' }); return [o]; },
  },
  events: ['LocalToolEquipped', 'LocalToolUnequipped', '__Input'],
});
// UserInputService:GetStringForKeyCode on a US QWERTY layout (OURS: the browser's layout isn't read): a key that types a
// character gives the character its key types unshifted (Q "Q", Equals "=", At "2", the docs' examples), Space " ";
// others their KeyCode's name, or with Abbreviated a short one where Roblox names one ("LCtrl", "Bksp", "Esc"; the rest OURS).
const SHIFTED = { QuotedDouble: "'", Hash: '3', Dollar: '4', Percent: '5', Ampersand: '7', LeftParenthesis: '9', RightParenthesis: '0', Asterisk: '8', Plus: '=', Colon: ';', LessThan: ',', GreaterThan: '.', Question: '/', At: '2', Caret: '6', Underscore: '-', LeftCurly: '[', Pipe: '\\', RightCurly: ']', Tilde: '`' };
const ABBREV = { LeftControl: 'LCtrl', RightControl: 'RCtrl', Backspace: 'Bksp', Escape: 'Esc', LeftShift: 'LShift', RightShift: 'RShift', LeftAlt: 'LAlt', RightAlt: 'RAlt', Return: 'Enter', PageUp: 'PgUp', PageDown: 'PgDn', Insert: 'Ins', Delete: 'Del', CapsLock: 'Caps' };
function keyString(name, abbreviated) {
  const v = ENUMS.KeyCode[name];
  if (v === undefined) return '';
  if (SHIFTED[name]) return SHIFTED[name];
  if ((v >= 32 && v <= 64) || (v >= 91 && v <= 96)) return String.fromCharCode(v);
  if (v >= 97 && v <= 122) return String.fromCharCode(v - 32);
  return abbreviated && ABBREV[name] || name;
}
defineClass('Humanoid', 'Instance', {
  props: {
    RigType: ['Enum.HumanoidRigType', 'R6'], // the character's rig (runtime/charbody.js): R6 or R15
    Health: ['number', 100], MaxHealth: ['number', 100], WalkSpeed: ['number', 16], JumpPower: ['number', 50],
    JumpHeight: ['number', 7.2], UseJumpPower: ['bool', true], AutoJumpEnabled: ['bool', true], MaxSlopeAngle: ['number', 89],
    HipHeight: ['number', 2], Jump: ['bool', false], MoveDirection: ['Vector3', [0, 0, 0]], FloorMaterial: ['Enum.Material', 'Air'],
    WalkToPoint: ['Vector3', [0, 0, 0]], WalkToPart: ['Instance', null],
    PlatformStand: ['bool', false], Sit: ['bool', false], SeatPart: ['Instance', null], EvaluateStateMachine: ['bool', true], BreakJointsOnDeath: ['bool', true], RequiresNeck: ['bool', true],
    // RootPart (read-only): its character's HumanoidRootPart. DisplayName and the name and health display settings:
    // the name and bar over its Head (runtime/overhead.js). Kept (OURS: not acted on yet): AutoRotate, CameraOffset,
    // TargetPoint, AutomaticScalingEnabled.
    RootPart: ['Instance', null], AutoRotate: ['bool', true], CameraOffset: ['Vector3', [0, 0, 0]], DisplayName: ['string', ''], TargetPoint: ['Vector3', [0, 0, 0]], AutomaticScalingEnabled: ['bool', true],
    DisplayDistanceType: ['Enum.HumanoidDisplayDistanceType', 'Viewer'], NameDisplayDistance: ['number', 100], HealthDisplayDistance: ['number', 100], HealthDisplayType: ['Enum.HumanoidHealthDisplayType', 'DisplayWhenDamaged'], NameOcclusion: ['Enum.NameOcclusion', 'OccludeAll'],
  },
  methods: {
    // States (classes/Humanoid.yaml, Enum.HumanoidStateType; runtime/humevents.js works out each step's): GetState the
    // current one ('None' before its first step); ChangeState(Jumping) jumps, ChangeState(Dead) kills (OURS: other states
    // are recorded and fire StateChanged, but this engine's controller doesn't model them, so the next step's state
    // follows the body again); SetStateEnabled(state, false) keeps it out: Jumping, Climbing and Swimming disabled stop
    // the controller doing them, Dead disabled keeps a Humanoid at Health 0 alive (StateEnabledChanged fires).
    GetState(self) { return [enumItem('HumanoidStateType', self.humState || 'None')]; },
    // GetLimb / GetBodyPartR15: which limb or R15 body part a part of its character is, by name (Unknown otherwise).
    GetLimb(self, part) {
      if (!(part instanceof Instance)) throw new Error('Unable to cast value to Object');
      const n = { Head: 'Head', Torso: 'Torso', 'Left Arm': 'LeftArm', 'Right Arm': 'RightArm', 'Left Leg': 'LeftLeg', 'Right Leg': 'RightLeg' }[part.props.Name];
      return [enumItem('Limb', part.parent === self.parent && n ? n : 'Unknown')];
    },
    GetBodyPartR15(self, part) {
      if (!(part instanceof Instance)) throw new Error('Unable to cast value to Object');
      const n = part.props.Name === 'HumanoidRootPart' ? 'RootPart' : part.props.Name;
      return [enumItem('BodyPartR15', part.parent === self.parent && n in ENUMS.BodyPartR15 && n !== 'Unknown' ? n : 'Unknown')];
    },
    // GetMoveVelocity: the velocity it's walking at, MoveDirection x WalkSpeed (OURS: Roblox's page doesn't say more).
    GetMoveVelocity(self) { const d = self.props.MoveDirection, w = self.props.WalkSpeed; return [new V3(d.x * w, d.y * w, d.z * w)]; },
    // GetRelativeVelocityAtFloor: its root's velocity less the floor's under it (the runtime's, kept from when it last
    // stood when airborne: dm.hooks.floorVelocity; none known: the floor is still).
    // PlayEmoteAsync(name): "an error" when the name isn't one of its HumanoidDescription's emotes; else true once played
    // (OURS: emotes are Roblox catalog animations, which aren't fetched here, so it returns false).
    PlayEmoteAsync(self, name) {
      const d = self.children.find(c => c.ClassName === 'HumanoidDescription');
      if (!d || !(d.emotes && String(name) in d.emotes)) throw new Error(`PlayEmoteAsync: no emote named "${name}" in the HumanoidDescription`);
      return self.dm.defer(self, [false]);
    },
    GetRelativeVelocityAtFloor(self) {
      const m = self.parent, root = m && m.children.find(c => c.props.Name === 'HumanoidRootPart' && c.props.CFrame);
      const v = root ? root.props.AssemblyLinearVelocity : new V3(0, 0, 0), f = (self.dm.hooks.floorVelocity && self.dm.hooks.floorVelocity(self)) || [0, 0, 0];
      return [new V3(v.x - f[0], v.y - f[1], v.z - f[2])];
    },
    // Accessories (attachAccessory, below): the ones its character wears (its Accessory children), AddAccessory puts one
    // on (in the character, welded where an attachment matches), RemoveAccessories takes them all off.
    GetAccessories(self) { return [self.parent ? self.parent.children.filter(c => isA(c.ClassName, 'Accessory')) : []]; },
    RemoveAccessories(self) { if (self.parent) for (const c of self.parent.children.slice()) if (isA(c.ClassName, 'Accessory')) self.dm.destroy(c); return []; },
    // BuildRigFromAttachments (its page): from the RootPart, each attachment of the current part whose name ends with
    // "RigAttachment" joins it to the part holding the same-named attachment, with a Motor6D whose C0 and C1 are the two
    // attachments' CFrames; then on from that part. OURS: the joint's name is the attachment's without "RigAttachment"
    // (Neck, LeftShoulder, as R15 names them), it goes in Part1 (as R15 keeps them) replacing a same-named Motor6D
    // there; the scaling and body colours the page mentions aren't done.
    BuildRigFromAttachments(self) {
      const ch = self.parent, root = ch && ch.children.find(c => c.props.Name === 'HumanoidRootPart' && isA(c.ClassName, 'BasePart'));
      if (!root) return [];
      const parts = ch.children.filter(c => isA(c.ClassName, 'BasePart')), seen = new Set([root]), queue = [root];
      const atts = p => p.children.filter(c => isA(c.ClassName, 'Attachment') && c.props.Name.endsWith('RigAttachment'));
      while (queue.length) {
        const p = queue.shift();
        for (const a of atts(p)) {
          const other = parts.find(q => !seen.has(q) && q.children.some(c => isA(c.ClassName, 'Attachment') && c.props.Name === a.props.Name));
          if (!other) continue;
          const b = other.children.find(c => isA(c.ClassName, 'Attachment') && c.props.Name === a.props.Name), name = a.props.Name.slice(0, -'RigAttachment'.length);
          for (const old of other.children.slice()) if (old.ClassName === 'Motor6D' && old.props.Name === name) self.dm.destroy(old);
          const m = self.dm.create('Motor6D');
          self.dm.set(m, 'Name', name); self.dm.set(m, 'C0', a.props.CFrame); self.dm.set(m, 'C1', b.props.CFrame);
          self.dm.set(m, 'Part0', p); self.dm.set(m, 'Part1', other);
          self.dm.setParent(m, other);
          seen.add(other); queue.push(other);
        }
      }
      return [];
    },
    // ReplaceBodyPartR15(bodyPart, part): the character's part for that body part (found by name, as GetBodyPartR15
    // names them) gives way to `part`, which "will be parented to the character": the joints and welds that held the old
    // part hold the new one (a Motor6D kept in the old part moves to it; any joint or weld in the character naming the old
    // part, an accessory's weld among them, names the new one), and each of its Motor6Ds' C0 and C1 is made again from the
    // two parts' "<joint name>RigAttachment"s where both have one. The attachments the new part has no namesake of move
    // over from the old one (rig and accessory attachments); the old part is destroyed. False when the character has no
    // such part; Enum.BodyPartR15.Unknown "will fail". OURS: the part's name is left as given ("should match"); it isn't
    // re-scaled (the page's "automatically scaled as normal"); it starts at the old part's CFrame.
    ReplaceBodyPartR15(self, bodyPart, part) {
      const bp = enumName(bodyPart), dm = self.dm, ch = self.parent;
      if (!(bp in ENUMS.BodyPartR15)) throw new Error('Unable to cast value to BodyPartR15');
      if (!(part instanceof Instance) || !isA(part.ClassName, 'BasePart')) throw new Error('ReplaceBodyPartR15: part must be a BasePart');
      if (bp === 'Unknown' || !ch) return [false];
      const name = bp === 'RootPart' ? 'HumanoidRootPart' : bp, old = ch.children.find(c => c.props.Name === name && isA(c.ClassName, 'BasePart') && c !== part);
      if (!old) return [false];
      const has = (p, n) => p.children.find(c => isA(c.ClassName, 'Attachment') && c.props.Name === n);
      for (const c of old.children.slice()) {
        if (c.ClassName === 'Motor6D' || (isA(c.ClassName, 'Attachment') && !has(part, c.props.Name))) dm.setParent(c, part);
      }
      dm.set(part, 'CFrame', old.props.CFrame);
      dm.setParent(part, ch);
      const joints = [];
      const walk = i => { for (const c of i.children) { if (isA(c.ClassName, 'JointInstance') || c.ClassName === 'WeldConstraint') joints.push(c); walk(c); } };
      walk(ch);
      for (const j of joints) {
        for (const k of ['Part0', 'Part1']) if (j.props[k] === old) dm.set(j, k, part);
        if (j.ClassName === 'Motor6D' && (j.props.Part0 === part || j.props.Part1 === part) && j.props.Part0 && j.props.Part1) {
          const a = has(j.props.Part0, j.props.Name + 'RigAttachment'), b = has(j.props.Part1, j.props.Name + 'RigAttachment');
          if (a && b) { dm.set(j, 'C0', a.props.CFrame); dm.set(j, 'C1', b.props.CFrame); }
        }
      }
      dm.destroy(old);
      return [true];
    },
    AddAccessory(self, acc) {
      if (!(acc instanceof Instance) || !isA(acc.ClassName, 'Accoutrement')) throw new Error('Unable to cast value to Object'); // UNSURE: Roblox's wording
      if (!self.parent) return [];
      if (acc.parent !== self.parent) self.dm.setParent(acc, self.parent);
      attachAccessory(self.dm, self.parent, acc);
      return [];
    },
    ChangeState(self, st) {
      const name = enumName(st);
      if (!(name in ENUMS.HumanoidStateType)) throw new Error('Unable to cast value to HumanoidStateType');
      if (self.stateDisabled && self.stateDisabled.has(name)) return [];
      if (name === 'Jumping') self.forceJump = true;
      else if (name === 'Dead') { self.forceDead = true; self.dm.notify(self, 'ForceDead'); }
      else { const old = self.humState || 'None'; if (old !== name) { self.humState = name; self.dm.fire(self, 'StateChanged', [enumItem('HumanoidStateType', old), enumItem('HumanoidStateType', name)]); } }
      return [];
    },
    SetStateEnabled(self, st, on) {
      const name = enumName(st);
      if (!(name in ENUMS.HumanoidStateType)) throw new Error('Unable to cast value to HumanoidStateType');
      const D = self.stateDisabled || (self.stateDisabled = new Set()), was = !D.has(name);
      if (on) D.delete(name); else D.add(name);
      if (was !== !!on) self.dm.fire(self, 'StateEnabledChanged', [enumItem('HumanoidStateType', name), !!on]);
      return [];
    },
    // GetCanCollideOnDeath(part, fallback): the CanCollide the character's Avatar Settings rules give a part when dead, or
    // fallback when they don't decide. This engine has no Avatar Settings rules, so every part gets fallback (as the docs
    // give R6 parts, accessories and custom parts). Errors if part is nil.
    GetCanCollideOnDeath(self, part, fallback) { if (!(part instanceof Instance) || !isA(part.ClassName, 'BasePart')) throw new Error('GetCanCollideOnDeath: part must be a BasePart'); return [!!fallback]; },
    GetStateEnabled(self, st) { return [!(self.stateDisabled && self.stateDisabled.has(enumName(st)))]; },
    // TakeDamage: nothing while the character holds a ForceField (classes/Humanoid.yaml TakeDamage).
    TakeDamage(self, amount) { if (self.parent && self.parent.children.some(c => c.ClassName === 'ForceField')) return []; self.dm.set(self, 'Health', Math.max(0, self.props.Health - (+amount || 0))); return []; },
    // Deprecated in Roblox but still common: loads through the Humanoid's Animator (made if missing).
    LoadAnimation(self, anim) { return [self.dm.loadAnimation(self.dm.animatorOf(self), anim)]; },
    // Bodies (see HumanoidDescription below): yields while the body is rebuilt (dm.hooks.applyDescription,
    // runtime: a generated body takes the description's shape, scales and colours; other bodies keep
    // theirs, OURS), then fires ApplyDescriptionFinished. GetAppliedDescription: a copy of the last applied.
    // Walking (mashup-research/ROBLOX_HUMANOID_MOVETO_2026-11-24.md): MoveTo sets WalkToPoint and WalkToPart and
    // starts the walk (with a part, the point is kept in the part's space, so it moves with it); Move walks
    // in a direction until called again. The character's driver (runtime/walk.js) turns them into input.
    MoveTo(self, location, part) {
      const p = part instanceof Instance && isA(part.ClassName, 'BasePart') ? part : null, loc = location instanceof V3 ? location : new V3(0, 0, 0);
      const point = p ? (c => new V3(c.x, c.y, c.z))(p.props.CFrame.inverse().mul(new CF([loc.x, loc.y, loc.z, 1, 0, 0, 0, 1, 0, 0, 0, 1]))) : loc;
      if (self.walk && self.walk.kind === 'to') self.walk = null; // (a new goal: the old one just stops, its timer with it)
      self.dm.set(self, 'WalkToPart', p); self.dm.set(self, 'WalkToPoint', point);
      self.walk = { kind: 'to', point: self.props.WalkToPoint, part: p, since: null };
      return [];
    },
    Move(self, direction, relativeToCamera) {
      const d = direction instanceof V3 ? direction : new V3(0, 0, 0), w = self.walk;
      if (w && w.kind === 'dir' && w.dir.x === d.x && w.dir.y === d.y && w.dir.z === d.z && w.rel === !!relativeToCamera) return [];
      if (w && w.kind === 'to') endWalk(self, false); // a new direction ends a MoveTo
      self.walk = { kind: 'dir', dir: d, rel: !!relativeToCamera };
      return [];
    },
    // Tools: EquipTool unequips what it holds first, then parents the tool to its character; UnequipTools puts what
    // it holds in its Player's Backpack (only with a Player, as Roblox's).
    EquipTool(self, tool) {
      if (!(tool instanceof Instance) || !isA(tool.ClassName, 'Tool')) throw new Error('Unable to cast value to Object');
      const ch = self.parent; if (!ch) return [];
      unequipTools(self, tool);
      if (tool.parent !== ch) self.dm.setParent(tool, ch);
      return [];
    },
    UnequipTools(self) { unequipTools(self); return []; },
    ApplyDescriptionAsync(self, desc) { return applyDescription(self, desc); },
    ApplyDescription(self, desc) { return applyDescription(self, desc); }, // (deprecated in Roblox for ApplyDescriptionAsync)
    // ApplyDescriptionResetAsync: "even after external changes". This engine's apply always works from the body as it is
    // (web/play.js applyDescription), never from the last description, so the reset is the same apply.
    ApplyDescriptionResetAsync(self, desc) { return applyDescription(self, desc); },
    // ApplyAvatarRulesAsync(rules): an AvatarRules tree, a table describing one, or nil (the experience's Avatar Settings:
    // here every category's defaults) applied to its character (applyAvatarRules).
    ApplyAvatarRulesAsync(self, rules) {
      const R = avatarRulesOf(self.dm, rules ?? null, 'ApplyAvatarRulesAsync');
      if (enumName(self.props.RigType) === 'R15' && !(self.parent && self.parent.children.some(c => c.props.Name === 'HumanoidRootPart'))) throw new Error('ApplyAvatarRulesAsync: the character has no HumanoidRootPart');
      return self.dm.async(self, applyAvatarRules(self, R).then(() => []));
    },
    GetAppliedDescription(self) { const d = self.children.find(c => c.ClassName === 'HumanoidDescription'); return [(d && self.dm.clone(d)) || new Instance(self.dm, 'HumanoidDescription')]; },
  },
  events: ['Died', 'HealthChanged', 'Jumping', 'Running', 'FreeFalling', 'Climbing', 'Swimming', 'Touched', 'ApplyDescriptionFinished', 'MoveToFinished', 'StateChanged', 'StateEnabledChanged', 'PlatformStanding', 'Seated', 'FallingDown', 'GettingUp', 'Ragdoll', 'Strafing'],
});
/** A humanoid's MoveTo ends: reached, or not (the 8 s timer, a new goal or direction, a teleport). */
export function endWalk(hum, reached) {
  if (!hum.walk || hum.walk.kind !== 'to') return;
  hum.walk = null;
  hum.dm.fire(hum, 'MoveToFinished', [!!reached]);
}
function loadWithDescription(player, desc) {
  if (!(desc instanceof Instance) || desc.ClassName !== 'HumanoidDescription') throw new Error('LoadCharacterWithHumanoidDescriptionAsync: a HumanoidDescription is required');
  const dm = player.dm;
  if (dm.hooks.loadCharacter) dm.hooks.loadCharacter(player);
  const ch = player.props.Character, hum = ch && !ch.destroyed && ch.children.find(c => c.ClassName === 'Humanoid');
  return hum ? applyDescription(hum, desc) : dm.defer(player, []);
}
function applyDescription(self, desc) {
  if (!(desc instanceof Instance) || desc.ClassName !== 'HumanoidDescription') throw new Error('Argument 1 missing or nil'); // UNSURE: Roblox's wording
  const copy = self.dm.clone(desc), hook = self.dm.hooks.applyDescription;
  bodyPartsInto(copy);
  // UseAvatarSettings: its own AvatarRules child, else the experience's Avatar Settings (every category's defaults here),
  // applied after it (classes/AvatarRules.yaml).
  const trees = desc.children.filter(c => c.ClassName === 'AvatarRules');
  if (desc.props.UseAvatarSettings && trees.length > 1) throw new Error('ApplyDescriptionAsync: a HumanoidDescription can have at most one AvatarRules');
  const rules = desc.props.UseAvatarSettings ? avatarRulesOf(self.dm, trees[0] || null, 'ApplyDescriptionAsync') : null;
  return self.dm.async(self, Promise.resolve(hook ? hook(self, copy) : null).then(() => {
    wearDescribed(self, copy);
    keepDescription(self, copy);
    return rules ? applyAvatarRules(self, rules) : null;
  }).then(() => {
    self.dm.fire(self, 'ApplyDescriptionFinished', [self.dm.clone(copy)]);
    return [];
  }));
}
// AvatarRules: the settings a tree (or a table with its shape, keyed by class and property name) gives, every category's
// defaults where it has none: { AvatarBodyRules: props, ... }. An invalid tree raises one error listing every problem
// (an instance: a child that isn't a category, a second of one, a category with children, no category; a table: an
// unknown key, a value of the wrong type; enums as an EnumItem, its name or its value). nil: the experience's Avatar
// Settings, every category's defaults here (OURS: this engine has no Avatar Settings window). UNSURE: the errors' wording.
function avatarRulesOf(dm, arg, what) {
  const out = {}, problems = [];
  for (const cls of Object.keys(RULE_CLASSES)) out[cls] = { ...new Instance(dm, cls).props };
  if (arg == null) return out;
  const set = (cls, key, v, where) => {
    const spec = RULE_CLASSES[cls][key];
    if (!spec) { problems.push(`${where}: ${cls} has no property ${key}`); return; }
    const [ty] = spec, bad = () => problems.push(`${where}.${key}: ${ty.replace('Enum.', 'Enum.')} expected`);
    if (ty.startsWith('Enum.')) {
      const en = ty.slice(5), items = ENUMS[en];
      const name = v instanceof EnumItem ? (v.type === en ? v.name : null) : typeof v === 'string' ? (v in items ? v : null) : typeof v === 'number' ? Object.keys(items).find(k => items[k] === v) : null;
      if (name == null) bad(); else out[cls][key] = name;
    } else if (ty === 'NumberRange') { if (v instanceof NumberRange) out[cls][key] = v; else bad(); }
    else if (ty === 'Vector3') { if (v instanceof V3) out[cls][key] = v; else bad(); }
    else if (ty === 'bool') { if (typeof v === 'boolean') out[cls][key] = v; else bad(); }
    else if (typeof v === 'number' && Number.isInteger(v)) out[cls][key] = v; else bad();
  };
  if (arg instanceof Instance) {
    if (arg.ClassName !== 'AvatarRules') problems.push(`an AvatarRules was expected, got a ${arg.ClassName}`);
    else {
      const seen = new Set();
      for (const c of arg.children) {
        if (!(c.ClassName in RULE_CLASSES)) { problems.push(`${c.props.Name} (a ${c.ClassName}) can't be a child of AvatarRules`); continue; }
        if (seen.has(c.ClassName)) problems.push(`AvatarRules has more than one ${c.ClassName}`);
        seen.add(c.ClassName);
        if (c.children.length) problems.push(`${c.ClassName} can't have children`);
        for (const k of Object.keys(RULE_CLASSES[c.ClassName])) out[c.ClassName][k] = enumName(c.props[k]);
      }
      if (!seen.size) problems.push('AvatarRules has no rules (it needs at least one category)');
    }
  } else if (arg instanceof LuaTable) {
    const top = tableOf(arg), root = top.AvatarRules;
    for (const k of Object.keys(top)) if (k !== 'AvatarRules') problems.push(`unknown key ${k} (the table's one key is AvatarRules)`);
    if (!(root instanceof LuaTable)) problems.push('AvatarRules: a table was expected');
    else {
      const cats = tableOf(root);
      if (!Object.keys(cats).length) problems.push('AvatarRules has no rules (it needs at least one category)');
      for (const [cls, body] of Object.entries(cats)) {
        if (!(cls in RULE_CLASSES)) { problems.push(`AvatarRules.${cls}: not a category of avatar rules`); continue; }
        if (!(body instanceof LuaTable)) { problems.push(`AvatarRules.${cls}: a table was expected`); continue; }
        for (const [k, v] of Object.entries(tableOf(body))) set(cls, k, v, `AvatarRules.${cls}`);
      }
    }
  } else problems.push(`an AvatarRules or a table was expected, got a ${typeof arg}`);
  if (problems.length) throw new Error(`${what}: invalid avatar rules: ${problems.join('; ')}`);
  return out;
}
// Applies rules to a humanoid's character (an R15 one; on R6 they do nothing): its body (CustomBuild clamps its scales,
// then CustomScale scales it whole to within CustomWorldHeight; body-part overrides set its description's parts), its
// accessories and clothing (slot overrides empty their slot: OURS, an asset id can't be fetched here, so it empties it
// too; CustomLimit removes or shrinks a rigid accessory sticking out of the bounds; EnableVFX, EnableSound and
// EnableEmissives), its collision (SingleCollider: an invisible CollisionPart welded to the HumanoidRootPart, the rest not
// colliding; which parts touch and are queried; UseHitbox's hitbox) and StarterPlayer.AllowCustomAnimations.
// OURS: the player's own body still moves as its capsule (runtime/players.js), whatever the collision mode; a rules'
// application replaces the last one's collider and flags, and isn't merged with it.
async function applyAvatarRules(hum, R) {
  const dm = hum.dm, ch = hum.parent;
  if (!ch || enumName(hum.props.RigType) !== 'R15') return;
  const sp = dm.service('StarterPlayer'), allow = enumName(R.AvatarAnimationRules.AnimationPacksMode) !== 'StandardR15';
  if (sp.props.AllowCustomAnimations !== allow) dm.set(sp, 'AllowCustomAnimations', allow);
  // The body.
  const cur = hum.children.find(c => c.ClassName === 'HumanoidDescription'), d = cur ? dm.clone(cur) : new Instance(dm, 'HumanoidDescription'), D = d.props;
  bodyRulesOn(d, R.AvatarBodyRules, () => bodyHeightOf(hum, d));
  if (dm.hooks.applyDescription) await dm.hooks.applyDescription(hum, d);
  if (hum.destroyed || hum.parent !== ch) return;
  keepDescription(hum, d);
  // The accessories' limits and the collider are measured from the body's parts: a rebuilt body's are posed next frame.
  if (dm.hooks.posed) await dm.hooks.posed();
  if (hum.destroyed || hum.parent !== ch) return;
  // Accessories and clothing.
  const A = R.AvatarAccessoryRules, C = R.AvatarClothingRules, accessories = () => ch.children.filter(c => c.ClassName === 'Accessory' && !c.destroyed);
  const empty = (slots, rules) => { for (const [k, type] of Object.entries(slots)) if (rules[k] >= 0) for (const a of accessories()) if (enumName(a.props.AccessoryType) === type) dm.destroy(a); };
  empty(ACCESSORY_SLOTS, A); empty(CLOTHING_SLOTS, C);
  for (const [k, cls, prop] of [['ClassicShirtOverride', 'Shirt', 'Shirt'], ['ClassicPantsOverride', 'Pants', 'Pants'], ['ClassicTShirtOverride', 'ShirtGraphic', 'GraphicTShirt']]) if (C[k] >= 0) { D[prop] = C[k]; for (const c of ch.children.filter(c => c.ClassName === cls)) dm.destroy(c); }
  const under = (roots, test) => { const out = []; const walk = i => { for (const c of i.children) { if (test(c)) out.push(c); walk(c); } }; roots.forEach(walk); return out; };
  if (!A.EnableVFX) for (const c of under(accessories(), c => ['ParticleEmitter', 'Sparkles', 'Smoke', 'Trail', 'Fire'].includes(c.ClassName) || isA(c.ClassName, 'Light'))) if (!c.destroyed) dm.destroy(c);
  if (!A.EnableSound) for (const c of under(accessories(), c => c.ClassName === 'Sound' || c.ClassName === 'Script' || c.ClassName === 'LocalScript')) if (!c.destroyed) dm.destroy(c);
  if (!A.EnableEmissives) for (const c of under([ch], c => c.ClassName === 'SurfaceAppearance')) dm.set(c, 'EmissiveStrength', 0);
  const root = ch.children.find(c => c.props.Name === 'HumanoidRootPart' && isA(c.ClassName, 'BasePart'));
  if (A.AccessoryMode === 'CustomLimit' && root) limitAccessories(dm, ch, root, accessories(), A);
  // Collision.
  setCollision(dm, hum, ch, root, R.AvatarCollisionRules);
}
// Body rules on a description: CustomBuild clamps its scales into their ranges, body-part overrides set its parts, then
// CustomScale scales it whole (height, width, depth and head alike) so the body's height (height()) is within
// CustomWorldHeight.
function bodyRulesOn(d, B, height) {
  const D = d.props;
  if (B.BuildMode === 'CustomBuild') for (const [k, r] of [['HeightScale', 'CustomBuildHeight'], ['WidthScale', 'CustomBuildWidth'], ['HeadScale', 'CustomBuildHead'], ['BodyTypeScale', 'CustomBuildBodyType'], ['ProportionScale', 'CustomBuildProportions']]) D[k] = Math.min(B[r].max, Math.max(B[r].min, D[k]));
  for (const [k, part] of Object.entries(BODY_PART_OVERRIDES)) if (B[k] >= 0) D[part] = B[k];
  if (B.ScaleMode !== 'CustomScale') return;
  const h = height(), lo = B.CustomWorldHeight.min, hi = B.CustomWorldHeight.max, k = h > 0 ? (h < lo ? lo / h : h > hi ? hi / h : 1) : 1;
  if (k !== 1) for (const n of ['HeightScale', 'WidthScale', 'DepthScale', 'HeadScale']) D[n] *= k;
}
// A body's height in studs for a description: the runtime's (the player's own body: web/play.js), else our generated body's.
function bodyHeightOf(hum, d) {
  const h = hum.dm.hooks.bodyHeight && hum.dm.hooks.bodyHeight(hum, d);
  if (h > 0) return h;
  const sh = d.children.find(c => c.ClassName === 'BodyShape');
  return makeBody(describedBody(d.props, sh && sh.props)).height;
}
// The box around a character's body (its parts but the root, accessories and colliders) in its root's frame: [lo, hi].
function bodyBox(ch, root) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], inv = root.props.CFrame.inverse();
  for (const p of ch.children) if (isA(p.ClassName, 'BasePart') && p !== root && !p.avatarRulesMade && p.props.CFrame) for (const c of boxCorners(inv.mul(p.props.CFrame), p.props.Size)) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], c[k]); hi[k] = Math.max(hi[k], c[k]); }
  return lo[0] <= hi[0] ? [lo, hi] : [[-1, -2.5, -0.5], [1, 2.5, 0.5]];
}
function boxCorners(cf, S) {
  const out = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const v = cf.mul(new CF([x * S.x / 2, y * S.y / 2, z * S.z / 2, 1, 0, 0, 0, 1, 0, 0, 0, 1])); out.push([v.x, v.y, v.z]); }
  return out;
}
// CustomLimit: each rigid accessory whose Handle's box (in the root's frame) reaches outside the body's box, grown by
// LimitBounds percent of its size on each side, is removed, or with LimitMethod Scale shrunk toward its attachment point
// until it fits (removed if that point is outside, or it would shrink below 5% or 0.01 studs on any axis).
function limitAccessories(dm, ch, root, list, A) {
  const [blo, bhi] = bodyBox(ch, root), L = A.LimitBounds, grow = [L.x, L.y, L.z].map((g, k) => (bhi[k] - blo[k]) * Math.max(0, g) / 100);
  const lo = blo.map((v, k) => v - grow[k]), hi = bhi.map((v, k) => v + grow[k]), inv = root.props.CFrame.inverse();
  const inside = c => c.every((v, k) => v >= lo[k] - 1e-6 && v <= hi[k] + 1e-6);
  for (const a of list) {
    const h = a.children.find(c => c.props.Name === 'Handle' && isA(c.ClassName, 'BasePart'));
    if (!h || !h.props.CFrame) continue;
    const corners = boxCorners(inv.mul(h.props.CFrame), h.props.Size);
    if (corners.every(inside)) continue;
    const att = h.children.find(c => isA(c.ClassName, 'Attachment'));
    if (A.LimitMethod !== 'Scale' || !att) { dm.destroy(a); continue; }
    const w = inv.mul(h.props.CFrame.mul(att.props.CFrame)), p = [w.x, w.y, w.z];
    if (!inside(p)) { dm.destroy(a); continue; }
    let s = 1;
    for (const c of corners) for (let k = 0; k < 3; k++) { const d = c[k] - p[k]; if (d > 1e-9) s = Math.min(s, (hi[k] - p[k]) / d); else if (d < -1e-9) s = Math.min(s, (lo[k] - p[k]) / d); }
    const S = h.props.Size;
    if (s < 0.05 || S.x * s < 0.01 || S.y * s < 0.01 || S.z * s < 0.01) { dm.destroy(a); continue; }
    // Shrunk about the attachment: the Handle's size, its attachments' offsets and its mesh's scale, by s.
    dm.set(h, 'Size', new V3(S.x * s, S.y * s, S.z * s));
    for (const c of h.children) {
      if (isA(c.ClassName, 'Attachment')) { const cf = c.props.CFrame; dm.set(c, 'CFrame', new CF([cf.x * s, cf.y * s, cf.z * s, ...cf.m.slice(3)])); }
      else if (c.ClassName === 'SpecialMesh' || isA(c.ClassName, 'DataModelMesh')) { const k = c.props.Scale; if (k) dm.set(c, 'Scale', new V3(k.x * s, k.y * s, k.z * s)); }
    }
  }
}
// The collision rules: the last application's collider and hitbox go and its flags come back first.
function setCollision(dm, hum, ch, root, K) {
  for (const p of hum.avatarCollider || []) if (!p.destroyed) dm.destroy(p);
  for (const [p, flags] of hum.avatarFlags || []) if (!p.destroyed) for (const [k, v] of Object.entries(flags)) dm.set(p, k, v);
  hum.avatarCollider = []; hum.avatarFlags = new Map();
  hum.partsCollidableOnDeath = K.BodyPartsCollidableOnDeath;
  if (K.CollisionMode !== 'SingleCollider' || !root) return;
  const flag = (p, k, v) => { if (p.props[k] === v) return; if (!hum.avatarFlags.has(p)) hum.avatarFlags.set(p, {}); const f = hum.avatarFlags.get(p); if (!(k in f)) f[k] = p.props[k]; dm.set(p, k, v); };
  const parts = []; const walk = i => { for (const c of i.children) { if (isA(c.ClassName, 'BasePart') && !c.avatarRulesMade) parts.push(c); walk(c); } }; walk(ch);
  const [lo, hi] = bodyBox(ch, root), S = K.SingleColliderSize, mode = K.TouchAndQueryDetectionMode;
  // Its top level with the body's; one taller than the body reaches down to the floor instead.
  const y = S.y > hi[1] - lo[1] ? lo[1] + S.y / 2 : hi[1] - S.y / 2;
  const make = (name, size, y, collide) => {
    const p = new Instance(dm, 'Part'); p.avatarRulesMade = true;
    Object.assign(p.props, { Name: name, Size: size, Transparency: 1, CanCollide: collide, Massless: true, Anchored: false });
    dm.set(p, 'CFrame', root.props.CFrame.mul(new CF([0, y, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1])));
    const w = new Instance(dm, 'WeldConstraint'); w.props.Part0 = root; w.props.Part1 = p; dm.setParent(w, p);
    dm.setParent(p, ch); hum.avatarCollider.push(p);
    return p;
  };
  for (const p of parts) flag(p, 'CanCollide', false);
  const collider = make('CollisionPart', new V3(S.x, S.y, S.z), y, true);
  if (mode === 'UseParts') { flag(collider, 'CanTouch', false); flag(collider, 'CanQuery', false); return; }
  for (const p of parts) { flag(p, 'CanTouch', false); flag(p, 'CanQuery', false); }
  if (mode === 'UseHitbox') { const H = K.HitboxSize; flag(collider, 'CanTouch', false); flag(collider, 'CanQuery', false); make('Hitbox', new V3(H.x, H.y, H.z), (lo[1] + hi[1]) / 2, false); } // (OURS: its name, and centred on the body)
}
/** The description a Humanoid wears is its HumanoidDescription child, as Roblox keeps it (an NPC rig draws
 *  from it: runtime/rigs.js); the one before goes. */
// A Humanoid's body scale values (classes/Humanoid.yaml AutomaticScalingEnabled: "six child scale values ... Changing the
// value of any of these causes the character's body parts and accessories to change size, but only if
// AutomaticScalingEnabled is true"), each its description's scale: an R15 character's (runtime/players.js makes them,
// web/play.js re-applies the description when one changes).
export const BODY_SCALES = { BodyDepthScale: 'DepthScale', BodyHeightScale: 'HeightScale', BodyProportionScale: 'ProportionScale', BodyTypeScale: 'BodyTypeScale', BodyWidthScale: 'WidthScale', HeadScale: 'HeadScale' };
export function keepDescription(hum, d) {
  for (const c of hum.children.slice()) if (c.ClassName === 'HumanoidDescription' && c !== d) hum.dm.destroy(c);
  hum.dm.setParent(d, hum);
}
// A user's avatar as a HumanoidDescription (Players:GetHumanoidDescriptionFromUserIdAsync): a player here, from their
// character's BodyColors and description; anyone else, the default avatar (BodyColors' defaults).
function avatarDescription(dm, id) {
  const d = new Instance(dm, 'HumanoidDescription'), p = playerByUserId(dm, id), ch = p && p.props.Character;
  const hum = ch && ch.children.find(c => c.ClassName === 'Humanoid'), had = hum && hum.children.find(c => c.ClassName === 'HumanoidDescription');
  if (had) for (const k of Object.keys(d.props)) if (k !== 'Name' && k in had.props) d.props[k] = had.props[k];
  const bc = ch && ch.children.find(c => c.ClassName === 'BodyColors'), def = CLASSES.BodyColors.props;
  for (const k of BODY_BRICK) { const v = bc ? bc.props[k + '3'] : null; d.props[k] = v || new C3(...def[k + '3'][1]); }
  d.props.Name = 'HumanoidDescription';
  return d;
}
// Players:CreateHumanoidModelFromDescriptionAsync: a rig of the described body (runtime/bodygen.js): a
// Model with a Humanoid (its Animator, the description) and a HumanoidRootPart of the body's size, its
// centre the body's root height above the origin, unanchored, so in the Workspace it is a character
// (runtime/npcs.js: its R15 parts and Motor6Ds come with its body there). OURS: the limb parts aren't made
// here, before it is placed.
function modelFromDescription(dm, desc, rigType) {
  if (!(desc instanceof Instance) || desc.ClassName !== 'HumanoidDescription') throw new Error('Argument 1 missing or nil'); // UNSURE: Roblox's wording
  // UseAvatarSettings: its own AvatarRules child's body rules (else the defaults, which change nothing) shape the body.
  if (desc.props.UseAvatarSettings) {
    const R = avatarRulesOf(dm, desc.children.find(c => c.ClassName === 'AvatarRules') || null, 'CreateHumanoidModelFromDescriptionAsync'), d = dm.clone(desc);
    bodyRulesOn(d, R.AvatarBodyRules, () => { const s = d.children.find(c => c.ClassName === 'BodyShape'); return makeBody(describedBody(d.props, s && s.props)).height; });
    desc = d;
  }
  const sh = desc.children.find(c => c.ClassName === 'BodyShape'), body = makeBody(describedBody(desc.props, sh && sh.props));
  const m = new Instance(dm, 'Model'), hum = new Instance(dm, 'Humanoid'), root = new Instance(dm, 'Part');
  hum.props.RigType = rigType instanceof EnumItem ? rigType.name : rigType === 'R6' || rigType === 0 ? 'R6' : 'R15';
  dm.setParent(new Instance(dm, 'Animator'), hum);
  keepDescription(hum, dm.clone(desc));
  Object.assign(root.props, { Name: 'HumanoidRootPart', Size: new V3(...body.parts.HumanoidRootPart.size), Transparency: 1, Anchored: false, CanCollide: false });
  dm.set(root, 'CFrame', new CF([0, body.hrpHeight, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]));
  dm.setParent(hum, m); dm.setParent(root, m);
  m.props.PrimaryPart = root;
  return m;
}
// IKControl (Roblox): a procedural pose from inverse kinematics, a child of a Humanoid (mashup-research/
// ROBLOX_IKCONTROL_2026-11-24.md); solved by runtime/ik.js on the player's character. Defaults from the
// API dump. The methods read the last solve (`ik`, the solver's state on the instance).
const ikNode = (self, i, world) => {
  const ch = self.ik && self.ik.chain, nodes = self.ik && self.ik.nodes;
  if (!ch || !nodes || !(i >= 1 && i <= nodes.length)) return new CF();
  const k = Math.floor(i) - 1;
  if (world || k === 0) return world ? nodes[k] : ch.joints[0].part0.props.CFrame.inverse().mul(nodes[0]);
  return nodes[k - 1].inverse().mul(nodes[k]);
};
defineClass('IKControl', 'Instance', {
  props: {
    Type: ['Enum.IKControlType', 'Transform'], ChainRoot: ['Instance', null], EndEffector: ['Instance', null], Target: ['Instance', null], Pole: ['Instance', null],
    Offset: ['CFrame'], EndEffectorOffset: ['CFrame'], Weight: ['number', 1], SmoothTime: ['number', 0.05], Priority: ['number', 0], Enabled: ['bool', true],
  },
  methods: {
    GetChainCount(self) { const ch = self.ik && self.ik.chain; return [ch ? ch.parts.length - 1 : 0]; },
    GetChainLength(self) {
      const ch = self.ik && self.ik.chain; if (!ch) return [0];
      let L = 0; for (let k = 1; k < ch.parts.length; k++) { const a = ch.parts[k - 1].props.CFrame, b = ch.parts[k].props.CFrame; L += Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }
      return [L];
    },
    GetNodeWorldCFrame(self, i) { return [ikNode(self, i, true)]; },
    GetNodeLocalCFrame(self, i) { return [ikNode(self, i, false)]; },
    GetRawFinalTarget(self) { return [(self.ik && self.ik.raw) || new CF()]; },
    GetSmoothedFinalTarget(self) { return [(self.ik && self.ik.goal) || new CF()]; },
  },
});
// PathfindingService (mashup-research/ROBLOX_PATHFINDING_2026-11-25.md): Paths from CreatePath's agent parameters,
// computed by web/pathfinding.js (yielding, as Roblox's ComputeAsync does). GetWaypoints is Luau's (PathWaypoint is a
// Luau datatype: luau/lib_raycast.h) over __studioWaypoints. Blocked/Unblocked: runtime checks (checkPaths, play.js).
function agentFrom(params) {
  const a = { ...AGENT, Costs: {} };
  if (params instanceof LuaTable) for (const [k, v] of params.entries) {
    if (k === 'Costs' && v instanceof LuaTable) { for (const [m, c] of v.entries) if (typeof m === 'string' && typeof c === 'number') a.Costs[m] = c; }
    else if (k in AGENT && k !== 'Costs' && typeof v === typeof AGENT[k]) a[k] = v;
  }
  return a;
}
// The tools a Humanoid's character holds go to its Player's Backpack (none without a Player); `keep` stays.
function unequipTools(hum, keep = null) {
  const dm = hum.dm, ch = hum.parent; if (!ch) return;
  const pl = dm.service('Players').children.find(p => p.ClassName === 'Player' && p.props.Character === ch), pack = pl && pl.children.find(c => c.ClassName === 'Backpack');
  if (!pack) return;
  for (const t of ch.children.slice()) if (isA(t.ClassName, 'Tool') && t !== keep) dm.setParent(t, pack);
}
function newPath(dm, agent) { const p = new Instance(dm, 'Path'); p.agent = agent; p.waypoints = []; (dm.paths || (dm.paths = new Set())).add(p); return p; }
function computeInto(path, start, finish) {
  if (!(start instanceof V3)) throw new Error('Unable to cast ' + typeName(start) + ' to Vector3');
  if (!(finish instanceof V3)) throw new Error('Unable to cast ' + typeName(finish) + ' to Vector3');
  const dm = path.dm, r = computePath(navOf(dm, isA, path.agent), start, finish);
  path.waypoints = r.waypoints; path.blocked = false;
  dm.set(path, 'Status', r.status);
}
const GRIP_VIEWS = new Set(['Grip', 'GripPos', 'GripRight', 'GripUp', 'GripForward']);
// A value's name as Luau's typeof gives it (Roblox's errors name the type they got this way).
const typeName = v => {
  if (v === null || v === undefined) return 'nil';
  if (typeof v !== 'object') return typeof v;
  if (v instanceof Instance) return 'Instance';
  if (v instanceof LuaTable) return 'table';
  if (v instanceof LuauFunction) return 'function';
  for (const [C, n] of TYPE_NAMES) if (v instanceof C) return n;
  return 'userdata';
};
const TYPE_NAMES = [[V3, 'Vector3'], [V2, 'Vector2'], [C3, 'Color3'], [CF, 'CFrame'], [UDim2, 'UDim2'], [UDim, 'UDim'], [EnumItem, 'EnumItem'], [BrickColor, 'BrickColor'],
  [Font, 'Font'], [NumberRange, 'NumberRange'], [NumberSequence, 'NumberSequence'], [ColorSequence, 'ColorSequence'], [PhysicalProperties, 'PhysicalProperties'],
  [Rect, 'Rect'], [AxesV, 'Axes'], [FacesV, 'Faces'], [DateTimeV, 'DateTime'], [RayV, 'Ray'], [ContentV, 'Content'], [TweenInfo, 'TweenInfo'], [BufferV, 'buffer']];
defineClass('PathfindingService', 'Instance', {
  creatable: false, service: true,
  methods: {
    CreatePath(self, params) { return [newPath(self.dm, agentFrom(params))]; },
    FindPathAsync(self, start, finish) { const p = newPath(self.dm, { ...AGENT }); computeInto(p, start, finish); return self.dm.defer(self, [p]); },
  },
});
// Accessories (classes/Accoutrement.yaml, Accessory.yaml, Humanoid.yaml AddAccessory). An Accoutrement wears its child
// part "Handle". attachAccessory: an Attachment in the Handle with a namesake Attachment in a part of the character
// welds the two parts so the attachments occupy the same place: a Weld "AccessoryWeld" in the Handle (Accessory's page:
// "a child of the Accessory's Handle"), Part0 the Handle, Part1 that part, C0 and C1 the two attachments' CFrames
// (OURS, UNSURE: which is Part0, and the name, from memory). With no match it stays unattached (AddAccessory's page).
// runtime/accessories.js places a worn one's parts each frame. Not yet: the legacy AttachmentPoint weld to the Head
// (Hat), WrapLayer (layered clothing).
// Accoutrement (classes/Accoutrement.yaml): AttachmentPos, AttachmentRight, AttachmentUp and AttachmentForward are views of
// AttachmentPoint (its position and its X, Y and -Z columns; not saved: the API dump). Hat: the old kind (deprecated),
// welded by AttachmentPoint when its Handle has no Attachment to match (attachAccessory).
defineClass('Accoutrement', 'Instance', { props: { AttachmentPoint: ['CFrame'], AttachmentPos: ['Vector3', [0, 0, 0]], AttachmentRight: ['Vector3', [1, 0, 0]], AttachmentUp: ['Vector3', [0, 1, 0]], AttachmentForward: ['Vector3', [0, 0, -1]] } });
defineClass('Hat', 'Accoutrement', {});
const ACCOUTREMENT_VIEWS = new Set(['AttachmentPos', 'AttachmentRight', 'AttachmentUp', 'AttachmentForward']);
function accoutrementViews(cf) { const m = cf.m; return { AttachmentPos: new V3(cf.x, cf.y, cf.z), AttachmentRight: new V3(m[3], m[6], m[9]), AttachmentUp: new V3(m[4], m[7], m[10]), AttachmentForward: new V3(-m[5], -m[8], -m[11]) }; }
// A view set: its position, or one axis exact and the others squared to it (Right keeps Up; Up and Forward keep Right).
function accoutrementPoint(cf, key, v) {
  if (key === 'AttachmentPos') return cf.withPosition(v.x, v.y, v.z);
  const n = a => { const l = Math.hypot(...a); return l > 1e-9 ? a.map(c => c / l) : null; }, cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const cur = accoutrementViews(cf), arr = u => [u.x, u.y, u.z], given = n(arr(v));
  if (!given) return cf;
  let x, y;
  if (key === 'AttachmentRight') { x = given; const u = arr(cur.AttachmentUp), d = u[0] * x[0] + u[1] * x[1] + u[2] * x[2]; y = n(u.map((c, i) => c - x[i] * d)) || n(cr([0, 0, 1], x)) || [0, 1, 0]; }
  else if (key === 'AttachmentUp') { y = given; const r = arr(cur.AttachmentRight), d = r[0] * y[0] + r[1] * y[1] + r[2] * y[2]; x = n(r.map((c, i) => c - y[i] * d)) || n(cr(y, [0, 0, 1])) || [1, 0, 0]; }
  else { const z = given.map(c => -c), r = arr(cur.AttachmentRight), d = r[0] * z[0] + r[1] * z[1] + r[2] * z[2]; x = n(r.map((c, i) => c - z[i] * d)) || n(cr([0, 1, 0], z)) || [1, 0, 0]; y = cr(z, x); }
  const z = cr(x, y);
  return new CF([cf.x, cf.y, cf.z, x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]);
}
defineClass('Accessory', 'Accoutrement', { props: { AccessoryType: ['Enum.AccessoryType', 'Unknown'] } });
export function attachAccessory(dm, model, acc) {
  const handle = acc.children.find(c => c.props.Name === 'Handle' && isA(c.ClassName, 'BasePart'));
  if (!handle || !model) return null;
  for (const w of handle.children.slice()) if (w.ClassName === 'Weld' && w.props.Name === 'AccessoryWeld') dm.destroy(w);
  const find = (inst, name) => {
    for (const c of inst.children) {
      if (isA(c.ClassName, 'Accoutrement') || isA(c.ClassName, 'Tool')) continue;
      if (isA(c.ClassName, 'Attachment') && c.props.Name === name && c.parent !== model && isA(c.parent.ClassName, 'BasePart')) return c;
      const r = find(c, name); if (r) return r;
    }
    return null;
  };
  for (const ha of handle.children) {
    if (!isA(ha.ClassName, 'Attachment')) continue;
    const ca = find(model, ha.props.Name);
    if (!ca) continue;
    const w = dm.create('Weld'), limb = ca.parent;
    dm.set(w, 'Name', 'AccessoryWeld'); dm.set(w, 'C0', ha.props.CFrame); dm.set(w, 'C1', ca.props.CFrame);
    dm.set(w, 'Part0', handle); dm.set(w, 'Part1', limb);
    // Its parts' places from the Handle, as they are now; then the Handle where the weld holds it, the rest with it.
    const hc = handle.props.CFrame.inverse();
    acc.worn = { weld: w, handle, offsets: new Map(accessoryParts(acc).map(p => [p, hc.mul(p.props.CFrame)])) };
    dm.setParent(w, handle);
    placeAccessory(dm, acc);
    return w;
  }
  // No Attachment to match (an old Hat, or a Handle without one): the Handle welded to the Head by AttachmentPoint, at the
  // Head's HatAttachment, else the top of the Head (UNSURE: the old behaviour, from classic hat givers: AttachmentPos
  // (0, -0.25, 0) raises the hat a quarter stud).
  const head = model.children.find(c => c.props.Name === 'Head' && isA(c.ClassName, 'BasePart'));
  if (!head || handle.children.some(c => isA(c.ClassName, 'Attachment'))) return null;
  const hat = head.children.find(c => isA(c.ClassName, 'Attachment') && c.props.Name === 'HatAttachment');
  const w = dm.create('Weld');
  dm.set(w, 'Name', 'AccessoryWeld'); dm.set(w, 'C0', acc.props.AttachmentPoint || new CF()); dm.set(w, 'C1', hat ? hat.props.CFrame : new CF([0, head.props.Size.y / 2, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]));
  dm.set(w, 'Part0', handle); dm.set(w, 'Part1', head);
  const hc = handle.props.CFrame.inverse();
  acc.worn = { weld: w, handle, offsets: new Map(accessoryParts(acc).map(p => [p, hc.mul(p.props.CFrame)])) };
  dm.setParent(w, handle);
  placeAccessory(dm, acc);
  return w;
}
export const accessoryParts = acc => { const out = []; const walk = i => { for (const c of i.children) { if (isA(c.ClassName, 'BasePart')) out.push(c); walk(c); } }; walk(acc); return out; };
// A worn accessory's parts where its weld holds them: the Handle at Part1 * C1 * C0:Inverse(), the rest kept where they
// were from it. Written as the assembly writes placements (no Changed events; a script's CFrame on the Handle would
// move the character's whole assembly).
// A rig with a body of its own (runtime/rigs.js, runtime/npcs.js, runtime/players.js): a Model with a part besides its
// HumanoidRootPart that the engine didn't make for it (not one of a generated body's, nor an accessory's or a tool's).
// Such a rig is drawn as its own parts, and its Animator poses them through its Motor6Ds (DataModel.poseModel), as
// Roblox draws every character. One with no other part (Players:CreateHumanoidModelFromDescriptionAsync's, the editor's
// Insert Rig) is drawn as a generated or blocky body (OURS).
export function ownBody(model) {
  if (!model || model.ClassName !== 'Model') return false;
  const walk = i => {
    for (const c of i.children) {
      if (isA(c.ClassName, 'Accoutrement') || isA(c.ClassName, 'Tool')) continue;
      if (isA(c.ClassName, 'BasePart') && !c.isCharacter && !(c.parent === model && c.props.Name === 'HumanoidRootPart')) return true;
      if (walk(c)) return true;
    }
    return false;
  };
  return walk(model);
}
// How far below its root a rig's own body reaches (its parts' lowest corner, accessories and tools aside): its capsule
// stands it on its feet there (OURS: for any shape, not HipHeight's R15 rule; at least a stud).
export function footDepth(model, root) {
  let low = Infinity;
  const walk = i => {
    for (const c of i.children) {
      if (isA(c.ClassName, 'Accoutrement') || isA(c.ClassName, 'Tool')) continue;
      if (isA(c.ClassName, 'BasePart') && c.props.CFrame && c.props.Size) {
        const cf = c.props.CFrame, S = c.props.Size, m = cf.m;
        const ext = Math.abs(m[6]) * S.x / 2 + Math.abs(m[7]) * S.y / 2 + Math.abs(m[8]) * S.z / 2; // (its box's half height in the world)
        low = Math.min(low, cf.y - ext);
      }
      walk(c);
    }
  };
  walk(model);
  return Number.isFinite(low) ? Math.max(1, root.props.CFrame.y - low) : 3;
}
export function placeAccessory(dm, acc) {
  const W = acc.worn, w = W && W.weld.props;
  if (!w || !w.Part1 || W.weld.destroyed || w.Part0 !== W.handle) return false;
  const hcf = w.Part1.props.CFrame.mul(w.C1).mul(w.C0.inverse());
  for (const [p, off] of W.offsets) {
    if (p.destroyed) continue;
    const cf = p === W.handle ? hcf : hcf.mul(off), P = p.props, [ox, oy, oz] = cf.toOrientation();
    if (P.CFrame && P.CFrame.equals(cf)) continue;
    Object.assign(P, { CFrame: cf, Position: new V3(cf.x, cf.y, cf.z), Orientation: new V3(Math.fround(ox), Math.fround(oy), Math.fround(oz)) });
    dm.notify(p, 'CFrame');
  }
  return true;
}
// Tools (mashup-research/ROBLOX_TOOLS_2026-11-28.md; runtime/tools.js equips, holds, picks up, drops and activates
// them). Grip's views: GripPos its position, GripRight and GripUp its matrix's first two columns, GripForward its
// LookVector, the third column negated (UNSURE: the reference says "the R02, R12, and R22 values", but the classic
// sword's GripForward (-1, 0, 0) with GripRight (0, 1, 0) and GripUp (0, 0, 1) is a rotation only so, and a new Tool
// shows GripForward (0, 0, -1): both remembered); setting one sets Grip. Activate / Deactivate: dm.hooks.toolActivate.
defineClass('BackpackItem', 'Model', { creatable: false, props: { TextureId: ['string', ''] } });
defineClass('Tool', 'BackpackItem', {
  props: { CanBeDropped: ['bool', true], Enabled: ['bool', true], Grip: ['CFrame'], GripForward: ['Vector3', [0, 0, -1]], GripPos: ['Vector3', [0, 0, 0]], GripRight: ['Vector3', [1, 0, 0]], GripUp: ['Vector3', [0, 1, 0]], ManualActivationOnly: ['bool', false], RequiresHandle: ['bool', true], ToolTip: ['string', ''] },
  methods: {
    Activate(self) { if (self.dm.hooks.toolActivate) self.dm.hooks.toolActivate(self, true, true); return []; },
    Deactivate(self) { if (self.dm.hooks.toolActivate) self.dm.hooks.toolActivate(self, false, true); return []; },
  },
  events: ['Activated', 'Deactivated', 'Equipped', 'Unequipped'],
});
// HopperBin (classes/HopperBin.yaml, deprecated: "an outdated system for creating tools", the Tool before Tools): it
// stays in the Backpack; chosen on the hotbar (runtime/backpackgui.js) or by ToggleSelect, it is Active and fires
// Selected(mouse), the player's Mouse, as a Tool's Equipped does; chosen again, or another HopperBin or a Tool taken,
// or it leaving the Backpack, Deselected. Disable deselects it. OURS: only BinType Script is modelled (GameTool, Grab,
// Clone and Hammer, the old built-in building tools, have no pages: they select and fire the events, and do nothing
// else); Command and TextureName are kept.
defineClass('HopperBin', 'BackpackItem', {
  props: { Active: ['bool', false], BinType: ['Enum.BinType', 'Script'], Command: ['string', ''], TextureName: ['string', ''] },
  methods: {
    ToggleSelect(self) { self.dm.selectBin(self, !self.props.Active); return []; },
    Disable(self) { self.dm.selectBin(self, false); return []; },
  },
  events: ['Selected', 'Deselected', 'ReplicatedSelected'],
});
// Flag and FlagStand (classes/Flag.yaml, FlagStand.yaml, deprecated: "to make 'capture the flag' style games quickly";
// runtime/players.js does the touching): a player touching a Flag's Handle takes it into the backpack and hand, and
// can't take up other tools while carrying it (Backspace drops it, as any tool); carried onto a FlagStand of another
// team colour than the flag's by a player of the stand's TeamColor, the stand fires FlagCaptured(player) and the flag
// goes back to where it started, by its own stand. UNSURE: that a player can't take their own team's flag (the pages
// don't say); TeamColor's default (White, as a Player's). OURS: no point is added to leaderstats (the page doesn't say
// which value).
defineClass('FlagStand', 'Part', { props: { TeamColor: ['BrickColor', 1] }, events: ['FlagCaptured'] });
// SkateboardPlatform (classes/SkateboardPlatform.yaml, deprecated): "When characters get on a skateboard, they are stuck
// to it ... and travel faster than a walking character" (runtime/players.js rides it: the local character stepping onto
// one no one controls stands on it, ControllingHumanoid and Controller are set and Equipped(humanoid, controller) fires;
// the movement input is its Throttle and Steer (1, 0, -1; "refresh back to 0") and its controller's floats; it rolls
// along its front up to 1.5 times the Humanoid's WalkSpeed (OURS) and turns by Steer; StickyWheels stops it without
// input, else it coasts; MoveStateChanged(new, old) as it pushes, coasts and stops. OURS: jumping gets off (the page's
// "escape key" opens our menu); Unequipped(humanoid) fires. ApplySpecificImpulse(impulseWorld) adds to its velocity.
// Controller (BindButton, GetButton, UnbindButton; ButtonChanged): the rider's Jump button (OURS: Dismount never held;
// a bound caption is kept, not shown). SkateboardController's Throttle and Steer are read only; AxisChanged(axis).
defineClass('Controller', 'Instance', {
  creatable: false,
  methods: {
    BindButton(self, button, caption) { const b = enumName(button); if (!(b in ENUMS.Button)) throw new Error('Unable to cast value to Button'); (self.bound || (self.bound = new Map())).set(b, String(caption ?? '')); return []; },
    UnbindButton(self, button) { if (self.bound) self.bound.delete(enumName(button)); return []; },
    GetButton(self, button) { const b = enumName(button); if (!(b in ENUMS.Button)) throw new Error('Unable to cast value to Button'); return [!!(self.held && self.held.has(b))]; },
  },
  events: ['ButtonChanged'],
  aliases: { bindButton: 'BindButton', getButton: 'GetButton' },
});
defineClass('SkateboardController', 'Controller', { props: { Steer: ['number', 0], Throttle: ['number', 0] }, events: ['AxisChanged'] });
defineClass('VehicleController', 'Controller', {});
defineClass('SkateboardPlatform', 'Part', {
  props: { Controller: ['Instance', null], ControllingHumanoid: ['Instance', null], Steer: ['number', 0], StickyWheels: ['bool', true], Throttle: ['number', 0] },
  methods: {
    ApplySpecificImpulse(self, impulse) {
      if (!(impulse instanceof V3)) throw new Error('Unable to cast value to Vector3');
      const v = self.props.AssemblyLinearVelocity || new V3(0, 0, 0);
      self.dm.set(self, 'AssemblyLinearVelocity', new V3(v.x + impulse.x, v.y + impulse.y, v.z + impulse.z));
      return [];
    },
  },
  events: ['Equipped', 'Unequipped', 'MoveStateChanged', 'equipped', 'unequipped'],
});
defineClass('Flag', 'Tool', { props: { TeamColor: ['BrickColor', 1] } });
// Skin (classes/Skin.yaml, deprecated, "superseded by BodyColors"): in a Humanoid's model, its SkinColor colours every
// body part (the model's BodyColors, all six, and its parts by their R6 and R15 names). UNSURE: SkinColor's default
// (Medium stone grey here).
defineClass('Skin', 'CharacterAppearance', { props: { SkinColor: ['BrickColor', 194] } });
// HumanoidRigDescription (classes/HumanoidRigDescription.yaml): a bipedal rig's 22 joints (each a Motor6D,
// AnimationConstraint or Bone), their T-pose adjustments, rotation ranges and sizes, as properties; the documented lookups
// (GetJointFromName: a joint's name or an R15 body part's, any case; GetJointNames, GetR15JointNames, GetR6JointNames, in
// the page's orders); the dump's by-RigLabel getters and setters; AutoRig fills the joints from a character's own (R15's
// joint names, R6's, or a Bone or joint named as a standard joint). OURS: ShowVolumes shows nothing; the finger labels
// have no properties here; GetContainedJointLabels lists the joints that move the named part. Defaults: the dump's.
const RIG_JOINTS = ['Root', 'Waist', 'Spine', 'Chest', 'Neck', 'HeadBase', 'LeftClavicle', 'LeftShoulder', 'LeftElbow', 'LeftWrist', 'RightClavicle', 'RightShoulder', 'RightElbow', 'RightWrist', 'LeftHip', 'LeftKnee', 'LeftAnkle', 'LeftToeBase', 'RightHip', 'RightKnee', 'RightAnkle', 'RightToeBase'];
const RIG_R15 = ['Root', 'Waist', 'Neck', 'LeftShoulder', 'LeftElbow', 'LeftWrist', 'RightShoulder', 'RightElbow', 'RightWrist', 'LeftHip', 'LeftKnee', 'LeftAnkle', 'RightHip', 'RightKnee', 'RightAnkle'];
const RIG_R6 = ['Root', 'Neck', 'LeftShoulder', 'RightShoulder', 'LeftHip', 'RightHip'];
const RIG_PART = { LowerTorso: 'Root', UpperTorso: 'Waist', Head: 'Neck', LeftUpperArm: 'LeftShoulder', LeftLowerArm: 'LeftElbow', LeftHand: 'LeftWrist', RightUpperArm: 'RightShoulder', RightLowerArm: 'RightElbow', RightHand: 'RightWrist', LeftUpperLeg: 'LeftHip', LeftLowerLeg: 'LeftKnee', LeftFoot: 'LeftAnkle', RightUpperLeg: 'RightHip', RightLowerLeg: 'RightKnee', RightFoot: 'RightAnkle' };
const RIG_FROM_R6 = { RootJoint: 'Root', Neck: 'Neck', 'Left Shoulder': 'LeftShoulder', 'Right Shoulder': 'RightShoulder', 'Left Hip': 'LeftHip', 'Right Hip': 'RightHip' };
const rigProps = { OriginOffset: ['CFrame'] };
for (const j of RIG_JOINTS) Object.assign(rigProps, { [j]: ['Instance', null], [j + 'RangeMax']: ['Vector3', [0, 0, 0]], [j + 'RangeMin']: ['Vector3', [0, 0, 0]], [j + 'Size']: ['number', 0], [j + 'TposeAdjustment']: ['CFrame'] });
const rigLabel = l => { const n = enumName(l); if (!RIG_JOINTS.includes(n)) throw new Error(`HumanoidRigDescription: ${n} isn't one of its joints`); return n; };
const rigGetSet = (suffix) => ({ ['Get' + (suffix === 'Size' ? 'JointSize' : suffix === 'TposeAdjustment' ? 'TposeAdjustment' : 'Joint' + suffix)](self, l) { return [self.props[rigLabel(l) + suffix]]; },
  ['Set' + (suffix === 'Size' ? 'JointSize' : suffix === 'TposeAdjustment' ? 'TposeAdjustment' : 'Joint' + suffix)](self, l, v) { self.dm.set(self, rigLabel(l) + suffix, v); return []; } });
const jointPart = j => j && !j.destroyed && (j.ClassName === 'Bone' ? j.parent : j.props.Part1 || (j.props.Attachment1 && j.props.Attachment1.parent)) || null;
defineClass('HumanoidRigDescription', 'Instance', {
  props: rigProps,
  methods: {
    GetJointNames() { return [RIG_JOINTS.slice()]; }, GetR15JointNames() { return [RIG_R15.slice()]; }, GetR6JointNames() { return [RIG_R6.slice()]; },
    GetJointLabels() { return [RIG_JOINTS.map(n => enumItem('RigLabel', n))]; }, GetR15JointLabels() { return [RIG_R15.map(n => enumItem('RigLabel', n))]; }, GetR6JointLabels() { return [RIG_R6.map(n => enumItem('RigLabel', n))]; },
    GetJointFromName(self, name) {
      const s = String(name).toLowerCase(), n = RIG_JOINTS.find(k => k.toLowerCase() === s) || (Object.entries(RIG_PART).find(([p]) => p.toLowerCase() === s) || [])[1], j = n && self.props[n];
      return [j && !j.destroyed ? j : null];
    },
    GetJoint(self, l) { const j = self.props[rigLabel(l)]; return [j && !j.destroyed ? j : null]; },
    SetJoint(self, l, j) { self.dm.set(self, rigLabel(l), j instanceof Instance ? j : null); return []; },
    ...rigGetSet('RangeMax'), ...rigGetSet('RangeMin'), ...rigGetSet('Size'), ...rigGetSet('TposeAdjustment'),
    GetContainedJointLabels(self, part) { const s = String(part).toLowerCase(); return [RIG_JOINTS.filter(n => { const p = jointPart(self.props[n]); return p && String(p.props.Name).toLowerCase() === s; }).map(n => enumItem('RigLabel', n))]; },
    AutoRig(self, character) {
      if (!(character instanceof Instance)) throw new Error('HumanoidRigDescription:AutoRig: a character model was expected');
      const found = {}, walk = i => { for (const c of i.children) { if (c.ClassName === 'Motor6D' || c.ClassName === 'AnimationConstraint' || c.ClassName === 'Bone') { const n = RIG_JOINTS.includes(c.props.Name) ? c.props.Name : RIG_FROM_R6[c.props.Name]; if (n && !found[n]) found[n] = c; } walk(c); } };
      walk(character);
      for (const n of RIG_JOINTS) self.dm.set(self, n, found[n] || null);
      return [];
    },
    ShowVolumes() { return []; },
  },
});
// CustomEvent and CustomEventReceiver (classes/CustomEvent.yaml, CustomEventReceiver.yaml, deprecated): a receiver whose
// Source is an event hears it: SetValue fires every attached receiver's SourceValueChanged(value), and GetCurrentValue
// reads the event's last value (0 before any); setting Source fires EventDisconnected(old) and EventConnected(new) on
// the receiver and ReceiverDisconnected / ReceiverConnected on the events. GetAttachedReceivers lists them.
defineClass('CustomEvent', 'Instance', {
  props: { PersistedCurrentValue: ['number', 0] },
  methods: {
    GetAttachedReceivers(self) { return [receiversOf(self)]; },
    SetValue(self, v) { self.props.PersistedCurrentValue = +v || 0; for (const r of receiversOf(self)) self.dm.fire(r, 'SourceValueChanged', [self.props.PersistedCurrentValue]); return []; },
  },
  events: ['ReceiverConnected', 'ReceiverDisconnected'],
});
defineClass('CustomEventReceiver', 'Instance', {
  props: { Source: ['Instance', null] },
  methods: { GetCurrentValue(self) { const e = self.props.Source; return [e && e.ClassName === 'CustomEvent' ? e.props.PersistedCurrentValue : 0]; } },
  events: ['EventConnected', 'EventDisconnected', 'SourceValueChanged'],
});
const BODY_PART_NAMES = new Set(['Head', 'Torso', 'Left Arm', 'Right Arm', 'Left Leg', 'Right Leg', 'UpperTorso', 'LowerTorso', 'LeftUpperArm', 'LeftLowerArm', 'LeftHand', 'RightUpperArm', 'RightLowerArm', 'RightHand', 'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'RightUpperLeg', 'RightLowerLeg', 'RightFoot']);
function applySkin(dm, skin) {
  const m = skin.parent, bc = skin.props.SkinColor;
  if (!m || skin.destroyed || !(bc instanceof BrickColor) || !m.children.some(c => c.ClassName === 'Humanoid')) return;
  for (const c of m.children) {
    if (c.ClassName === 'BodyColors') for (const k of BODY_BRICK) dm.set(c, k + '3', bc.color);
    else if (isA(c.ClassName, 'BasePart') && BODY_PART_NAMES.has(c.props.Name)) dm.set(c, 'Color', bc.color);
  }
}
// Classes whose touching the engine itself reacts to (runtime/players.js): a SpawnLocation's AllowTeamChangeOnTouch, a
// FlagStand's capture, a Flag's pickup (its Handle). They're touched whether or not a script listens.
const ENGINE_TOUCH = new Set(['SpawnLocation', 'FlagStand', 'Flag']);
function receiversOf(ev) { return [...(ev.receivers || [])].filter(r => !r.destroyed && r.props.Source === ev); }
// The legacy motor system and classic joints (classes/Feature.yaml, Hole.yaml, MotorFeature.yaml, VelocityMotor.yaml,
// DynamicRotate.yaml, RotateP.yaml, RotateV.yaml, Rotate.yaml; deprecated or "unused"): kept as data. OURS: they don't
// move anything (Rotate's free hinge, RotateV's and RotateP's surface-input motors and VelocityMotor aren't simulated,
// nor are BasePart's surface inputs); UNSURE: Feature's defaults.
defineClass('Feature', 'Instance', { creatable: false, props: { FaceId: ['Enum.NormalId', 'Right'], InOut: ['Enum.InOut', 'Center'], LeftRight: ['Enum.LeftRight', 'Center'], TopBottom: ['Enum.TopBottom', 'Center'] } });
defineClass('Hole', 'Feature', {});
defineClass('MotorFeature', 'Feature', {});
defineClass('VelocityMotor', 'JointInstance', { props: { CurrentAngle: ['number', 0], DesiredAngle: ['number', 0], Hole: ['Instance', null], MaxVelocity: ['number', 0] } });
defineClass('DynamicRotate', 'JointInstance', { creatable: false, props: { BaseAngle: ['number', 0] } });
defineClass('RotateP', 'DynamicRotate', {});
defineClass('RotateV', 'DynamicRotate', {});
defineClass('Rotate', 'JointInstance', {});
// FunctionalTest (classes/FunctionalTest.yaml, deprecated): "delegates its test-result methods to TestService and then
// signals test completion": Failed prints "TestService: <message>" in red; Error the same, then completion; Pass and
// Passed record a passed check, then completion; Warn a warning. UNSURE: the passed and warning lines' wording, and
// that completion is TestService's "Testing Done".
defineClass('FunctionalTest', 'Instance', {
  props: { Description: ['string', ''] },
  methods: {
    Pass(self, msg) { return testPass(self, msg); },
    Passed(self, msg) { return testPass(self, msg); },
    Failed(self, msg) { const ts = self.dm.service('TestService'); return testLine(ts, `TestService: ${msg ?? ''}`, 2, 'ErrorCount'); },
    Error(self, msg) { const ts = self.dm.service('TestService'); testLine(ts, `TestService: ${msg ?? ''}`, 2, 'ErrorCount'); return testLine(ts, 'Testing Done', 3); },
    Warn(self, msg) { const ts = self.dm.service('TestService'); return testLine(ts, `Warning: ${msg ?? ''}`, 1, 'WarnCount'); },
  },
});
function testPass(self, msg) { const ts = self.dm.service('TestService'); ts.props.TestCount++; testLine(ts, `Check passed: ${msg ?? ''}`, 3); return testLine(ts, 'Testing Done', 3); }
// JointsService (classes/JointsService.yaml, deprecated): "stores joints created by surface connections", and joins one
// instance to another after a move: SetJoinAfterMoveInstance and SetJoinAfterMoveTarget name them, and
// CreateJoinAfterMoveJoints joins their touching surfaces (as MakeJoints does, only between the two). OURS:
// ShowPermissibleJoints and ClearJoinAfterMoveJoints show nothing (Studio's preview of the joints); the joints go where
// MakeJoints puts them, not in the service.
defineClass('JointsService', 'Instance', {
  creatable: false, service: true,
  methods: {
    SetJoinAfterMoveInstance(self, i) { self.joinInst = i instanceof Instance ? i : null; return []; },
    SetJoinAfterMoveTarget(self, i) { self.joinTarget = i instanceof Instance ? i : null; return []; },
    CreateJoinAfterMoveJoints(self) {
      const { joinInst: a, joinTarget: b } = self, parts = i => isA(i.ClassName, 'BasePart') ? [i] : partsOf(i);
      if (a && b && !a.destroyed && !b.destroyed) makeJoints(self.dm, parts(a), new Set(parts(b)));
      return [];
    },
    ShowPermissibleJoints() { return []; },
    ClearJoinAfterMoveJoints() { return []; },
  },
});
// Dragger (classes/Dragger.yaml: "a helper object used to create tools that can drag parts", RbxStamper's): MouseDown
// registers the parts and the grabbed point (in mousePart's space: UNSURE, RbxStamper passes it so); MouseMove casts the
// ray past the dragged parts (or onto the ground plane Y = 0) and, once the point has moved more than half the grid
// (the grid: 1 stud), moves them there on the surface hit, aligned to the grid and lifted clear of other parts; MouseUp
// ends it and joins them to what they touch (MakeJoints' rules); AxisRotate turns them 90 degrees about a world axis
// round their middle. Errors as the page says (MouseDown during a drag, MouseMove or MouseUp before one, a mousePart
// not in the parts or not in the Workspace). UNSURE: the errors' wording; OURS: a single part also snaps by the grid
// (not to the surface's own grid), and "collision-aware" is lifting it 1 stud at a time along the surface's normal
// until it overlaps nothing.
const DRAG_GRID = 1;
defineClass('Dragger', 'Instance', {
  methods: {
    MouseDown(self, mousePart, point, parts) {
      if (self.drag) throw new Error('Dragger:MouseDown: a drag is already in progress');
      const list = (parts instanceof LuaTable ? parts.list() : Array.isArray(parts) ? parts : []).filter(p => p instanceof Instance && isA(p.ClassName, 'BasePart'));
      if (!(mousePart instanceof Instance) || !isA(mousePart.ClassName, 'BasePart') || !list.includes(mousePart)) throw new Error('Dragger:MouseDown: mousePart must be one of the parts');
      if (!isDescendant(mousePart, self.dm.workspace)) throw new Error('Dragger:MouseDown: mousePart must be in the Workspace');
      const grab = mousePart.props.CFrame.mul(CF.fromOrientation(point ? point.x : 0, point ? point.y : 0, point ? point.z : 0, 0, 0, 0));
      self.drag = { part: mousePart, parts: list, grab: [grab.x, grab.y, grab.z], moving: false };
      return [];
    },
    MouseMove(self, ray) {
      const d = self.drag;
      if (!d) throw new Error('Dragger:MouseMove: MouseDown must be called first');
      if (!(ray instanceof RayV)) throw new Error('Dragger:MouseMove: a Ray was expected');
      const hit = dragHit(self.dm, ray, d.parts);
      if (!hit) return [];
      if (!d.moving) { if (Math.hypot(hit.p[0] - d.grab[0], hit.p[1] - d.grab[1], hit.p[2] - d.grab[2]) <= DRAG_GRID / 2) return []; d.moving = true; }
      dragTo(self.dm, d, hit);
      return [];
    },
    MouseUp(self) {
      const d = self.drag;
      if (!d) throw new Error('Dragger:MouseUp: MouseDown must be called first');
      self.drag = null;
      if (d.moving) makeJoints(self.dm, d.parts.filter(p => !p.destroyed));
      return [];
    },
    AxisRotate(self, axis) {
      const d = self.drag;
      if (!d || !d.moving) throw new Error('Dragger:AxisRotate: only while dragging');
      const a = enumName(axis) || 'X', parts = d.parts.filter(p => !p.destroyed), box = worldBox(parts);
      const c = [0, 1, 2].map(k => (box.lo[k] + box.hi[k]) / 2);
      const R = CF.fromOrientation(0, 0, 0, a === 'X' ? 90 : 0, a === 'Y' ? 90 : 0, a === 'Z' ? 90 : 0);
      const about = CF.fromOrientation(c[0], c[1], c[2], 0, 0, 0).mul(R).mul(CF.fromOrientation(-c[0], -c[1], -c[2], 0, 0, 0));
      for (const p of parts) self.dm.set(p, 'CFrame', about.mul(p.props.CFrame));
      return [];
    },
  },
});
// Where a drag's ray lands: the first part it hits past the dragged ones, else the ground plane Y = 0 ({ p, n }).
function dragHit(dm, ray, parts) {
  const o = ray.origin, dir = ray.direction, r = dm.raycast(o, dir, { filter: parts, include: false });
  if (r.length) return { p: [r[1].x, r[1].y, r[1].z], n: [r[2].x, r[2].y, r[2].z] };
  if (!(Math.abs(dir.y) > 1e-9)) return null;
  const t = -o.y / dir.y;
  return t > 0 ? { p: [o.x + dir.x * t, 0, o.z + dir.z * t], n: [0, 1, 0] } : null;
}
// Move a drag's parts so the grabbed part's box rests on the surface at the hit point, by grid steps, then lift them
// along the surface's normal until they overlap nothing.
function dragTo(dm, d, hit) {
  const parts = d.parts.filter(p => !p.destroyed), box = worldBox([d.part]), n = hit.n;
  const half = [0, 1, 2].map(k => (box.hi[k] - box.lo[k]) / 2), mid = [0, 1, 2].map(k => (box.lo[k] + box.hi[k]) / 2);
  const along = Math.abs(n[0]) * half[0] + Math.abs(n[1]) * half[1] + Math.abs(n[2]) * half[2];
  const target = [0, 1, 2].map(k => hit.p[k] + n[k] * along);
  const snap = (v, k) => Math.abs(n[k]) > 0.999 ? v : Math.round(v / DRAG_GRID) * DRAG_GRID;
  const move = [0, 1, 2].map(k => snap(target[k], k) - mid[k]);
  const shift = (dv) => { for (const p of parts) { const cf = p.props.CFrame; dm.set(p, 'CFrame', cf.withPosition(cf.x + dv[0], cf.y + dv[1], cf.z + dv[2])); } };
  shift(move);
  const blocked = () => parts.some(p => dm.overlap('part', p, null, { filter: parts, include: false }).length > 0);
  for (let i = 0; i < 64 && blocked(); i++) shift(n.map(v => v * DRAG_GRID));
}
// PathfindingModifier (a part's child: its volume a region with Label, priced by the path's Costs; PassThrough: the
// part no obstacle) and PathfindingLink (a way between two attachments for a path, Label priced by Costs). The
// solver is web/pathfinding.js. UNSURE: the defaults (Roblox's pages list the properties only).
defineClass('PathfindingModifier', 'Instance', { props: { Label: ['string', ''], PassThrough: ['bool', false] } });
defineClass('PathfindingLink', 'Instance', { props: { Attachment0: ['Instance', null], Attachment1: ['Instance', null], IsBidirectional: ['bool', true], Label: ['string', ''] } });
defineClass('Path', 'Instance', {
  creatable: false,
  props: { Status: ['Enum.PathStatus', 'NoPath'] }, // (OURS: before ComputeAsync)
  methods: {
    ComputeAsync(self, start, finish) { computeInto(self, start, finish); return self.dm.defer(self, []); }, // (computed at once; yields a frame, as Roblox's does)
    // GetWaypoints' engine half: position, action name, label, for each waypoint in turn.
    __studioWaypoints(self) { return [self.waypoints.flatMap(w => [new V3(...w.pos), w.action, w.label])]; },
    CheckOcclusionAsync(self, start) {
      const n = self.waypoints.length;
      if (typeof start !== 'number' || start < 0 || start > n) throw new Error('Start index out of range');
      return self.dm.defer(self, [occlusion(navOf(self.dm, isA, self.agent), self.waypoints, Math.max(1, Math.floor(start)))]);
    },
  },
  events: ['Blocked', 'Unblocked'],
});
/** Each frame: computed paths that scripts listen to are checked twice a second; Blocked(index) when one becomes
 *  blocked, Unblocked(index) when it clears (OURS: the interval). */
export function checkPaths(dm, t) {
  if (!dm.paths || !dm.paths.size || (dm.pathsAt !== undefined && t - dm.pathsAt < 0.5)) return;
  dm.pathsAt = t;
  let nav = null;
  for (const p of dm.paths) {
    if (p.destroyed) { dm.paths.delete(p); continue; }
    const conns = dm.connsOf.get(p), listened = conns && ((conns.get('Blocked') || new Set()).size || (conns.get('Unblocked') || new Set()).size);
    if (!listened || p.props.Status !== 'Success' || p.waypoints.length < 2) continue;
    const i = occlusion(nav || (nav = navOf(dm, isA, p.agent)), p.waypoints, 1);
    if (i > 0 && p.blocked !== i) { p.blocked = i; dm.fire(p, 'Blocked', [i]); }
    else if (i < 0 && p.blocked) { const was = p.blocked; p.blocked = false; dm.fire(p, 'Unblocked', [was]); }
  }
}
// Keyframe animation (create.roblox.com/docs/animation): the data, Animator and
// AnimationTrack. The sampling and blending are in animation.js; the renderer
// applies the result to rigs (runtime/rigs.js, runtime/character.js).
defineClass('AnimationClip', 'Instance', { creatable: false, props: { Loop: ['bool', true], Priority: ['Enum.AnimationPriority', 'Action'], Length: ['number', 0] } }); // UNSURE: Loop and Priority defaults as remembered; Length: worked out when read (its last Keyframe's Time)
defineClass('KeyframeSequence', 'AnimationClip', {
  methods: {
    AddKeyframe(self, kf) { if (kf instanceof Instance) self.dm.setParent(kf, self); return []; },
    RemoveKeyframe(self, kf) { if (kf instanceof Instance && kf.parent === self) self.dm.setParent(kf, null); return []; },
    GetKeyframes(self) { return [self.children.filter(c => c.ClassName === 'Keyframe')]; },
  },
});
defineClass('Keyframe', 'Instance', {
  props: { Time: ['number', 0] },
  methods: {
    AddPose(self, p) { if (p instanceof Instance) self.dm.setParent(p, self); return []; },
    RemovePose(self, p) { if (p instanceof Instance && p.parent === self) self.dm.setParent(p, null); return []; },
    GetPoses(self) { return [self.children.filter(c => c.ClassName === 'Pose')]; },
    AddMarker(self, m) { if (m instanceof Instance) self.dm.setParent(m, self); return []; },
    RemoveMarker(self, m) { if (m instanceof Instance && m.parent === self) self.dm.setParent(m, null); return []; },
    GetMarkers(self) { return [self.children.filter(c => c.ClassName === 'KeyframeMarker')]; },
  },
});
defineClass('KeyframeMarker', 'Instance', { props: { Value: ['string', ''] } });
defineClass('PoseBase', 'Instance', { creatable: false, props: { EasingStyle: ['Enum.PoseEasingStyle', 'Linear'], EasingDirection: ['Enum.PoseEasingDirection', 'In'], Weight: ['number', 1] } });
defineClass('TouchTransmitter', 'Instance', { creatable: false }); // (made by connecting Touched or TouchEnded: DataModel.connect)
// NumberPose (classes/NumberPose.yaml): a FACS control's value in a Keyframe, by its name. (Played: OURS, not yet:
// FaceControls isn't modelled.)
defineClass('NumberPose', 'PoseBase', { props: { Value: ['number', 0] } });
defineClass('Pose', 'PoseBase', {
  props: { CFrame: ['CFrame', null] },
  methods: {
    AddSubPose(self, p) { if (p instanceof Instance) self.dm.setParent(p, self); return []; },
    RemoveSubPose(self, p) { if (p instanceof Instance && p.parent === self) self.dm.setParent(p, null); return []; },
    GetSubPoses(self) { return [self.children.filter(c => c.ClassName === 'Pose')]; },
  },
});
defineClass('Animation', 'Instance', { props: { AnimationId: ['string', ''] } });
// Roblox registers a sequence as a temporary id (for testing in Studio); here
// that is the way to play one, as is "studio://" plus its full name
// ("studio://ServerStorage.RBX_ANIMSAVES.Rig.Wave"). UNSURE: the id's form.
// Animation curves (web/curves.js samples them; classes/FloatCurve.yaml and the rest). A curve's keys live on the instance
// (inst.curveKeys: { t, v, mode, lt, rt }; place files keep them; Clone copies them); the key datatypes
// (FloatCurveKey, RotationCurveKey, ValueCurveKey) are written in Luau, and InsertKey, GetKeyAtIndex, GetKeys, SetKeys and
// InsertKeyValue there too (luau/lib_callbacks.h), over __CurveKeyAt, __CurveInsert and __CurveSet below.
// - FloatCurve, RotationCurve, ValueCurve: Length; GetKeyIndicesAtTime; GetValueAtTime (nil when empty; a rotation
//   curve's identity); RemoveKeyAtIndex(start, count = 1) gives how many went. A ValueCurve's keys all hold one type
//   ("attempting to insert a key whose value type differs ... produces an error"); ValueType names it ("Nil" when empty).
// - Vector3Curve and EulerRotationCurve: X(), Y(), Z() are their first FloatCurve children of those names, made when
//   missing; GetValueAtTime / GetAnglesAtTime sample all three (nil for an empty or missing one; OURS: a missing one is
//   not made by sampling); GetRotationAtTime composes them in RotationOrder (empty ones as 0; angles in radians, UNSURE).
// - CompositeValueCurve: GetComponentCurves (the type's named FloatCurves, made when missing), GetValueAtTime (missing
//   ones as 0).
// - MarkerCurve: markers in time order (64 printable characters at most); InsertMarkerAtTime replaces one at the same time.
const CURVE_DATA = { FloatCurve: 'Float', RotationCurve: 'Rotation', ValueCurve: 'Value' };
export const curveKeysOf = inst => inst.curveKeys || (inst.curveKeys = []);
const curveTime = (t, m) => { if (typeof t !== 'number' || !Number.isFinite(t)) throw new Error(`${m}: time must be a number`); return t; };
function curveKey(self, t, v, mode, lt, rt, m) {
  const kind = CURVE_DATA[self.ClassName];
  curveTime(t, m);
  if (kind === 'Float' && typeof v !== 'number') throw new Error(`${m}: a FloatCurveKey's value must be a number`);
  if (kind === 'Rotation' && !(v instanceof CF)) throw new Error(`${m}: a RotationCurveKey's value must be a CFrame`);
  const md = enumName(mode);
  return { t, v, mode: MODES.includes(md) ? md : kind === 'Value' ? 'Constant' : 'Cubic', lt: typeof lt === 'number' ? lt : null, rt: typeof rt === 'number' ? rt : null };
}
const valueTypeOf = v => { const t = attributeType(v); return t === 'bool' ? 'boolean' : t && t.startsWith('Enum.') ? 'EnumItem' : t || (v == null ? 'Nil' : typeof v); };
function checkValueKey(self, key, m) {
  const keys = curveKeysOf(self);
  if (key.v == null) throw new Error(`${m}: a ValueCurveKey needs a value`);
  const others = keys.filter(k => k.t !== key.t);
  if (others.length && valueTypeOf(others[0].v) !== valueTypeOf(key.v)) throw new Error(`${m}: this curve holds ${valueTypeOf(others[0].v)} values, not ${valueTypeOf(key.v)}`);
}
function removeKeys(list, start, count) {
  const i = Math.trunc(+start), n = count == null ? 1 : Math.trunc(+count);
  if (!(i >= 1) || !(n >= 0)) return 0;
  return list.splice(i - 1, n).length;
}
const keyCurveMethods = {
  GetKeyIndicesAtTime(self, t) { return [keyIndicesAt(curveKeysOf(self), curveTime(t, 'GetKeyIndicesAtTime'))]; },
  RemoveKeyAtIndex(self, start, count) { return [removeKeys(curveKeysOf(self), start, count)]; },
  // (the Luau key methods' engine side)
  __CurveKeyAt(self, i) {
    const k = curveKeysOf(self)[Math.trunc(+i) - 1];
    if (!k || i !== Math.trunc(i)) throw new Error(`GetKeyAtIndex: index ${i} is out of range`);
    return [k.t, k.v, k.mode, k.lt, k.rt];
  },
  __CurveInsert(self, t, v, mode, lt, rt) {
    const key = curveKey(self, t, v, mode, lt, rt, 'InsertKey');
    if (self.ClassName === 'ValueCurve') checkValueKey(self, key, 'InsertKey');
    const [added, at] = insertKey(curveKeysOf(self), key);
    return [added, at];
  },
  __CurveSet(self, list) {
    const keys = sortedKeys((list instanceof LuaTable ? list.entries.map(([, v]) => v) : list).map(e => { const a = e instanceof LuaTable ? e.entries.map(([, v]) => v) : e; return curveKey(self, a[0], a[1], a[2], a[3], a[4], 'SetKeys'); }));
    if (self.ClassName === 'ValueCurve' && keys.some(k => valueTypeOf(k.v) !== valueTypeOf(keys[0].v))) throw new Error('SetKeys: a ValueCurve\'s keys must all hold one type');
    self.curveKeys = keys;
    return [keys.length];
  },
};
defineClass('FloatCurve', 'Instance', { props: { Length: ['number', 0] }, methods: { ...keyCurveMethods, GetValueAtTime(self, t) { return [floatAt(curveKeysOf(self), curveTime(t, 'GetValueAtTime'))]; }, InsertKey() { return []; }, GetKeyAtIndex() { return []; }, GetKeys() { return []; }, SetKeys() { return []; } } });
defineClass('RotationCurve', 'Instance', { props: { Length: ['number', 0] }, methods: { ...keyCurveMethods, GetValueAtTime(self, t) { return [rotationAt(curveKeysOf(self), curveTime(t, 'GetValueAtTime'))]; }, InsertKey() { return []; }, GetKeyAtIndex() { return []; }, GetKeys() { return []; }, SetKeys() { return []; } } });
defineClass('ValueCurve', 'Instance', { props: { Length: ['number', 0], ValueType: ['string', 'Nil'] }, methods: { ...keyCurveMethods, GetValueAtTime(self, t) { return [valueAt(curveKeysOf(self), curveTime(t, 'GetValueAtTime'))]; }, InsertKey() { return []; }, InsertKeyValue() { return []; }, GetKeyAtIndex() { return []; }, GetKeys() { return []; }, SetKeys() { return []; } } });
// A named FloatCurve child (the first), made when missing.
function channel(self, name, make = true) {
  let c = self.children.find(x => x.ClassName === 'FloatCurve' && x.props.Name === name);
  if (!c && make) { c = new Instance(self.dm, 'FloatCurve'); c.props.Name = name; self.dm.setParent(c, self); }
  return c || null;
}
const sampleChannel = (self, name, t) => { const c = channel(self, name, false); return c ? floatAt(curveKeysOf(c), t) : null; };
const xyzMethods = { X(self) { return [channel(self, 'X')]; }, Y(self) { return [channel(self, 'Y')]; }, Z(self) { return [channel(self, 'Z')]; } };
defineClass('Vector3Curve', 'Instance', { methods: { ...xyzMethods, GetValueAtTime(self, t) { curveTime(t, 'GetValueAtTime'); return [['X', 'Y', 'Z'].map(n => sampleChannel(self, n, t))]; } } });
defineClass('EulerRotationCurve', 'Instance', {
  props: { RotationOrder: ['Enum.RotationOrder', 'XYZ'] },
  methods: {
    ...xyzMethods,
    GetAnglesAtTime(self, t) { curveTime(t, 'GetAnglesAtTime'); return [['X', 'Y', 'Z'].map(n => sampleChannel(self, n, t))]; },
    GetRotationAtTime(self, t) { curveTime(t, 'GetRotationAtTime'); const [x, y, z] = ['X', 'Y', 'Z'].map(n => sampleChannel(self, n, t) ?? 0); return [eulerCF(x, y, z, enumName(self.props.RotationOrder))]; },
  },
});
const COMPOSITE = { ColorRGB: ['R', 'G', 'B'], ColorHSV: ['H', 'S', 'V'], NumberRange: ['Min', 'Max'], Rect: ['MinX', 'MaxX', 'MinY', 'MaxY'], UDim: ['Scale', 'Offset'], UDim2: ['ScaleX', 'OffsetX', 'ScaleY', 'OffsetY'], Vector2: ['X', 'Y'], Vector3: ['X', 'Y', 'Z'] };
function compositeValue(type, v) {
  if (type === 'ColorRGB') return new C3(v[0], v[1], v[2]);
  if (type === 'ColorHSV') { const [h, s, val] = v, i = Math.floor(((h % 1) + 1) % 1 * 6), f = ((h % 1) + 1) % 1 * 6 - i, p = val * (1 - s), q = val * (1 - f * s), u = val * (1 - (1 - f) * s); const [r, g, b] = [[val, u, p], [q, val, p], [p, val, u], [p, q, val], [u, p, val], [val, p, q]][i % 6]; return new C3(r, g, b); }
  if (type === 'NumberRange') return new NumberRange(Math.min(v[0], v[1]), Math.max(v[0], v[1]));
  if (type === 'Rect') return new Rect(v[0], v[2], v[1], v[3]);
  if (type === 'UDim') return new UDim(v[0], v[1]);
  if (type === 'UDim2') return new UDim2(v[0], v[1], v[2], v[3]);
  if (type === 'Vector2') return new V2(v[0], v[1]);
  return new V3(v[0], v[1], v[2]);
}
defineClass('CompositeValueCurve', 'Instance', {
  props: { CurveType: ['Enum.CompositeValueCurveType', 'Vector3'] },
  methods: {
    GetComponentCurves(self) { return [COMPOSITE[enumName(self.props.CurveType)].map(n => channel(self, n))]; },
    GetValueAtTime(self, t) { curveTime(t, 'GetValueAtTime'); const type = enumName(self.props.CurveType); return [compositeValue(type, COMPOSITE[type].map(n => sampleChannel(self, n, t) ?? 0))]; },
  },
});
export const markersOf = inst => inst.markers || (inst.markers = []);
const markerTable = m => new LuaTable([['Time', m.t], ['Value', m.value]]);
defineClass('MarkerCurve', 'Instance', {
  props: { Length: ['number', 0] },
  methods: {
    GetMarkers(self) { return [markersOf(self).map(markerTable)]; },
    GetMarkerAtIndex(self, i) { const m = markersOf(self)[Math.trunc(+i) - 1]; if (!m) throw new Error(`GetMarkerAtIndex: index ${i} is out of range`); return [markerTable(m)]; },
    InsertMarkerAtTime(self, t, marker) {
      curveTime(t, 'InsertMarkerAtTime');
      const v = String(marker ?? '');
      if (v.length > 64 || /[^\x20-\x7e]/.test(v)) throw new Error('InsertMarkerAtTime: a marker is at most 64 printable characters');
      const [added, at] = insertKey(markersOf(self), { t, value: v });
      return [[added, at]];
    },
    RemoveMarkerAtIndex(self, start, count) { return [removeKeys(markersOf(self), start, count)]; },
  },
});
// CurveAnimation (classes/CurveAnimation.yaml): an AnimationClip of curves: a Folder per joint (nested as the rig's joints
// are), each with a Position Vector3Curve and a Rotation EulerRotationCurve or RotationCurve; MarkerCurves for markers.
// Played by an Animator (web/animation.js compileCurveAnimation) once registered (AnimationClipProvider, below) or named
// by a studio:// id. OURS: FaceControls channels aren't animated.
defineClass('CurveAnimation', 'AnimationClip', {});
// AnimationClipProvider (classes/AnimationClipProvider.yaml): RegisterAnimationClip(clip) gives a temporary id an
// Animation can play; RegisterActiveAnimationClip the same (OURS: a track reads the clip when it's loaded, so later edits
// show from the next LoadAnimation); GetAnimationClipAsync(id) a copy of the clip an id names.
defineClass('AnimationClipProvider', 'Instance', {
  creatable: false, service: true,
  methods: {
    RegisterAnimationClip(self, clip) { return [self.dm.registerSequence(clip, true)]; },
    RegisterActiveAnimationClip(self, clip) { return [self.dm.registerSequence(clip, true)]; },
    GetAnimationClipAsync(self, id) {
      const c = self.dm.sequenceOf(String(id ?? ''));
      if (!c) throw new Error(`GetAnimationClipAsync: no animation found for ${id}`);
      return self.dm.defer(self, [self.dm.clone(c)]);
    },
    // AnimatedImage content's clips (web/animatedimage.js; loaded by runtime/animatedimages.js through
    // dm.hooks.loadAnimatedImage): their names, a clip's frames ({ FrameName, Duration }), the frame showing at a time, and
    // clips added for this session (AddAnimatedImageClipAsync: "isn't saved or replicated"). OURS: an error when the
    // content can't be loaded or has no such clip (UNSURE: Roblox's wording). GetAnimatedImageClipsChangedSignal(content):
    // fires with the clip names when the content finishes loading and when AddAnimatedImageClipAsync makes or overrides one.
    GetAnimatedImageClipsChangedSignal(self, content) { return [new SignalRef(self, 'AnimatedImageClipsChanged:' + animatedUri(content))]; },
    GetAnimatedImageClipsAsync(self, content) { return self.dm.async(self, animatedImageOf(self.dm, content).then(r => [[...r.clips.keys()]])); },
    GetAnimatedImageClipFramesAsync(self, content, name) { knownClip(self.dm, content, name); return self.dm.async(self, animatedImageOf(self.dm, content).then(r => [clipOf(r, name).map(f => new LuaTable([['FrameName', f.FrameName], ['Duration', f.Duration]]))])); },
    GetAnimatedImageFrameIndexAtTimeAsync(self, content, name, t) { knownClip(self.dm, content, name); return self.dm.async(self, animatedImageOf(self.dm, content).then(r => { const c = clipOf(r, name); return [frameAt(c, Math.max(0, Math.min(+t || 0, clipLength(c) - 1e-9)))]; })); },
    AddAnimatedImageClipAsync(self, content, name, frames) {
      const list = (frames instanceof LuaTable ? frames.list() : []).map(f => { const m = f instanceof LuaTable ? new Map(f.entries) : new Map(); return { FrameName: String(m.get('FrameName') ?? ''), Duration: +m.get('Duration') || 0 }; });
      return self.dm.async(self, animatedImageOf(self.dm, content).then(r => {
        for (const f of list) if (!r.frames.some(x => x.name === f.FrameName)) throw new Error(`AddAnimatedImageClipAsync: no frame named ${f.FrameName}`);
        r.clips.set(String(name), list);
        clipsChanged(self.dm, animatedUri(content), r);
        return [];
      }));
    },
  },
});
// AnimatedImage content by its URI, loaded once (a record: { frames, clips }; runtime/animatedimages.js decodes it).
const animatedUri = content => content instanceof ContentV ? (content.kind === 'Uri' ? content.uri : '') : String(content || '');
function clipsChanged(dm, uri, r) { const acp = dm.services.AnimationClipProvider; if (acp) dm.fire(acp, 'AnimatedImageClipsChanged:' + uri, [[...r.clips.keys()]]); }
function animatedImageOf(dm, content) {
  const uri = animatedUri(content);
  if (!uri) return Promise.reject(new Error('AnimatedImage: no content'));
  const cache = dm.animatedImages || (dm.animatedImages = new Map());
  if (!cache.has(uri)) cache.set(uri, dm.hooks.loadAnimatedImage ? Promise.resolve(dm.hooks.loadAnimatedImage(uri)).then(r => { if (!r) throw new Error(`AnimatedImage: couldn't load ${uri}`); cache.set(uri, r); clipsChanged(dm, uri, r); return r; }) : Promise.reject(new Error('AnimatedImage: no loader here')));
  const v = cache.get(uri);
  return v instanceof Promise ? v : Promise.resolve(v);
}
// (content already loaded: an unknown clip errors at once, where a script's pcall sees it; a failed load gives nil, as
// the engine's other async methods do)
function knownClip(dm, content, name) { const uri = content instanceof ContentV && content.kind === 'Uri' ? content.uri : String(content || ''), r = dm.animatedImages && dm.animatedImages.get(uri); if (r && !(r instanceof Promise)) clipOf(r, name); }
function clipOf(r, name) { const c = r.clips.get(String(name)); if (!c) throw new Error(`AnimatedImage: no clip named ${name}`); return c; }
// AnimationPlayer (classes/AnimationPlayer.yaml): plays AnimationContent (AnimatedImage content: its parent ImageLabel
// shows the frame, runtime/gui.js) from the active clip (the "Clip" parameter, the first clip by default), at Speed
// (negative: backwards from the end), looping or, with Loop off, ending (Ended) at the end; Play, Pause (resume where it
// was), Stop (Stopped; the frame stays; Play starts over); TimePosition seeks; "CurrentFrame" (1-based) reads and seeks;
// AutoPlay starts it once the content has loaded; Enabled off holds it. IsPlaying is read only (UNSURE: the page doesn't
// say). DataModel.stepAnimationPlayers moves them each frame.
defineClass('AnimationPlayer', 'Instance', {
  props: { AnimationContent: ['Content', null], AutoPlay: ['bool', true], Enabled: ['bool', true], IsPlaying: ['bool', false], Loop: ['bool', true], Speed: ['number', 1], TimePosition: ['number', 0] },
  methods: {
    Play(self) { playerAnim(self).playing = true; return []; },
    Pause(self) { const a = playerAnim(self); if (self.props.IsPlaying || a.playing) { a.playing = false; a.paused = true; self.dm.playerState(self, false); } return []; },
    Stop(self) { const a = playerAnim(self); const was = self.props.IsPlaying || a.paused || a.playing; a.playing = false; a.paused = false; a.stopped = true; self.dm.playerState(self, false); if (was) self.dm.fire(self, 'Stopped', []); return []; },
    GetParameter(self, name) {
      const a = playerAnim(self), r = a.record;
      if (name === 'Clip') return [a.clip ?? (r ? [...r.clips.keys()][0] ?? null : null)];
      if (name === 'CurrentFrame') return [a.frame || (r ? 1 : 0)];
      return [null];
    },
    SetParameter(self, name, value) {
      const a = playerAnim(self);
      if (name === 'Clip') { a.clip = value == null ? null : String(value); a.frame = 0; }
      else if (name === 'CurrentFrame') { if (value != null && a.record) { const c = activeClip(a); if (c) self.dm.set(self, 'TimePosition', frameStart(c, Math.max(1, Math.min(c.length, Math.floor(+value) || 1)))); } }
      else throw new Error(`SetParameter: no parameter named ${name}`);
      return [];
    },
  },
  events: ['Ended', 'Stopped'],
});
function playerAnim(p) { return p.anim || (p.anim = { playing: false, paused: false, stopped: false, clip: null, frame: 0, record: null, loading: null, autoplayed: false }); }
function activeClip(a) { const r = a.record; if (!r) return null; return (a.clip != null ? r.clips.get(a.clip) : null) || (a.clip == null ? r.clips.values().next().value : null) || null; }
defineClass('KeyframeSequenceProvider', 'Instance', {
  creatable: false, service: true,
  methods: {
    RegisterKeyframeSequence(self, ks) { return [self.dm.registerSequence(ks)]; },
    RegisterActiveKeyframeSequence(self, ks) { return [self.dm.registerSequence(ks)]; },
    // GetKeyframeSequenceAsync(assetId): a new KeyframeSequence, a copy of the one the id names (registered, or studio://
    // and a full name: dm.sequenceOf); one it can't find is an error ("wrapped in a pcall"). OURS: Roblox's own ids
    // aren't fetched.
    GetKeyframeSequenceAsync(self, id) {
      const ks = self.dm.sequenceOf(String(id ?? ''));
      if (!ks) throw new Error(`GetKeyframeSequenceAsync: no animation found for ${id}`);
      return self.dm.defer(self, [self.dm.clone(ks)]);
    },
    // GetAnimationsAsync(userId): an InventoryPages of the user's animations: none, with no account here (OURS).
    GetAnimationsAsync(self) { return self.dm.defer(self, [standardPages(self.dm, [], 50, 'InventoryPages')]); },
  },
});
// PreferLodEnabled / EvaluationThrottled: Roblox may evaluate a far character's animation less often; this engine
// evaluates every Animator every frame, so nothing is throttled (EvaluationThrottled stays false).
defineClass('Animator', 'Instance', {
  props: { PreferLodEnabled: ['bool', true], EvaluationThrottled: ['bool', false] },
  methods: {
    LoadAnimation(self, anim) { const tr = self.dm.loadAnimation(self, anim); (self.loaded || (self.loaded = [])).push(tr); return [tr]; },
    GetPlayingAnimationTracks(self) { return [(self.tracks || []).filter(t => t.playing)]; },
    // GetTrackByAnimationId: the first track this Animator loaded from that id ("does not create"), else nil.
    GetTrackByAnimationId(self, id) { return [(self.loaded || []).find(t => !t.destroyed && t.props.Animation && t.props.Animation.props.AnimationId === String(id)) || null]; },
    ApplyJointVelocities() { return []; }, // (OURS: the parts' velocities come from physics here)
    StepAnimations(self, dt) { self.dm.stepAnimator(self, +dt || 0); return []; },
  },
  events: ['AnimationPlayed'],
});
// AnimationController (classes/AnimationController.yaml): an Animator's parent "in place of a Humanoid" for any model;
// its Animator's tracks set the model's Motor6D Transforms (DataModel.poseModel), so the parts move. LoadAnimation
// (deprecated) loads on its Animator, made when missing, as Humanoid's does.
defineClass('AnimationController', 'Instance', {
  methods: {
    LoadAnimation(self, anim) { return [self.dm.loadAnimation(self.dm.animatorOf(self), anim)]; },
    GetPlayingAnimationTracks(self) { const a = self.children.find(c => c.ClassName === 'Animator'); return [a ? (a.tracks || []).filter(t => t.playing) : []]; },
  },
  events: ['AnimationPlayed'],
});
defineClass('AnimationTrack', 'Instance', {
  creatable: false,
  props: {
    Animation: ['Instance', null], IsPlaying: ['bool', false], Length: ['number', 0], Looped: ['bool', false], Priority: ['Enum.AnimationPriority', 'Action'],
    Speed: ['number', 1], TimePosition: ['number', 0], WeightCurrent: ['number', 0], WeightTarget: ['number', 0],
  },
  methods: {
    // Animation-graph parameters (classes/AnimationTrack.yaml): SetParameter keeps a value by key (a NaN or infinite number
    // becomes 0, with a warning), GetParameter reads it back (nil if never set), GetParameterDefaults is the graph's
    // defaults: an empty table here, as no Animation is an animation graph (OURS: graphs aren't played yet).
    SetParameter(self, key, value) {
      let v = value;
      if (typeof v === 'number' && !Number.isFinite(v)) { v = 0; const m = `AnimationTrack:SetParameter: ${key} is not a finite number; set to 0`; if (self.dm.output) self.dm.output(m, 1); else console.warn(m); }
      (self.params = self.params || new Map()).set(String(key), v); return [];
    },
    GetParameter(self, key) { return [self.params && self.params.has(String(key)) ? self.params.get(String(key)) : null]; },
    GetParameterDefaults() { return [new LuaTable([])]; },
    Play(self, fade = 0.1, weight = 1, speed = 1) { self.dm.playTrack(self, fade ?? 0.1, weight ?? 1, speed ?? 1); return []; },
    Stop(self, fade = 0.1) { self.dm.stopTrack(self, fade ?? 0.1); return []; },
    AdjustSpeed(self, speed = 1) { self.props.Speed = +(speed ?? 1); return []; },
    // GetMarkerReachedSignal(name): fires with a KeyframeMarker's Value each time the track passes a keyframe holding a
    // marker of that name (web/animation.js stepTracks).
    GetMarkerReachedSignal(self, name) { return [new SignalRef(self, 'MarkerReached:' + String(name))]; },
    AdjustWeight(self, weight = 1, fade = 0.1) { self.fadeFrom = self.weight; self.target = Math.max(0, +(weight ?? 1)); self.fade = Math.max(0, +(fade ?? 0.1)); self.props.WeightTarget = self.target; return []; },
    GetTimeOfKeyframe(self, name) { const k = self.seq && self.seq.names.find(n => n.name === name); if (!k) throw new Error(`Could not find a keyframe by that name!`); return [k.t]; },
  },
  events: ['DidLoop', 'Ended', 'KeyframeReached', 'Stopped'],
});
// Value objects: Changed fires with the new value (not the property name), as in Roblox.
defineClass('ValueBase', 'Instance', { creatable: false });
defineClass('BoolValue', 'ValueBase', { props: { Value: ['bool', false] } });
defineClass('NumberValue', 'ValueBase', { props: { Value: ['number', 0] } });
defineClass('IntValue', 'ValueBase', { props: { Value: ['number', 0] } });
// IntConstrainedValue / DoubleConstrainedValue (deprecated): a Value that "can never be less than MinValue and can never
// be more than MaxValue" (DataModel.set clamps it, and again when either bound moves); ConstrainedValue is the Value's
// old name. Defaults: the API dump's (0 to 10, and 0 to 1). OURS: an IntConstrainedValue's Value isn't rounded (nor is IntValue's).
defineClass('IntConstrainedValue', 'ValueBase', { props: { Value: ['number', 0], MinValue: ['number', 0], MaxValue: ['number', 10] }, aliases: { ConstrainedValue: 'Value', value: 'Value' } });
defineClass('DoubleConstrainedValue', 'ValueBase', { props: { Value: ['number', 0], MinValue: ['number', 0], MaxValue: ['number', 1] }, aliases: { ConstrainedValue: 'Value', value: 'Value' } });
// Message and Hint (deprecated, still shown): a Message "fills the entire screen with a semi-transparent ... background,
// with centered text"; a Hint is "a small ... bar at the very top of the screen with text". runtime/messages.js draws them.
defineClass('Message', 'Instance', { props: { Text: ['string', ''] } });
defineClass('Hint', 'Message', {});
// CharacterMesh (an R6 body part's mesh and textures): kept, OURS: not drawn (its MeshId is a Roblox asset).
defineClass('CharacterMesh', 'Instance', { props: { BaseTextureId: ['number', 0], BodyPart: ['Enum.BodyPart', 'Head'], MeshId: ['number', 0], OverlayTextureId: ['number', 0] } });
defineClass('StringValue', 'ValueBase', { props: { Value: ['string', ''] } });
defineClass('ObjectValue', 'ValueBase', { props: { Value: ['Instance', null] } });
defineClass('Vector3Value', 'ValueBase', { props: { Value: ['Vector3', [0, 0, 0]] } });
defineClass('CFrameValue', 'ValueBase', { props: { Value: ['CFrame'] } });
defineClass('Color3Value', 'ValueBase', { props: { Value: ['Color3', [0, 0, 0]] } });
defineClass('BrickColorValue', 'ValueBase', { props: { Value: ['BrickColor', 194] } });
defineClass('BinaryStringValue', 'ValueBase'); // (its BinaryString Value isn't scriptable: only Changed)
defineClass('RayValue', 'ValueBase', { props: { Value: ['Ray'] } });
// Configuration: a folder for a model's settings (Value objects), nothing more.
defineClass('Configuration', 'Instance');
// Events between scripts (classes/BindableEvent.yaml, BindableFunction.yaml, RemoteEvent.yaml, RemoteFunction.yaml,
// UnreliableRemoteEvent.yaml; the guides scripting/events/bindable and remote; mashup-research/ROBLOX_EVENTS_2026-11-28.md).
// One process plays the server and the one client: FireServer(...) reaches OnServerEvent(LocalPlayer, ...);
// FireClient(LocalPlayer, ...) and FireAllClients(...) reach OnClientEvent(...). Arguments are copied ("Tables passed
// as arguments ... are copied": a table comes back new, without its metatable, non-string keys as strings; functions
// arrive nil). A RemoteEvent fired with nothing connected keeps the message until a handler connects ("Roblox queues it
// and delivers it, in order, as soon as a handler connects"); an UnreliableRemoteEvent's is dropped ("discards the
// message immediately"). On the way to the client an Instance under ServerStorage or ServerScriptService arrives nil
// ("passes nil instead of the value"). Invoke, InvokeServer and InvokeClient, and the callbacks they call, are written in
// Luau (luau/lib_callbacks.h). OURS: nothing checks which side calls (FireServer from a Script works).
const serverOnly = i => { for (let a = i; a; a = a.parent) if (a.ClassName === 'ServerStorage' || a.ClassName === 'ServerScriptService') return true; return false; };
const toClient = v => v instanceof Instance ? (serverOnly(v) ? null : v) : v instanceof LuaTable ? new LuaTable(v.entries.map(([k, x]) => [k, toClient(x)])) : v;
function remoteFire(inst, ev, args) {
  const dm = inst.dm;
  if (dm.connsOf.get(inst)?.get(ev)?.size) return dm.fire(inst, ev, args);
  if (inst.ClassName === 'UnreliableRemoteEvent') return;
  const q = inst.queued || (inst.queued = {});
  (q[ev] || (q[ev] = [])).push(args);
}
const localPlayer = dm => dm.service('Players').props.LocalPlayer;
// Sound (classes/Sound.yaml, SoundService.yaml, SoundGroup.yaml; Enum.RollOffMode; mashup-research/ROBLOX_SOUND_2026-11-29.md).
// The DataModel keeps each sound's clock: Play "sets TimePosition to the last value set by a script (or 0 if it has not
// been set), then sets Playing to true"; Pause keeps TimePosition, Resume goes on from it, Stop sets it to 0; while
// playing, TimePosition "increases at a rate of PlaybackSpeed per second" (dm.stepClock), within PlaybackRegion when
// PlaybackRegionsEnabled; at the end it stops and fires Ended, unless Looped (DidLoop(soundId, times), from LoopRegion).
// Setting Playing false or true pauses or goes on without events. A sound plays only once loaded (runtime/soundplayer.js
// fetches SoundId, a file or URL; Roblox's own ids aren't fetched, so they never load) and only in the DataModel; a
// destroyed one stops without Stopped. PlayOnRemove: removed from the game, a copy plays once. Volume 0 to 10, times
// its SoundGroup's. Under a BasePart or Attachment it is heard from there (soundGain below). IsPlaying / IsPaused:
// read-only views. OURS: TimePosition back to 0 after Ended. Not here: GetPlaybackState (undocumented).
export const SOUND_EVENTS = ['Played', 'Paused', 'Resumed', 'Stopped', 'Ended', 'Loaded', 'DidLoop'];
defineClass('Sound', 'Instance', {
  props: {
    SoundId: ['string', ''], Volume: ['number', 0.5], PlaybackSpeed: ['number', 1], Looped: ['bool', false], Playing: ['bool', false], AcousticSimulationEnabled: ['bool', true],
    TimePosition: ['number', 0], TimeLength: ['number', 0], IsLoaded: ['bool', false], IsPlaying: ['bool', false], IsPaused: ['bool', true],
    PlayOnRemove: ['bool', false], RollOffMaxDistance: ['number', 10000], RollOffMinDistance: ['number', 10], RollOffMode: ['Enum.RollOffMode', 'Inverse'],
    SoundGroup: ['Instance', null], PlaybackRegion: ['NumberRange', '0 60000'], PlaybackRegionsEnabled: ['bool', false], LoopRegion: ['NumberRange', '0 60000'],
    PlaybackLoudness: ['number', 0],
  },
  methods: {
    Play(self) { const dm = self.dm; self.loops = 0; dm.soundState(self, true, self.startAt ?? 0); dm.fire(self, 'Played', [self.props.SoundId]); return []; },
    Pause(self) { self.dm.soundState(self, false); self.dm.fire(self, 'Paused', [self.props.SoundId]); return []; },
    Resume(self) { self.dm.soundState(self, true); self.dm.fire(self, 'Resumed', [self.props.SoundId]); return []; },
    Stop(self) { self.loops = 0; self.dm.soundState(self, false, 0); self.dm.fire(self, 'Stopped', [self.props.SoundId]); return []; },
  },
  events: SOUND_EVENTS,
});
defineClass('SoundGroup', 'Instance', { props: { Volume: ['number', 0.5] } });
// Sound effects (classes/SoundEffect.yaml and its subclasses; defaults: the API dump's): under a Sound or a SoundGroup,
// they shape what it plays, higher Priority first (runtime/soundplayer.js builds them as Web Audio nodes).
defineClass('SoundEffect', 'Instance', { creatable: false, props: { Enabled: ['bool', true], Priority: ['number', 0] } });
defineClass('ReverbSoundEffect', 'SoundEffect', { props: { DecayTime: ['number', 1.5], Density: ['number', 1], Diffusion: ['number', 1], DryLevel: ['number', -6], WetLevel: ['number', 0] } });
defineClass('EchoSoundEffect', 'SoundEffect', { props: { Delay: ['number', 1], DryLevel: ['number', 0], Feedback: ['number', 0.5], WetLevel: ['number', 0] } });
defineClass('EqualizerSoundEffect', 'SoundEffect', { props: { HighGain: ['number', 0], LowGain: ['number', -20], MidGain: ['number', -10] } });
defineClass('ChorusSoundEffect', 'SoundEffect', { props: { Depth: ['number', 0.15], Mix: ['number', 0.5], Rate: ['number', 0.5] } });
defineClass('CompressorSoundEffect', 'SoundEffect', { props: { Attack: ['number', 0.1], GainMakeup: ['number', 0], Ratio: ['number', 40], Release: ['number', 0.1], SideChain: ['Instance', null], Threshold: ['number', -40] } });
defineClass('DistortionSoundEffect', 'SoundEffect', { props: { Level: ['number', 0.75] } });
defineClass('FlangeSoundEffect', 'SoundEffect', { props: { Depth: ['number', 0.45], Mix: ['number', 0.85], Rate: ['number', 5] } });
defineClass('PitchShiftSoundEffect', 'SoundEffect', { props: { Octave: ['number', 1.25] } });
defineClass('TremoloSoundEffect', 'SoundEffect', { props: { Depth: ['number', 1], Duty: ['number', 0.5], Frequency: ['number', 5] } });
defineClass('SoundService', 'Instance', {
  creatable: false, service: true,
  // ListenerType, ListenerCFrame, ListenerObject: the listener SetListener sets and GetListener gives (one state;
  // runtime/soundplayer.js hears from it).
  // AcousticSimulationEnabled ("whether sound from AudioEmitters and AudioListeners should automatically implement ...
  // occlusion ..., diffraction ..., and reverberation") and the three it switches: kept (OURS: nothing simulates them).
  props: { RolloffScale: ['number', 1], DistanceFactor: ['number', 3.33], DopplerScale: ['number', 1], AmbientReverb: ['Enum.ReverbType', 'NoReverb'], RespectFilteringEnabled: ['bool', false],
    AcousticSimulationEnabled: ['bool', false], DiffractionEnabled: ['bool', true], OcclusionEnabled: ['bool', true], ReverbEnabled: ['bool', true],
    ListenerType: ['Enum.ListenerType', 'Camera'], ListenerCFrame: ['CFrame'], ListenerObject: ['Instance', null],
    DefaultListenerLocation: ['Enum.ListenerLocation', 'Default'], CharacterSoundsUseNewApi: ['Enum.RolloutState', 'Default'] },
  methods: {
    // "increases as the audio engine produces output", from an arbitrary start: the DataModel's clock here (OURS).
    GetMixerTime(self) { return [self.dm.mixerTime()]; },
    // "Plays a copy of a Sound locally": its Volume, TimePosition and PlaybackSpeed, heard once (not Looped).
    PlayLocalSound(self, sound) { if (sound instanceof Instance && sound.ClassName === 'Sound' && self.dm.hooks.sound) self.dm.hooks.sound.oneShot(sound); return []; },
    GetListener(self) { const t = enumName(self.props.ListenerType) || 'Camera'; return [enumItem('ListenerType', t), t === 'CFrame' ? self.props.ListenerCFrame : t === 'Camera' ? null : self.props.ListenerObject]; },
    SetListener(self, type, value) {
      const t = enumName(type) || 'Camera';
      self.dm.set(self, 'ListenerType', t);
      if (t === 'CFrame' && value instanceof CF) self.dm.set(self, 'ListenerCFrame', value);
      if (t === 'ObjectPosition' || t === 'ObjectCFrame') self.dm.set(self, 'ListenerObject', value instanceof Instance ? value : null);
      return [];
    },
  },
});
// The audio API (mashup-research/ROBLOX_AUDIO_API_2026-12-12.md; classes/Audio*.yaml, Wire.yaml; defaults: the API dump's).
// Audio instances are joined by Wires into a graph that runtime/audiograph.js plays through Web Audio. Each class has its
// pins (AUDIO_PINS: what Wire.SourceName and TargetName may name), GetConnectedWires(pin), GetInputPins, GetOutputPins
// and WiringChanged(connected, pin, wire, otherInstance). A Wire is Connected when its four properties are set, both
// pins exist and it closes no loop (DataModel.rewire; OURS: a destroyed endpoint counts as unset, and of two wires that
// would close a loop the one connected first stays). Effects pass their stream unchanged when Bypass is true.
// AudioPlayer keeps a clock like Sound's (DataModel.stepAudio): Play goes on "from wherever its TimePosition is", Stop
// leaves it where it is; PlaybackRegion and LoopRegion always apply; Looped on each wrap, Ended at the end (then OURS:
// TimePosition back to the region's start, so Play plays it again). Play(atTime) and Stop(atTime) wait for
// SoundService:GetMixerTime() to reach atTime (OURS: to the frame) and return an id that Cancel(id) can take back.
// Emitters and listeners: audibility from both ends' distance and angle curves (DataModel.audibility).
const AUDIO_PINS = {};
const WIRABLE = {
  GetConnectedWires(self, pin) { return [self.dm.wiresAt(self, String(pin))]; },
  GetInputPins(self) { return [AUDIO_PINS[self.ClassName][0].slice()]; },
  GetOutputPins(self) { return [AUDIO_PINS[self.ClassName][1].slice()]; },
};
export const audioPins = cls => AUDIO_PINS[cls] || null;
function defineAudio(name, { inputs = ['Input'], outputs = ['Output'], props = {}, methods = {}, events = [], effect = true } = {}) {
  AUDIO_PINS[name] = [inputs, outputs];
  defineClass(name, 'Instance', { props: effect ? { Bypass: ['bool', false], ...props } : props, methods: { ...WIRABLE, ...methods }, events: ['WiringChanged', ...events] });
}
defineClass('Wire', 'Instance', { props: { Connected: ['bool', false], SourceInstance: ['Instance', null], SourceName: ['string', 'Output'], TargetInstance: ['Instance', null], TargetName: ['string', 'Input'] } });
const audioCurve = (t, max) => { // a script's {[key] = volume} table -> sorted [key, volume] points (at most 400)
  if (t == null) return [];
  if (!(t instanceof LuaTable)) throw new Error('Unable to cast value to Dictionary');
  const pts = t.entries.filter(([k, v]) => typeof k === 'number' && typeof v === 'number' && k >= 0 && k <= max).map(([k, v]) => [k, Math.min(1, Math.max(0, v))]).sort((a, b) => a[0] - b[0]);
  if (pts.length > 400) throw new Error('Curves can contain at most 400 points');
  return pts;
};
const curveMethods = {
  GetDistanceAttenuation(self) { return [new LuaTable((self.distCurve || []).map(p => p.slice()))]; },
  SetDistanceAttenuation(self, t) { self.distCurve = audioCurve(t, Infinity); self.dm.notify(self, 'Attenuation'); return []; },
  GetAngleAttenuation(self) { return [new LuaTable((self.angleCurve || []).map(p => p.slice()))]; },
  SetAngleAttenuation(self, t) { self.angleCurve = audioCurve(t, 180); self.dm.notify(self, 'Attenuation'); return []; },
  GetWorldCFrame(self) { return [self.dm.audioCFrame(self) || new CF()]; },
};
const SPATIAL = { AudioInteractionGroup: ['string', ''], AcousticSimulationEnabled: ['bool', true], OcclusionEnabled: ['Enum.RolloutState', 'Default'], DiffractionEnabled: ['Enum.RolloutState', 'Default'], ReverbEnabled: ['Enum.RolloutState', 'Default'], PositionInstance: ['Instance', null] };
const interacting = (self, other) => [...self.dm.audioSets[other]].filter(i => !i.destroyed && self.dm.inGame(i) && i.props.AudioInteractionGroup === self.props.AudioInteractionGroup);
defineAudio('AudioPlayer', { inputs: [], effect: false,
  props: { Asset: ['string', ''], AutoLoad: ['bool', true], AutoPlay: ['bool', false], IsPlaying: ['bool', false], IsReady: ['bool', false], Looping: ['bool', false],
    LoopRegion: ['NumberRange', '0 60000'], PlaybackRegion: ['NumberRange', '0 60000'], PlaybackSpeed: ['number', 1], TimeLength: ['number', 0], TimePosition: ['number', 0], Volume: ['number', 1] },
  methods: {
    Play(self, at) { if (typeof at === 'number') return [self.dm.audioSchedule(self, 'play', at)]; self.dm.audioState(self, true); return []; },
    Stop(self, at) { if (typeof at === 'number') return [self.dm.audioSchedule(self, 'stop', at)]; self.dm.audioState(self, false); return []; },
    Cancel(self, id) { const q = self.dm.audioActions || [], i = q.findIndex(a => a.id === id && a.player === self); if (i < 0) return [false]; q.splice(i, 1); return [true]; },
    // GetWaveformAsync(timeRange, samples): the decoded Asset read ahead of playing, once it has loaded (waiting for a load
    // in progress; runtime/audiograph.js calls waveformReady); empty when it can't be read (waveform()).
    GetWaveformAsync(self, range, n) {
      if (!(range instanceof NumberRange)) throw new Error('GetWaveformAsync: timeRange must be a NumberRange');
      if (typeof n !== 'number') throw new Error('GetWaveformAsync: samples must be a number');
      if (self.buf || self.loadingId !== self.props.Asset || !self.props.Asset) return self.dm.defer(self, [waveform(self.buf, range, n)]);
      const ev = '__async' + (self.dm.nextAsync = (self.dm.nextAsync || 0) + 1);
      (self.waveWaiters || (self.waveWaiters = [])).push({ ev, range, n });
      return new Yield(self, ev);
    },
  },
  events: ['Ended', 'Looped'] });
defineAudio('AudioDeviceOutput', { outputs: [], effect: false, props: { Player: ['Instance', null] } });
// VideoPlayer and VideoDisplay (classes/VideoPlayer.yaml, VideoDisplay.yaml; the video API, joined by Wires as the audio
// API is). A VideoPlayer plays VideoContent: a URL as VideoFrame.Video takes (a path from the page, https, data: or blob:;
// a capture's temporary id), loaded by the page (dm.hooks.loadVideo, runtime/videoplayers.js); Roblox's ids aren't
// fetched (Failure). Its Output wired to a VideoDisplay is seen there; wired to the audio instances, its sound is heard
// through them (runtime/audiograph.js); not wired, it is neither. Play goes on from TimePosition, loading first when it
// hasn't (PlayFailed(status) and stopped if the load fails); Pause holds it; LoadAsync loads ahead and returns the
// AssetFetchStatus; Unload: not loaded and TimePosition 0 (OURS: stopped too). At the end: with Looping back to the
// start and DidLoop, else stopped and DidEnd (OURS: TimePosition back to 0, so Play plays it again, as AudioPlayer's).
// A new VideoContent is loaded again. PlaybackSpeed "ranges from 0 to 1", Volume "from 0 to 3" (both clamped when used).
// DataModel.stepVideo keeps its clock; the page's <video> follows it. IsLoaded, IsPlaying, Resolution and TimeLength are
// read only. Defaults: the page's ranges (OURS: PlaybackSpeed and Volume 1).
AUDIO_PINS.VideoPlayer = [[], ['Output']];
AUDIO_PINS.VideoDisplay = [['Input'], []]; // (OURS: only a VideoPlayer's Output connects to it)
const videoUri = c => c instanceof ContentV ? (c.kind === 'Uri' ? c.uri : '') : String(c || '');
function videoLoad(dm, v) { // a Promise of the AssetFetchStatus name
  const uri = videoUri(v.props.VideoContent);
  if (v.videoLoad && v.videoLoad.uri === uri) return v.videoLoad.p;
  dm.videoPlayers.add(v);
  const go = !uri || /^rbx/.test(uri) || !dm.hooks.loadVideo ? Promise.resolve(null) : Promise.resolve(dm.hooks.loadVideo(v, uri)).catch(() => null);
  const rec = { uri };
  rec.p = go.then(meta => {
    if (v.videoLoad !== rec || v.destroyed) return 'Failure'; // (its content changed, or it was unloaded, meanwhile)
    if (!meta) { rec.failed = true; return 'Failure'; }
    const P = v.props;
    P.TimeLength = +meta.duration || 0; P.Resolution = new V2(meta.width || 0, meta.height || 0); P.IsLoaded = true;
    for (const k of ['TimeLength', 'Resolution', 'IsLoaded']) dm.fire(v, 'Changed', [k]);
    return 'Success';
  });
  v.videoLoad = rec;
  return rec.p;
}
function videoPlaying(dm, v, on) {
  const P = v.props;
  if (P.IsPlaying !== on) { P.IsPlaying = on; dm.fire(v, 'Changed', ['IsPlaying']); }
  if (!on || P.IsLoaded) return;
  const rec = videoLoad(dm, v), uri = videoUri(P.VideoContent);
  rec.then(st => { if (st !== 'Success' && P.IsPlaying && videoUri(P.VideoContent) === uri) { videoPlaying(dm, v, false); dm.fire(v, 'PlayFailed', [enumItem('AssetFetchStatus', st)]); } });
}
function videoUnload(dm, v) {
  const P = v.props;
  v.videoLoad = null;
  if (P.IsLoaded) { P.IsLoaded = false; dm.fire(v, 'Changed', ['IsLoaded']); }
  if (P.TimePosition !== 0) { P.TimePosition = 0; dm.fire(v, 'Changed', ['TimePosition']); }
}
defineClass('VideoPlayer', 'Instance', {
  props: { VideoContent: ['Content', null], IsLoaded: ['bool', false], IsPlaying: ['bool', false], Looping: ['bool', false], PlaybackSpeed: ['number', 1], Resolution: ['Vector2', [0, 0]], TimeLength: ['number', 0], TimePosition: ['number', 0], Volume: ['number', 1] },
  methods: {
    ...WIRABLE,
    Play(self) { videoPlaying(self.dm, self, true); return []; },
    Pause(self) { videoPlaying(self.dm, self, false); return []; },
    Unload(self) { videoPlaying(self.dm, self, false); videoUnload(self.dm, self); return []; },
    LoadAsync(self) { return self.dm.async(self, videoLoad(self.dm, self).then(st => [enumItem('AssetFetchStatus', st)])); },
  },
  events: ['DidEnd', 'DidLoop', 'PlayFailed', 'WiringChanged'],
});
defineClass('VideoDisplay', 'GuiObject', {
  props: { ResampleMode: ['Enum.ResamplerMode', 'Default'], ScaleType: ['Enum.ScaleType', 'Stretch'], TileSize: ['UDim2', [1, 0, 1, 0]], VideoColor3: ['Color3', [1, 1, 1]], VideoRectOffset: ['Vector2', [0, 0]], VideoRectSize: ['Vector2', [0, 0]], VideoTransparency: ['number', 0] },
  methods: { ...WIRABLE },
  events: ['WiringChanged'],
});
// AudioDeviceInput (classes/AudioDeviceInput.yaml): a device's sound (a microphone) on its Output pin, heard only while
// Active and not Muted, at Volume (0 to 3). Active is set by the engine, not scripts (Roblox's core scripts; here
// runtime/mic.js: the local player's microphone, once they allow it from the mic button, which shows only while some
// AudioDeviceInput's Player is the local player). IsReady once the device's stream is live. AccessType and the user ID
// list are kept (OURS: one player here, so they decide nothing). Defaults from robloxapi.github.io. UNSURE: Roblox's
// own mic button mutes through Muted; ours does.
defineAudio('AudioDeviceInput', { inputs: [], effect: false,
  props: { AccessType: ['Enum.AccessModifierType', 'Deny'], Active: ['bool', false], IsReady: ['bool', false], Muted: ['bool', false], Player: ['Instance', null], Volume: ['number', 1] },
  methods: {
    GetUserIdAccessList(self) { return [(self.accessList || []).slice()]; },
    SetUserIdAccessList(self, ids) {
      const list = listOf(ids);
      if (!list.every(v => typeof v === 'number')) throw new Error('SetUserIdAccessList: userIds must be a list of numbers');
      self.accessList = list.map(Math.trunc);
      return [];
    },
  } });
defineAudio('AudioEmitter', { outputs: [], effect: false,
  props: { ...SPATIAL, DistanceAttenuationMode: ['Enum.DistanceAttenuationMode', 'Custom'], DistanceAttenuationBounds: ['NumberRange', '4 10000'], PositionType: ['Enum.EmitterPositionType', 'Parent'] },
  methods: { ...curveMethods, GetAudibilityFor(self, l) { return [l instanceof Instance && l.ClassName === 'AudioListener' ? self.dm.audibility(self, l) : 0]; }, GetInteractingListeners(self) { return [interacting(self, 'AudioListener')]; } } });
defineAudio('AudioListener', { inputs: [], effect: false,
  props: { ...SPATIAL, PositionType: ['Enum.ListenerPositionType', 'Parent'] },
  methods: { ...curveMethods, GetAudibilityFor(self, e) { return [e instanceof Instance && e.ClassName === 'AudioEmitter' ? self.dm.audibility(e, self) : 0]; }, GetInteractingEmitters(self) { return [interacting(self, 'AudioEmitter')]; } } });
defineAudio('AudioFader', { props: { Volume: ['number', 1] } });
defineAudio('AudioEqualizer', { props: { Editor: ['bool', false], HighGain: ['number', 0], LowGain: ['number', 0], MidGain: ['number', 0], MidRange: ['NumberRange', '400 4000'] } });
defineAudio('AudioFilter', { props: { Editor: ['bool', false], FilterType: ['Enum.AudioFilterType', 'Peak'], Frequency: ['number', 2000], Gain: ['number', 0], Q: ['number', 0.707] },
  methods: { GetGainAt(self, f) { return [filterGainAt(self.props, +f || 0)]; } } });
defineAudio('AudioEcho', { props: { DelayTime: ['number', 1], DryLevel: ['number', 0], Feedback: ['number', 0.5], RampTime: ['number', 0], WetLevel: ['number', 0] }, methods: { Reset(self) { self.dm.notify(self, 'Reset'); return []; } } });
defineAudio('AudioReverb', { props: { DecayRatio: ['number', 0.5], DecayTime: ['number', 1.5], Density: ['number', 1], Diffusion: ['number', 1], DryLevel: ['number', 0], EarlyDelayTime: ['number', 0.02],
  HighCutFrequency: ['number', 20000], LateDelayTime: ['number', 0.04], LowShelfFrequency: ['number', 250], LowShelfGain: ['number', 0], ReferenceFrequency: ['number', 5000], WetLevel: ['number', -6] }, methods: { Reset(self) { self.dm.notify(self, 'Reset'); return []; } } });
defineAudio('AudioCompressor', { inputs: ['Input', 'Sidechain'], props: { Attack: ['number', 0.1], Editor: ['bool', false], MakeupGain: ['number', 0], Ratio: ['number', 40], Release: ['number', 0.1], Threshold: ['number', -40] } });
defineAudio('AudioDistortion', { props: { Level: ['number', 0.5] } });
defineAudio('AudioChorus', { props: { Depth: ['number', 0.45], Mix: ['number', 0.85], Rate: ['number', 5] } });
defineAudio('AudioFlanger', { props: { Depth: ['number', 0.45], Mix: ['number', 0.85], Rate: ['number', 5] } });
defineAudio('AudioPitchShifter', { props: { Pitch: ['number', 1.25], WindowSize: ['Enum.AudioWindowSize', 'Medium'] } });
defineAudio('AudioTremolo', { props: { Depth: ['number', 1], Duty: ['number', 0.5], Frequency: ['number', 5], Shape: ['number', 0], Skew: ['number', 0], Square: ['number', 0] } });
defineAudio('AudioLimiter', { props: { Editor: ['bool', false], MaxLevel: ['number', 0], Release: ['number', 0.01] } });
defineAudio('AudioGate', { props: { Attack: ['number', 0.01], Release: ['number', 0.1], Threshold: ['NumberRange', '-36 -24'] }, methods: { Reset(self) { self.dm.notify(self, 'Reset'); return []; } } });
// AudioAnalyzer: RmsLevel and PeakLevel of the last buffer (runtime/audiograph.js writes them; no Changed events) and
// GetSpectrum (its levels, 0 to 24,000 Hz; none when SpectrumEnabled is false). Its Output passes the stream on.
// AudioChannelMixer and AudioChannelSplitter (classes/AudioChannelMixer.yaml, AudioChannelSplitter.yaml): Input passes
// to Output as it is; the mixer's channel pins (Left, Right, Center ...) each fill that channel of Output, and the
// splitter's each carry that channel of Input, for the pins its Layout has (runtime/audiograph.js).
export const CHANNEL_PINS = ['Left', 'Right', 'Center', 'SurroundLeft', 'SurroundRight', 'Sub', 'BackLeft', 'BackRight', 'TopLeft', 'TopRight', 'TopBackLeft', 'TopBackRight'];
defineAudio('AudioChannelMixer', { inputs: ['Input', ...CHANNEL_PINS], effect: false, props: { Layout: ['Enum.AudioChannelLayout', 'Stereo'] } });
defineAudio('AudioChannelSplitter', { outputs: ['Output', ...CHANNEL_PINS], effect: false, props: { Layout: ['Enum.AudioChannelLayout', 'Stereo'] } });
defineAudio('AudioAnalyzer', { effect: false, props: { PeakLevel: ['number', 0], RmsLevel: ['number', 0], SpectrumEnabled: ['bool', true], WindowSize: ['Enum.AudioWindowSize', 'Medium'] },
  methods: { GetSpectrum(self) { return [self.props.SpectrumEnabled && self.spectrum ? Array.from(self.spectrum) : []]; } } });
// AudioFilter:GetGainAt: the filter's gain at a frequency, as a factor (the response of RBJ's biquads, a 48 kHz mixer;
// the 24 and 48 dB slopes cascade 2 and 4 of them, 6 dB one first-order stage: OURS, as runtime/audiograph.js builds it).
// AudioPlayer:GetWaveformAsync's samples: "a table of samples numbers ranging between -1 and 1 representing the sampled
// waveform, or an empty table if a waveform could not be read". OURS (UNSURE how Roblox samples): the range split into
// that many equal parts, each the channels' mix at its loudest moment (keeping its sign).
export function waveform(buf, range, n) {
  n = Math.floor(n);
  if (!buf || !(n > 0) || !range) return [];
  const sr = buf.sampleRate, len = buf.length, a = Math.max(0, Math.min(len, Math.round(range.min * sr))), b = Math.max(a, Math.min(len, Math.round(range.max * sr)));
  if (b <= a) return [];
  const chans = []; for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const s0 = a + Math.floor((b - a) * i / n), s1 = Math.min(b, Math.max(s0 + 1, a + Math.floor((b - a) * (i + 1) / n)));
    let best = 0;
    for (let s = s0; s < s1; s++) { let v = 0; for (const d of chans) v += d[s]; v /= chans.length; if (Math.abs(v) > Math.abs(best)) best = v; }
    out[i] = Math.max(-1, Math.min(1, best));
  }
  return out;
}
export function filterGainAt(P, f) {
  const fs = 48000, f0 = Math.min(Math.max(+P.Frequency || 2000, 20), 22000), Q = Math.min(Math.max(+P.Q || 0.707, 0.1), 10), dB = Math.min(Math.max(+P.Gain || 0, -30), 30);
  const t = enumName(P.FilterType) || 'Peak', w0 = 2 * Math.PI * f0 / fs, cw = Math.cos(w0), sw = Math.sin(w0), A = Math.pow(10, dB / 40), al = sw / (2 * Q);
  const mag = ([b0, b1, b2, a0, a1, a2]) => { const w = 2 * Math.PI * f / fs, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
    const nr = b0 + b1 * c1 + b2 * c2, ni = -(b1 * s1 + b2 * s2), dr = a0 + a1 * c1 + a2 * c2, di = -(a1 * s1 + a2 * s2); return Math.hypot(nr, ni) / Math.hypot(dr, di); };
  const lp = [(1 - cw) / 2, 1 - cw, (1 - cw) / 2, 1 + al, -2 * cw, 1 - al], hp = [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2, 1 + al, -2 * cw, 1 - al];
  const sa = 2 * Math.sqrt(A) * sw / (2 * 0.7071);
  switch (t) {
    case 'Peak': return mag([1 + al * A, -2 * cw, 1 - al * A, 1 + al / A, -2 * cw, 1 - al / A]);
    case 'LowShelf': return mag([A * ((A + 1) - (A - 1) * cw + sa), 2 * A * ((A - 1) - (A + 1) * cw), A * ((A + 1) - (A - 1) * cw - sa), (A + 1) + (A - 1) * cw + sa, -2 * ((A - 1) + (A + 1) * cw), (A + 1) + (A - 1) * cw - sa]);
    case 'HighShelf': return mag([A * ((A + 1) + (A - 1) * cw + sa), -2 * A * ((A - 1) + (A + 1) * cw), A * ((A + 1) + (A - 1) * cw - sa), (A + 1) - (A - 1) * cw + sa, 2 * ((A - 1) - (A + 1) * cw), (A + 1) - (A - 1) * cw - sa]);
    case 'Lowpass6dB': { const k = Math.tan(w0 / 2); return mag([k, k, 0, 1 + k, k - 1, 0]); }
    case 'Lowpass12dB': return mag(lp);
    case 'Lowpass24dB': return mag(lp) ** 2;
    case 'Lowpass48dB': return mag(lp) ** 4;
    case 'Highpass12dB': return mag(hp);
    case 'Highpass24dB': return mag(hp) ** 2;
    case 'Highpass48dB': return mag(hp) ** 4;
    case 'Bandpass': return mag([al, 0, -al, 1 + al, -2 * cw, 1 - al]);
    case 'Notch': return mag([1, -2 * cw, 1, 1 + al, -2 * cw, 1 - al]);
  }
  return 1;
}
// A volume-over-key curve read as the docs say: linear between the points either side, the end values beyond them.
export function curveAt(pts, x) {
  if (!pts.length) return null;
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return x1 > x0 ? y0 + (y1 - y0) * (x - x0) / (x1 - x0) : y1; }
  return pts[pts.length - 1][1];
}
// An emitter's distance roll-off (Enum.DistanceAttenuationMode over DistanceAttenuationBounds; Custom: its curve, and
// with none "the inverse-square law", the bounds unused: (4 / d)² past 4 studs, UNSURE: the docs give no reference
// distance; 4 is the bounds' default minimum).
const INVERSE_SQUARE_REF = 4;
export function emitterRolloff(P, curve, d) {
  const mode = enumName(P.DistanceAttenuationMode) || 'Custom', B = P.DistanceAttenuationBounds, min = Math.max(0, B ? B.min : 4), max = Math.max(min, B ? B.max : 10000);
  if (mode === 'Custom') { const c = curveAt(curve || [], d); return c !== null ? c : d <= INVERSE_SQUARE_REF ? 1 : (INVERSE_SQUARE_REF / d) ** 2; }
  if (d <= min) return 1;
  if (d >= max) return 0;
  const lin = (max - d) / Math.max(1e-6, max - min), inv = min / d;
  return mode === 'Linear' ? lin : mode === 'LinearSquared' ? lin * lin : mode === 'Inverse' ? inv : Math.min(inv, lin * lin); // (InverseTapered: the lesser, as Sound's)
}
// How loud a sound under a part or attachment is at `dist` studs (Enum.RollOffMode): Inverse "RollOffMinDistance /
// distance" (with SoundService.RolloffScale: min / (min + scale (d - min)), FMOD's form, OURS); Linear between the
// two distances (the docs print "(max / distance) / (max - min)", which isn't 1 at min: read as (max - d) / (max - min),
// OURS); LinearSquare its square; InverseTapered the lesser of Inverse and LinearSquare. Nothing past
// RollOffMaxDistance ("the maximum distance ... and still hear it").
export function soundGain(mode, dist, min, max, scale = 1) {
  if (dist >= max) return 0;
  if (dist <= min) return 1;
  const inverse = min / (min + scale * (dist - min)), linear = Math.max(0, Math.min(1, (max - dist) / Math.max(1e-6, max - min)));
  return mode === 'Linear' ? linear : mode === 'LinearSquare' ? linear * linear : mode === 'InverseTapered' ? Math.min(inverse, linear * linear) : inverse;
}
// HttpService (classes/HttpService.yaml). JSONEncode: "Keys of the table must be either strings or numbers. If a
// table contains both, an array takes priority (string keys are ignored)"; "An empty Luau table ({}) generates an empty
// JSON array"; "Cyclic table references cause an error"; inf and nan pass through (as inf, -inf, nan: OURS, the docs
// only say they're allowed). OURS: other values (an Instance, a Vector3) encode as null. JSONDecode: objects and arrays
// to tables; invalid JSON errors. GenerateGUID: a version 4 UUID, upper-case (OURS: the docs' examples are lower-case;
// Roblox's are upper), wrapped in braces unless false. UrlEncode: percent-encodes all but letters and digits (the docs'
// example encodes '.', ':', '/', '#'). Requests: HttpEnabled is false and this engine makes none.
const jsonNum = n => Number.isFinite(n) ? String(n) : Number.isNaN(n) ? 'nan' : n > 0 ? 'inf' : '-inf';
function jsonEncode(v, seen = new Set()) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'number') return jsonNum(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (v instanceof LuaTable) {
    if (seen.has(v)) throw new Error('Tables cannot be cyclic');
    seen.add(v);
    const num = v.entries.filter(([k]) => typeof k === 'number'), str = v.entries.filter(([k]) => typeof k === 'string');
    let out;
    if (num.length || !str.length) { const m = new Map(num); const items = []; for (let i = 1; m.has(i); i++) items.push(jsonEncode(m.get(i), seen)); out = '[' + items.join(',') + ']'; }
    else out = '{' + str.filter(([, x]) => !(x instanceof LuauFunction)).map(([k, x]) => JSON.stringify(k) + ':' + jsonEncode(x, seen)).join(',') + '}';
    seen.delete(v);
    return out;
  }
  return 'null';
}
const fromJson = v => Array.isArray(v) ? v.map(fromJson) : v && typeof v === 'object' ? new LuaTable(Object.entries(v).map(([k, x]) => [k, fromJson(x)])) : v;
// EncodingService (classes/EncodingService.yaml): Base64, compression and hashes over buffers.
// - Base64Encode / Base64Decode: the standard alphabet with = padding; decoding "throws an error" for input that isn't
//   Base64. UNSURE: whether Roblox accepts missing padding or whitespace; here padding may be left off, and anything
//   outside the alphabet is an error.
// - CompressBuffer(input, Zstd, level = 1): levels -7 to 22 (web/codec/zstd.js; OURS: a smaller ratio than Roblox's,
//   plain zstd either way). DecompressBuffer reads any zstd with its content size; it errors when the size is missing,
//   over 1 GB or the data is invalid. GetDecompressedBufferSize: that size, or nil.
// - ComputeBufferHash(input, algorithm): the digest as a buffer (web/codec/hash.js). ComputeStringHash is written in
//   Luau over it (luau/lib_callbacks.h), so binary strings keep their bytes.
// OURS: the error wordings.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', B64_INDEX = new Map([...B64].map((c, i) => [c.charCodeAt(0), i]));
const bufArg = (v, m, what = 'input') => { if (!(v instanceof BufferV)) throw new Error(`${m}: ${what} must be a buffer`); return v.bytes; };
const zstdArg = (a, m) => { if (enumName(a) !== 'Zstd') throw new Error(`${m}: algorithm must be an Enum.CompressionAlgorithm`); };
function base64Encode(b) {
  const out = new Uint8Array(Math.ceil(b.length / 3) * 4);
  for (let i = 0, o = 0; i < b.length; i += 3, o += 4) {
    const n = b[i] << 16 | (b[i + 1] ?? 0) << 8 | (b[i + 2] ?? 0);
    out[o] = B64.charCodeAt(n >> 18); out[o + 1] = B64.charCodeAt((n >> 12) & 63);
    out[o + 2] = i + 1 < b.length ? B64.charCodeAt((n >> 6) & 63) : 61; out[o + 3] = i + 2 < b.length ? B64.charCodeAt(n & 63) : 61;
  }
  return out;
}
function base64Decode(b) {
  let n = b.length;
  if (n % 4 === 0 && n && b[n - 1] === 61) n -= b[n - 2] === 61 ? 2 : 1;
  if (n % 4 === 1) throw new Error('Base64Decode: input is not valid Base64');
  const out = new Uint8Array((n * 3) >> 2);
  let acc = 0, k = 0, o = 0;
  for (let i = 0; i < n; i++) {
    const v = B64_INDEX.get(b[i]);
    if (v === undefined) throw new Error('Base64Decode: input is not valid Base64');
    acc = acc << 6 | v; k += 6;
    if (k >= 8) { k -= 8; out[o++] = (acc >> k) & 255; }
  }
  if (acc & ((1 << k) - 1)) throw new Error('Base64Decode: input is not valid Base64');
  return out;
}
defineClass('EncodingService', 'Instance', {
  creatable: false, service: true,
  methods: {
    Base64Encode(self, input) { return [new BufferV(base64Encode(bufArg(input, 'Base64Encode')))]; },
    Base64Decode(self, input) { return [new BufferV(base64Decode(bufArg(input, 'Base64Decode')))]; },
    CompressBuffer(self, input, algorithm, level) {
      const b = bufArg(input, 'CompressBuffer');
      zstdArg(algorithm, 'CompressBuffer');
      const l = level == null ? 1 : +level;
      if (!Number.isInteger(l) || l < -7 || l > 22) throw new Error('CompressBuffer: compressionLevel must be an integer from -7 to 22 for Zstd');
      return [new BufferV(zstdCompress(b, l))];
    },
    DecompressBuffer(self, input, algorithm) {
      const b = bufArg(input, 'DecompressBuffer');
      zstdArg(algorithm, 'DecompressBuffer');
      const size = zstdContentSize(b);
      if (size == null) throw new Error("DecompressBuffer: the compressed data doesn't give its decompressed size");
      if (size > 2 ** 30) throw new Error('DecompressBuffer: the decompressed data would be larger than 1 GB');
      let out;
      try { out = zstdDecompress(b); } catch (e) { throw new Error('DecompressBuffer: ' + e.message.replace(/^zstd: /, '')); }
      return [new BufferV(out)];
    },
    GetDecompressedBufferSize(self, input, algorithm) {
      const b = bufArg(input, 'GetDecompressedBufferSize');
      zstdArg(algorithm, 'GetDecompressedBufferSize');
      const size = zstdContentSize(b);
      return [size == null || size > 2 ** 30 ? null : size];
    },
    ComputeBufferHash(self, input, algorithm) {
      const b = bufArg(input, 'ComputeBufferHash'), f = HASHES[enumName(algorithm)];
      if (!f) throw new Error('ComputeBufferHash: algorithm must be an Enum.HashAlgorithm');
      return [new BufferV(f(b))];
    },
    ComputeStringHash() { return []; }, // (written in Luau: luau/lib_callbacks.h; this stub names it for the class table)
  },
});
defineClass('HttpService', 'Instance', {
  creatable: false, service: true,
  props: { HttpEnabled: ['bool', false] },
  methods: {
    JSONEncode(self, v) { return [jsonEncode(v)]; },
    JSONDecode(self, s) { let v; try { v = JSON.parse(String(s)); } catch { throw new Error("Can't parse JSON"); } return [fromJson(v)]; },
    GenerateGUID(self, braces) { const g = uuid4(); return [braces === false ? g : '{' + g + '}']; },
    UrlEncode(self, s) { return [[...new TextEncoder().encode(String(s))].map(c => /[A-Za-z0-9]/.test(String.fromCharCode(c)) ? String.fromCharCode(c) : '%' + c.toString(16).toUpperCase().padStart(2, '0')).join('')]; },
    GetAsync() { throw new Error('Http requests are not enabled. Enable via game settings'); },
    PostAsync() { throw new Error('Http requests are not enabled. Enable via game settings'); },
    RequestAsync() { throw new Error('Http requests are not enabled. Enable via game settings'); },
  },
});
// DataStoreService (classes/DataStoreService.yaml, GlobalDataStore.yaml, DataStore.yaml, OrderedDataStore.yaml,
// DataStoreKeyInfo.yaml, DataStorePages.yaml, Pages.yaml). Each store is a set of records kept by the page (dm.hooks.storage:
// localStorage in play, a Map in node tests), per place: a value (as JSON), a version, created and updated times, the
// UserIds and metadata. GetDataStore(name, scope) "Subsequent calls ... with the same name/scope will return the same
// object"; GetGlobalDataStore's scope is "u". The Async methods yield (OURS: one frame). GetAsync: (value, keyInfo), or
// nil, nil; SetAsync: the new version; IncrementAsync: integers, the new value; RemoveAsync: the value and info before
// it; UpdateAsync (luau/lib_callbacks.h): the callback's nil cancels. Values: nil-free numbers, strings, booleans and
// tables of them (an array, or a dictionary with string keys; OURS: other keys and Instances, functions and other
// types refuse with an error); keys and names up to 50 characters. OrderedDataStore: integer values only; GetSortedAsync
// pages of { key, value } within minValue / maxValue, PageSize at most 100. OURS: no 4-second cache, no throttling
// (GetRequestBudgetForRequestType says 1000), no version history beyond the latest.
const STORE_PREFIX = 'cs-datastore|';
function storeValue(v, path = 'value') {
  if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
  if (typeof v === 'number') { if (!Number.isFinite(v)) throw new Error(`Cannot store ${v} in data store`); return v; }
  if (v instanceof LuaTable) {
    const num = v.entries.filter(([k]) => typeof k === 'number'), str = v.entries.filter(([k]) => typeof k === 'string');
    if (v.entries.some(([k]) => typeof k !== 'number' && typeof k !== 'string')) throw new Error(`Cannot store a table with ${attrTypeName(v.entries.find(([k]) => typeof k !== 'number' && typeof k !== 'string')[0])} keys in data store`);
    if (num.length && str.length) throw new Error('Cannot store mixed tables in data store');
    if (num.length) { const m = new Map(num), out = []; for (let i = 1; i <= num.length; i++) { if (!m.has(i)) throw new Error('Cannot store an array with holes in data store'); out.push(storeValue(m.get(i), path)); } return out; }
    return Object.fromEntries(str.map(([k, x]) => [k, storeValue(x, path + '.' + k)]));
  }
  throw new Error(`Cannot store ${attrTypeName(v)} in data store. Data stores can only accept valid UTF-8 characters, numbers, booleans and tables`);
}
function checkStoreKey(k, what = 'Key') {
  if (typeof k !== 'string' && typeof k !== 'number') throw new Error(`Argument 1 missing or nil`);
  if (String(k).length === 0) throw new Error(`${what} name can't be empty`);
  if (String(k).length > 50) throw new Error(`${what} name exceeds the 50 character limit`);
  return String(k);
}
function storeOf(dm, cls, name, scope, allScopes = false) {
  const svc = dm.service('DataStoreService'), id = allScopes ? `${cls}|${name}|*` : `${cls}|${name}|${scope}`;
  const cache = svc.stores || (svc.stores = new Map());
  if (!cache.has(id)) { const s = new Instance(dm, cls); s.props.Name = name; s.storeId = id; s.storeName = `${cls}|${name}`; s.allScopes = allScopes; cache.set(id, s); }
  return cache.get(id);
}
// Where a key of a store is kept. A store of all scopes (DataStoreOptions.AllScopes) takes keys as "scope/keyname", the
// same records the store of that scope keeps; "omitting the slash throws an error".
function keyPath(self, key) {
  if (!self.allScopes) return STORE_PREFIX + self.storeId + '|' + key;
  const i = key.indexOf('/');
  if (i < 0) throw new Error(`Key "${key}" must start with its scope and a slash (scope/keyname): this data store works with all scopes`);
  return STORE_PREFIX + self.storeName + '|' + key.slice(0, i) + '|' + key.slice(i + 1);
}
function storage(dm) {
  return dm.hooks.storage || (dm.hooks.storage = (() => { const m = new Map(); return { get: k => m.has(k) ? m.get(k) : null, set: (k, v) => m.set(k, v), remove: k => m.delete(k), keys: () => [...m.keys()] }; })());
}
// A key's record: { v, version, created, updated, userIds, metadata, deleted?, versions: [{ version, v, at, userIds,
// metadata, deleted }] }. RemoveAsync leaves it deleted (its versions stay listed, as Roblox keeps them); recordOf gives
// only a live one. (A record saved before versions were kept has its one version made up from itself.)
const rawRecordOf = (self, key) => { const raw = storage(self.dm).get(keyPath(self, key)); return raw ? JSON.parse(raw) : null; };
const recordOf = (self, key) => { const r = rawRecordOf(self, key); return r && !r.deleted ? r : null; };
const versionsOf = r => r ? (r.versions || [{ version: r.version, v: r.v, at: r.updated, userIds: r.userIds || [], metadata: r.metadata || {}, deleted: !!r.deleted }]) : [];
const MAX_VERSIONS = 100; // (OURS: Roblox keeps versions for 30 days)
function keyInfo(dm, rec) { const i = new Instance(dm, 'DataStoreKeyInfo'); Object.assign(i.props, { CreatedTime: rec.created, UpdatedTime: rec.updated, Version: rec.version }); i.record = rec; return i; }
function writeRecord(self, key, value, userIds, metadata, deleted = false) {
  const old = rawRecordOf(self, key), now = Math.max(Date.now(), old ? old.updated + 1 : 0); // (each version's time its own)
  const rec = { v: value, version: String((old ? +old.version : 0) + 1), created: old ? old.created : now, updated: now, userIds: userIds || [], metadata: metadata || {} };
  if (deleted) rec.deleted = true;
  rec.versions = [...versionsOf(old), { version: rec.version, v: value, at: now, userIds: rec.userIds, metadata: rec.metadata, deleted }].slice(-MAX_VERSIONS);
  storage(self.dm).set(keyPath(self, key), JSON.stringify(rec));
  return rec;
}
function versionInfo(dm, ver, rec) { const i = new Instance(dm, 'DataStoreKeyInfo'); Object.assign(i.props, { CreatedTime: rec.created, UpdatedTime: ver.at, Version: ver.version }); i.record = { userIds: ver.userIds || [], metadata: ver.metadata || {} }; return i; }
// A store's keys as stored: [name a script sees ("scope/key" for an AllScopes store), record].
function storeKeys(self) {
  const st = storage(self.dm), pre = STORE_PREFIX + (self.allScopes ? self.storeName : self.storeId) + '|', out = [];
  for (const k of st.keys()) {
    if (!k.startsWith(pre)) continue;
    const rest = k.slice(pre.length);
    out.push([self.allScopes ? rest.replace('|', '/') : rest, JSON.parse(st.get(k))]);
  }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}
// The Pages of DataStore listings: items a page at a time, with a Cursor that a later call can start from.
function cursorPages(dm, cls, items, size, cursor) {
  const at = Math.max(0, Math.min(items.length, parseInt(cursor, 10) || 0)), p = new Instance(dm, cls);
  Object.assign(p, { items, size, at });
  p.props.IsFinished = at + size >= items.length; p.props.Cursor = p.props.IsFinished ? '' : String(at + size);
  return p;
}
// SetRateLimitForRequestType's bounds per request type: [baseLimit max, perPlayerLimit max] ("Constraints by Request Type").
const DS_LIMITS = { GetAsync: [60, 40], SetIncrementAsync: [60, 40], GetSortedAsync: [5, 2], SetIncrementSortedAsync: [30, 5], ListAsync: [5, 2], GetVersionAsync: [5, 2], RemoveVersionAsync: [5, 2], StandardRead: [10000, 200], StandardWrite: [10000, 200], StandardList: [10000, 200], StandardRemove: [10000, 200], OrderedRead: [10000, 200], OrderedWrite: [10000, 200], OrderedList: [10000, 200], OrderedRemove: [10000, 200] };
defineClass('DataStoreService', 'Instance', {
  creatable: false, service: true,
  methods: {
    // GetDataStore(name, scope?, options?): a DataStoreOptions whose AllScopes is true wants scope "" (DataStoreOptions.yaml).
    GetDataStore(self, name, scope, options) {
      const all = options instanceof Instance && options.ClassName === 'DataStoreOptions' && options.props.AllScopes;
      if (all && scope != null && String(scope) !== '') throw new Error('GetDataStore: scope must be an empty string when DataStoreOptions.AllScopes is true');
      return [storeOf(self.dm, 'DataStore', checkStoreKey(name, 'DataStore'), scope == null ? 'global' : String(scope), all)];
    },
    GetGlobalDataStore(self) { return [storeOf(self.dm, 'DataStore', '', 'u')]; },
    GetOrderedDataStore(self, name, scope) { return [storeOf(self.dm, 'OrderedDataStore', checkStoreKey(name, 'OrderedDataStore'), scope == null ? 'global' : String(scope))]; },
    // GetRequestBudgetForRequestType: 1000 (OURS: nothing is throttled), or what SetRateLimitForRequestType set for the
    // type: "baseLimit + (perPlayerLimit * numPlayers)".
    GetRequestBudgetForRequestType(self, type) {
      const L = self.dm.dataStoreLimits && self.dm.dataStoreLimits.get(enumName(type));
      return [L ? L[0] + L[1] * self.dm.service('Players').children.filter(isPlayer).length : 1000];
    },
    SetRateLimitForRequestType(self, type, base, perPlayer) {
      const t = enumName(type), lim = DS_LIMITS[t];
      if (t === 'OnUpdate' || t === 'UpdateAsync') throw new Error(`SetRateLimitForRequestType: ${t} can't be configured`); // ("cannot be configured with this function")
      if (!lim) throw new Error('SetRateLimitForRequestType: requestType must be an Enum.DataStoreRequestType');
      const b = Math.trunc(+base), p = Math.trunc(+perPlayer);
      if (!(b >= 0 && b <= lim[0])) throw new Error(`SetRateLimitForRequestType: ${t}'s baseLimit must be from 0 to ${lim[0]}`);
      if (!(p >= 0 && p <= lim[1])) throw new Error(`SetRateLimitForRequestType: ${t}'s perPlayerLimit must be from 0 to ${lim[1]}`);
      (self.dm.dataStoreLimits || (self.dm.dataStoreLimits = new Map())).set(t, [b, p]); // ("the new limit definitions will immediately overwrite the previous ones")
      return [];
    },
    // ListDataStoresAsync(prefix, pageSize = 32, cursor): the standard data stores "containing at least one object", as
    // DataStoreInfos (OURS: in name order; a store's times are its keys' earliest creation and latest update).
    ListDataStoresAsync(self, prefix, pageSize, cursor) {
      const pre = prefix == null ? '' : String(prefix), n = Math.floor(+pageSize || 0) || 32, st = storage(self.dm), stores = new Map();
      for (const k of st.keys()) {
        if (!k.startsWith(STORE_PREFIX + 'DataStore|')) continue;
        const name = k.slice((STORE_PREFIX + 'DataStore|').length).split('|')[0], r = JSON.parse(st.get(k));
        if (r.deleted || name === '' || !name.startsWith(pre)) continue;
        const s0 = stores.get(name) || { created: Infinity, updated: 0 };
        stores.set(name, { created: Math.min(s0.created, r.created), updated: Math.max(s0.updated, r.updated) });
      }
      const infos = [...stores].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([name, t]) => { const i = new Instance(self.dm, 'DataStoreInfo'); Object.assign(i.props, { DataStoreName: name, CreatedTime: t.created, UpdatedTime: t.updated }); return i; });
      return self.dm.defer(self, [cursorPages(self.dm, 'DataStoreListingPages', infos, n, cursor)]);
    },
  },
});
defineClass('GlobalDataStore', 'Instance', {
  creatable: false,
  methods: {
    GetAsync(self, key) { const k = checkStoreKey(key), rec = recordOf(self, k); return self.dm.defer(self, rec ? [fromJson(rec.v), keyInfo(self.dm, rec)] : [null, null]); },
    SetAsync(self, key, value, userIds, options) {
      const k = checkStoreKey(key), v = storeValue(value ?? null);
      if (v === null) throw new Error('Argument 2 missing or nil');
      if (self.ClassName === 'OrderedDataStore' && !Number.isInteger(v)) throw new Error('OrderedDataStore can only store integers');
      const rec = writeRecord(self, k, v, userIds instanceof LuaTable ? userIds.list() : [], options instanceof Instance && options.ClassName === 'DataStoreSetOptions' ? options.meta : null);
      return self.dm.defer(self, [rec.version]);
    },
    // IncrementAsync(key, delta?, userIds?, options?): a DataStoreIncrementOptions' metadata goes with the key.
    IncrementAsync(self, key, delta, userIds, options) {
      const k = checkStoreKey(key), d = delta == null ? 1 : delta, old = recordOf(self, k), cur = old ? old.v : 0;
      if (!Number.isInteger(d) || !Number.isInteger(cur)) throw new Error('IncrementAsync: the value and delta must be integers');
      const meta = options instanceof Instance && options.ClassName === 'DataStoreIncrementOptions' && options.meta ? options.meta : old && old.metadata;
      const rec = writeRecord(self, k, cur + d, userIds instanceof LuaTable ? userIds.list() : (old ? old.userIds : []), meta);
      return self.dm.defer(self, [rec.v]);
    },
    RemoveAsync(self, key) {
      const k = checkStoreKey(key), rec = recordOf(self, k);
      if (rec) { if (self.ClassName === 'OrderedDataStore') storage(self.dm).remove(keyPath(self, k)); else writeRecord(self, k, null, [], {}, true); } // (a DataStore's versions stay)
      return self.dm.defer(self, rec ? [fromJson(rec.v), keyInfo(self.dm, rec)] : [null, null]);
    },
    // BatchGetAsync(keys, options): "only supported on OrderedDataStore"; each key there maps to { value = ... }; missing
    // keys are left out; 1 to 100 keys.
    BatchGetAsync(self, keys) {
      if (self.ClassName !== 'OrderedDataStore') throw new Error('BatchGetAsync is only supported on OrderedDataStore');
      const list = keys instanceof LuaTable ? keys.list() : Array.isArray(keys) ? keys : null;
      if (!list || list.length < 1 || list.length > 100) throw new Error('BatchGetAsync: keys must be an array of 1 to 100 key names');
      const out = [];
      for (const key of list) { const k = checkStoreKey(key), rec = recordOf(self, k); if (rec && rec.v !== null && rec.v !== undefined) out.push([k, new LuaTable([['value', fromJson(rec.v)]])]); }
      return self.dm.defer(self, [new LuaTable(out)]);
    },
    UpdateAsync() { return []; }, // (luau/lib_callbacks.h: GetAsync, the callback, SetAsync)
  },
});
// DataStore's listings and versions (classes/DataStore.yaml): ListKeysAsync(prefix, pageSize = 50, cursor, excludeDeleted)
// as DataStoreKeys, an AllScopes store's as "scope/key" (OURS: in name order; deleted keys are listed unless excluded,
// while their versions are kept); GetVersionAsync(key, version); ListVersionsAsync(key, sortDirection, minDate, maxDate,
// pageSize = 1024) as DataStoreObjectVersionInfos; GetVersionAtTimeAsync(key, timestamp ms): the version current then,
// nil if none or it was a deletion ("Must be greater than zero. Must not be more than ten minutes in the future").
defineClass('DataStore', 'GlobalDataStore', {
  creatable: false,
  methods: {
    ListKeysAsync(self, prefix, pageSize, cursor, excludeDeleted) {
      const pre = prefix == null ? '' : String(prefix), n = Math.floor(+pageSize || 0) || 50;
      if (n < 1) throw new Error('ListKeysAsync: pageSize must be positive');
      const keys = storeKeys(self).filter(([k, r]) => k.startsWith(pre) && !(excludeDeleted && r.deleted)).map(([k]) => { const i = new Instance(self.dm, 'DataStoreKey'); i.props.KeyName = k; return i; });
      return self.dm.defer(self, [cursorPages(self.dm, 'DataStoreKeyPages', keys, n, cursor)]);
    },
    GetVersionAsync(self, key, version) {
      const k = checkStoreKey(key), r = rawRecordOf(self, k), v = versionsOf(r).find(x => x.version === String(version));
      return self.dm.defer(self, v && !v.deleted ? [fromJson(v.v), versionInfo(self.dm, v, r)] : [null, null]);
    },
    ListVersionsAsync(self, key, dir, minDate, maxDate, pageSize) {
      const k = checkStoreKey(key), r = rawRecordOf(self, k), n = Math.floor(+pageSize || 0) || 1024, lo = +minDate || 0, hi = +maxDate || 0;
      let vs = versionsOf(r).filter(v => (!lo || v.at >= lo) && (!hi || v.at <= hi));
      if (enumName(dir) === 'Descending') vs = vs.reverse();
      const infos = vs.map(v => { const i = new Instance(self.dm, 'DataStoreObjectVersionInfo'); Object.assign(i.props, { CreatedTime: v.at, IsDeleted: !!v.deleted, Version: v.version }); return i; });
      return self.dm.defer(self, [cursorPages(self.dm, 'DataStoreVersionPages', infos, n, null)]);
    },
    GetVersionAtTimeAsync(self, key, timestamp) {
      const k = checkStoreKey(key), t = +timestamp;
      if (!(t > 0)) throw new Error('GetVersionAtTimeAsync: timestamp must be greater than zero');
      if (t > Date.now() + 600000) throw new Error('GetVersionAtTimeAsync: timestamp must not be more than ten minutes in the future');
      const r = rawRecordOf(self, k), v = versionsOf(r).filter(x => x.at <= t).pop();
      return self.dm.defer(self, v && !v.deleted ? [fromJson(v.v), versionInfo(self.dm, v, r)] : [null, null]);
    },
  },
});
// The listings' Pages: items a page at a time (StandardPages'), with a Cursor to start a later listing from.
defineClass('DataStoreKeyPages', 'Pages', { creatable: false, props: { Cursor: ['string', ''] }, methods: {
  GetCurrentPage(self) { return [(self.items || []).slice(self.at, self.at + self.size)]; },
  AdvanceToNextPageAsync(self) {
    if (self.props.IsFinished) throw new Error('Cannot advance: no more pages');
    self.at += self.size; self.props.IsFinished = self.at + self.size >= self.items.length; self.props.Cursor = self.props.IsFinished ? '' : String(self.at + self.size);
    return self.dm.defer(self, []);
  },
} });
defineClass('DataStoreVersionPages', 'Pages', { creatable: false, methods: CLASSES.DataStoreKeyPages.methods });
defineClass('DataStoreListingPages', 'Pages', { creatable: false, props: { Cursor: ['string', ''] }, methods: CLASSES.DataStoreKeyPages.methods });
defineClass('DataStoreKey', 'Instance', { creatable: false, props: { KeyName: ['string', ''] } });
defineClass('DataStoreObjectVersionInfo', 'Instance', { creatable: false, props: { CreatedTime: ['number', 0], IsDeleted: ['bool', false], Version: ['string', ''] } });
defineClass('DataStoreInfo', 'Instance', { creatable: false, props: { CreatedTime: ['number', 0], DataStoreName: ['string', ''], UpdatedTime: ['number', 0] } });
defineClass('OrderedDataStore', 'GlobalDataStore', {
  creatable: false,
  methods: {
    GetSortedAsync(self, ascending, pageSize, min, max) {
      const n = Math.floor(+pageSize || 0);
      if (n < 1 || n > 100) throw new Error('PageSize must be within a predefined range (1 to 100)');
      const pre = STORE_PREFIX + self.storeId + '|', st = storage(self.dm);
      let rows = st.keys().filter(k => k.startsWith(pre)).map(k => [k.slice(pre.length), JSON.parse(st.get(k))]).filter(([, r]) => !r.deleted).map(([k, r]) => [k, r.v]);
      if (typeof min === 'number') rows = rows.filter(([, v]) => v >= min);
      if (typeof max === 'number') rows = rows.filter(([, v]) => v <= max);
      rows.sort((a, b) => (ascending ? a[1] - b[1] : b[1] - a[1]) || (a[0] < b[0] ? -1 : 1));
      const pages = new Instance(self.dm, 'DataStorePages');
      pages.rows = rows; pages.size = n; pages.at = 0; pages.props.IsFinished = rows.length <= n;
      return self.dm.defer(self, [pages]);
    },
  },
});
defineClass('DataStoreSetOptions', 'Instance', { methods: { SetMetadata(self, t) { self.meta = storeValue(t ?? null) || {}; return []; }, GetMetadata(self) { return [fromJson(self.meta || {})]; } } });
defineClass('DataStoreGetOptions', 'Instance', { props: { UseCache: ['bool', true] } });
defineClass('DataStoreIncrementOptions', 'Instance', { methods: CLASSES.DataStoreSetOptions.methods });
// DataStoreOptions: AllScopes (above); SetExperimentalFeatures "currently has no observable effect".
// ExperienceInviteOptions (SocialService:PromptGameInvite's second argument): kept (OURS: no invite is sent from here).
defineClass('ExperienceInviteOptions', 'Instance', { props: { InviteMessageId: ['string', ''], InviteUser: ['number', 0], LaunchData: ['string', ''], PromptMessage: ['string', ''] } });
defineClass('DataStoreOptions', 'Instance', { props: { AllScopes: ['bool', false] }, methods: { SetExperimentalFeatures() { return []; } } });
defineClass('DataStoreKeyInfo', 'Instance', {
  creatable: false,
  props: { CreatedTime: ['number', 0], UpdatedTime: ['number', 0], Version: ['string', ''] },
  methods: { GetMetadata(self) { return [fromJson(self.record ? self.record.metadata : {})]; }, GetUserIds(self) { return [self.record ? self.record.userIds.slice() : []]; } },
});
defineClass('Pages', 'Instance', { creatable: false, props: { IsFinished: ['bool', true] } });
defineClass('DataStorePages', 'Pages', {
  creatable: false,
  methods: {
    GetCurrentPage(self) { return [(self.rows || []).slice(self.at, self.at + self.size).map(([key, value]) => new LuaTable([['key', key], ['value', value]]))]; },
    AdvanceToNextPageAsync(self) {
      if (self.props.IsFinished) throw new Error('Cannot advance: no more pages');
      self.at += self.size; self.props.IsFinished = self.at + self.size >= self.rows.length;
      return self.dm.defer(self, []);
    },
  },
});
// StandardPages: a list of entries handed out a page at a time (GetDeveloperProductsAsync).
defineClass('StandardPages', 'Pages', {
  creatable: false,
  methods: {
    GetCurrentPage(self) { return [(self.items || []).slice(self.at || 0, (self.at || 0) + (self.size || 50))]; },
    AdvanceToNextPageAsync(self) {
      if (self.props.IsFinished) throw new Error('Cannot advance: no more pages');
      self.at = (self.at || 0) + self.size; self.props.IsFinished = self.at + self.size >= self.items.length;
      return self.dm.defer(self, []);
    },
  },
});
// MemoryStoreHashMap:ListItemsAsync's pages: a Pages (Roblox), paged as StandardPages is.
defineClass('MemoryStoreHashMapPages', 'Pages', { creatable: false, methods: CLASSES.StandardPages.methods });
defineClass('InventoryPages', 'Pages', { creatable: false, methods: CLASSES.StandardPages.methods });
defineClass('FriendPages', 'Pages', { creatable: false, methods: CLASSES.StandardPages.methods }); // (Players:GetFriendsAsync's)
function standardPages(dm, items, size = 50, cls = 'StandardPages') { const p = new Instance(dm, cls); Object.assign(p, { items, size, at: 0 }); p.props.IsFinished = items.length <= size; return p; }

// ------------------------------------------------------------------ platform services, offline
// (mashup-research/ROBLOX_PLATFORM_SERVICES_2026-12-01.md; classes/MarketplaceService.yaml, BadgeService.yaml,
// TeleportService.yaml, PolicyService.yaml, GroupService.yaml, SocialService.yaml, MessagingService.yaml,
// LogService.yaml, LocalizationService.yaml, StarterGear.yaml.) There's no Roblox account or backend here, as in a
// Studio test: products, passes and badges are the place's own (dm.store, saved by placefile.js as `store`; OURS), and
// test purchases and awarded badges are kept in this browser's per-place storage, as DataStores are (OURS).
const MARKET_PREFIX = 'cs-market|', BADGE_PREFIX = 'cs-badge|';
export const emptyStore = () => ({ products: [], passes: [], badges: [], subscriptions: [], configs: [] });
const storeItem = (dm, list, id) => ((dm.store && dm.store[list]) || []).find(x => x.id === id) || null;
const isPlayer = p => p instanceof Instance && p.ClassName === 'Player';
const playerByUserId = (dm, id) => dm.service('Players').children.find(p => isPlayer(p) && p.props.UserId === id) || null;
const idList = v => v instanceof LuaTable ? v.list() : Array.isArray(v) ? v : null;
const ownedKey = (kind, userId, id) => `${MARKET_PREFIX}${kind}|${userId}|${id}`;
const owns = (dm, kind, userId, id) => storage(dm).get(ownedKey(kind, userId, id)) !== null;
const assetIdOf = s => { const m = /(\d+)\s*$/.exec(String(s || '')); return m && /^(rbxassetid:\/\/|https?:\/\/www\.roblox\.com\/asset\/\?id=)?\d+$/.test(String(s).trim()) ? +m[1] : 0; };
const isoTime = ms => new Date(ms || 0).toISOString().replace(/\.\d+Z$/, 'Z');
function uuid4() {
  const b = new Uint8Array(16); for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
// Next frame (flushDeferred), as a deferred yield's resumption: an event fired from the engine "later".
const nextFrame = (dm, inst, ev, args) => (dm.deferred || (dm.deferred = [])).push([inst, ev, args]);

// MarketplaceService. A prompt goes to the page (dm.hooks.purchase: runtime/purchases.js draws it in Claude Studio's own
// look), which answers with buyPrompted (Buy) and closePrompted (Cancel, or OK after buying). OURS: one prompt at a
// time (another, while one shows, is dropped); one for a player other than the local one isn't shown (that player's
// client would show it). Developer products leave a receipt; it stays unresolved until a handler grants it, and is
// delivered "when a user successfully completes the purchase" and, unresolved, on later purchases and (OURS: rather
// than on joining) when a handler is first set; with no handler set, receipts are "auto-acknowledged". The handlers,
// ProcessReceipt and BindReceiptHandler's, run in Luau (luau/lib_callbacks.h): __Receipt hands one over, __ReceiptDone
// brings the decision back.
function promptPurchase(self, kind, player, id, method) {
  if (!isPlayer(player)) throw new Error(`${method}: player must be a Player`);
  if (typeof id !== 'number' || !Number.isFinite(id)) throw new Error(`${method}: the id must be a number`);
  const dm = self.dm;
  if (player !== localPlayer(dm) || dm.purchasing) return [];
  const item = kind === 'Product' ? storeItem(dm, 'products', id) : kind === 'GamePass' ? storeItem(dm, 'passes', id) : null;
  const req = { kind, id, player, name: item ? item.name : null, price: item && typeof item.price === 'number' ? item.price : null, icon: (item && item.icon) || '', owned: kind !== 'Product' && owns(dm, kind, player.props.UserId, id), bought: false };
  dm.purchasing = req;
  if (dm.hooks.purchase) dm.hooks.purchase(req);
  return [];
}
/** The shown prompt's Buy: a developer product leaves a receipt (delivered next frame); a pass or an asset is owned. */
export function buyPrompted(dm) {
  const req = dm.purchasing;
  if (!req || req.bought || req.owned || req.unavailable) return false;
  req.bought = true;
  const uid = req.player.props.UserId;
  if (req.kind === 'Subscription') subscribe(dm, uid, req.id);
  else if (req.kind === 'CancelSubscription') unsubscribe(dm, uid, req.id);
  else if (req.kind === 'NotifyOptIn') storage(dm).set(notifyKey(uid), String(Date.now()));
  else if (req.kind === 'SaveCaptures') { if (dm.hooks.saveCaptures) dm.hooks.saveCaptures(req.items); }
  else if (req.kind === 'ShareCapture') { req.sharing = dm.hooks.shareCapture ? dm.hooks.shareCapture(req.items[0], req.launchData) : null; }
  else if (req.kind === 'Bulk') for (const it of req.items) { it.status = owns(dm, it.kind, uid, it.id) ? 'AlreadyOwned' : 'Success'; storage(dm).set(ownedKey(it.kind, uid, it.id), String(Date.now())); }
  else if (req.kind === 'Product') {
    const r = { PurchaseId: uuid4(), PlayerId: uid, PlaceIdWherePurchased: dm.game.props.PlaceId, ProductId: req.id, CurrencyType: 'Robux', CurrencySpent: req.price ?? 0 };
    storage(dm).set(`${MARKET_PREFIX}receipt|${r.PurchaseId}`, JSON.stringify(r));
    dm.receiptsDue = true;
  } else storage(dm).set(ownedKey(req.kind, uid, req.id), String(Date.now()));
  return true;
}
/** The prompt closes (Cancel, or OK after buying): its Finished event fires. */
export function closePrompted(dm) {
  const req = dm.purchasing;
  if (!req) return;
  dm.purchasing = null;
  const svc = dm.service('MarketplaceService');
  if (req.kind === 'Product') dm.fire(svc, 'PromptProductPurchaseFinished', [req.player.props.UserId, req.id, req.bought]); // ("with a Player.UserId")
  else if (req.kind === 'Subscription' || req.kind === 'CancelSubscription') {
    if (req.kind === 'Subscription') dm.fire(svc, 'PromptSubscriptionPurchaseFinished', [req.player, req.id, req.bought]);
    // ("the server only attempts to check and update the status after the Subscription Purchase modal has been closed")
    if (req.bought) dm.fire(dm.service('Players'), 'UserSubscriptionStatusChanged', [req.player, req.id]);
  } else if (req.kind === 'Bundle') dm.fire(svc, 'PromptBundlePurchaseFinished', [req.player, req.id, req.bought]);
  else if (req.kind === 'Bulk') {
    const items = req.items.map(it => new LuaTable([['type', enumItem('MarketplaceProductType', it.kind === 'Bundle' ? 'AvatarBundle' : 'AvatarAsset')], ['id', String(it.id)], ['status', enumItem('MarketplaceItemPurchaseStatus', it.status || 'Success')]]));
    dm.fire(svc, 'PromptBulkPurchaseFinished', [req.player, enumItem('MarketplaceBulkPurchasePromptStatus', req.bought ? 'Completed' : 'Aborted'), new LuaTable([['RobuxSpent', 0], ['Items', req.bought ? items : []]])]);
  } else if (req.kind === 'RobloxSubscription') dm.fire(svc, 'PromptRobloxSubscriptionPurchaseFinished', [req.player, false]);
  else if (req.kind === 'Premium') dm.fire(svc, 'PromptPremiumPurchaseFinished', []);
  else if (req.kind === 'VIPServer') { /* ("does not report whether the user completed the purchase") */ }
  else if (req.kind === 'NotifyOptIn') dm.fire(dm.service('ExperienceNotificationService'), 'OptInPromptClosed', []);
  else if (req.kind === 'SaveCaptures') req.done(req.bought);
  else if (req.kind === 'ShareCapture') { if (req.sharing && req.sharing.then) req.sharing.then(ok => req.done(!!ok), () => req.done(false)); else req.done(req.bought); }
  else dm.fire(svc, req.kind === 'GamePass' ? 'PromptGamePassPurchaseFinished' : 'PromptPurchaseFinished', [req.player, req.id, req.bought]);
}
// Subscriptions: the place's own (dm.store.subscriptions: { id "EXP-…", name, description, icon, price in Robux }; OURS),
// bought with a test prompt as a pass is, and kept in this browser's storage. OURS: a period is 30 days
// (SubscriptionPeriod.Month); a subscription renews itself, paid, at each period's end until it's cancelled; a
// cancelled one lasts to the end of its period, then is Expired (SubscriberCancelled). No payment is ever pending.
const SUB_PERIOD = 30 * 86400e3, SUB_KEEP = 13; // (payment history: "up to one year")
const subKey = (userId, id) => `${MARKET_PREFIX}sub|${userId}|${id}`;
function subscriptionOf(dm, id, method) {
  if (typeof id !== 'string') throw new Error(`${method}: subscriptionId must be a string`);
  const s = ((dm.store && dm.store.subscriptions) || []).find(x => x.id === id);
  if (!s) throw new Error(`${method}: no subscription with id ${id} in this place`);
  return s;
}
// A user's record of one subscription ({ renewing, cancelled, cycles: newest first }), its renewals caught up to now.
function subRecord(dm, userId, id) {
  const st = storage(dm), raw = st.get(subKey(userId, id));
  if (!raw) return null;
  const r = JSON.parse(raw), now = Date.now();
  let n = 0;
  while (r.renewing && now >= r.cycles[0].end && n++ < 1000) r.cycles.unshift({ start: r.cycles[0].end, end: r.cycles[0].end + SUB_PERIOD, status: 'Paid' });
  if (n) { r.cycles.length = Math.min(r.cycles.length, SUB_KEEP); st.set(subKey(userId, id), JSON.stringify(r)); }
  return r;
}
const subState = r => !r ? 'NeverSubscribed' : Date.now() >= r.cycles[0].end ? 'Expired' : r.renewing ? 'SubscribedWillRenew' : 'SubscribedWillNotRenew';
const subscribed = r => subState(r).startsWith('Subscribed');
function subscribe(dm, userId, id) {
  const now = Date.now(), r = subRecord(dm, userId, id) || { cycles: [] };
  Object.assign(r, { renewing: true, cancelled: null });
  r.cycles.unshift({ start: now, end: now + SUB_PERIOD, status: 'Paid' }); r.cycles.length = Math.min(r.cycles.length, SUB_KEEP);
  storage(dm).set(subKey(userId, id), JSON.stringify(r));
}
function unsubscribe(dm, userId, id) {
  const r = subRecord(dm, userId, id);
  if (!r || !subscribed(r)) return;
  Object.assign(r, { renewing: false, cancelled: Date.now() });
  storage(dm).set(subKey(userId, id), JSON.stringify(r));
}
// A prompt of one of the newer kinds (Subscription, CancelSubscription, Bundle, Bulk, RobloxSubscription, Premium,
// VIPServer), to the page like the others. `unavailable`: there's no Roblox account or server here, so the prompt only
// says it can't be bought (as Roblox does for "Ineligible users").
function promptOther(self, player, req, method) {
  if (!isPlayer(player)) throw new Error(`${method}: the player must be a Player`);
  const dm = self.dm;
  if (player !== localPlayer(dm) || dm.purchasing) return [];
  dm.purchasing = Object.assign({ player, name: null, price: null, icon: '', owned: false, bought: false }, req);
  if (dm.hooks.purchase) dm.hooks.purchase(dm.purchasing);
  return [];
}
// ConfigService and ConfigSnapshot (classes/ConfigService.yaml, ConfigSnapshot.yaml): the experience's configs, a key and
// a value each, are the place's own (dm.store.configs: { id: key, value }, set in the editor's Store panel; OURS: Roblox
// keeps them on its site). GetConfigAsync and GetConfigForPlayerAsync give a snapshot of them as they are then;
// GetValue(key) is a testing value set with SetTestingValue when there is one, else the snapshot's (nil for a key it
// hasn't); Refresh reads them again and fires GetValueChangedSignal(key) for each key whose value changed.
// OURS: configs don't change while a place plays, so UpdateAvailable never fires, Outdated stays false and Error None;
// there are no experiments, so a player's snapshot is everyone's; "only game servers" isn't enforced (one machine).
const configValues = dm => new Map(((dm.store && dm.store.configs) || []).filter(c => typeof c.id === 'string' && c.id).map(c => [c.id, c.value]));
const configLua = v => v == null ? null : typeof v === 'object' ? fromJson(v) : v;
const configKey = (k, m) => { if (typeof k !== 'string') throw new Error(`${m}: key must be a string`); return k; };
function configSnapshot(svc) {
  const s = new Instance(svc.dm, 'ConfigSnapshot');
  s.props.Name = 'ConfigSnapshot'; s.service = svc; s.values = configValues(svc.dm);
  return s;
}
defineClass('ConfigSnapshot', 'Instance', {
  creatable: false,
  props: { Error: ['Enum.ConfigSnapshotErrorState', 'None'], Outdated: ['bool', false] },
  methods: {
    GetValue(self, key) {
      configKey(key, 'GetValue');
      const t = self.service && self.service.testValues;
      return [t && t.has(key) ? t.get(key) : configLua(self.values.get(key))];
    },
    GetValueChangedSignal(self, key) { return [new SignalRef(self, 'ValueChanged:' + configKey(key, 'GetValueChangedSignal'))]; },
    Refresh(self) {
      const old = self.values, now = configValues(self.dm);
      self.values = now;
      for (const k of new Set([...old.keys(), ...now.keys()])) if (JSON.stringify(old.get(k)) !== JSON.stringify(now.get(k))) self.dm.fire(self, 'ValueChanged:' + k, []);
      return [];
    },
  },
  events: ['UpdateAvailable'],
});
defineClass('ConfigService', 'Instance', {
  creatable: false, service: true,
  methods: {
    GetConfigAsync(self) { return self.dm.defer(self, [configSnapshot(self)]); },
    GetConfigForPlayerAsync(self, player) {
      if (!isPlayer(player)) throw new Error('GetConfigForPlayerAsync: player must be a Player');
      return self.dm.defer(self, [configSnapshot(self)]);
    },
    SetTestingValue(self, key, value) { (self.testValues || (self.testValues = new Map())).set(configKey(key, 'SetTestingValue'), value ?? null); return []; },
    ClearTestingValue(self, key) { if (self.testValues) self.testValues.delete(configKey(key, 'ClearTestingValue')); return []; },
  },
});
// CaptureService (classes/CaptureService.yaml, Capture.yaml, ScreenshotCapture.yaml, VideoCapture.yaml). The device side is
// web/runtime/captures.js (dm.hooks.capture, videoStart, videoStop, saveCaptures, shareCapture); the callbacks run in
// Luau (luau/lib_callbacks.h, over __CaptureShot, __VideoStart, __VideoStop, __SavePrompt, __SharePrompt and __CaptureDone).
// - CaptureScreenshot(onCaptureReady) and TakeScreenshotCaptureAsync(onCaptureReady, captureParams): CaptureBegan
//   (Screenshot) fires, and the screen is captured once its handlers have run and the screen has redrawn; then
//   CaptureEnded(Screenshot). The callback gets a temporary content id ("rbxtemp://N", which image properties show), or
//   an Enum.ScreenshotCaptureResult and a ScreenshotCapture (Content.fromObject shows it).
//   captureParams.UICaptureMode: None (the default) leaves the UI out; All draws the player's ScreenGuis over the view.
//   OURS: All leaves out BillboardGuis, SurfaceGuis and our own UI. UNSURE: whether CaptureScreenshot keeps the UI (here
//   it doesn't).
// - StartVideoCaptureAsync(onCaptureReady): records the 3D view until StopVideoCapture or 30 seconds. It returns an
//   Enum.VideoCaptureStartedResult (CapturingAlready while one records; NoDeviceSupport with no recorder). The callback
//   gets Success, or TimeLimitReached at 30 s, and a VideoCapture with its TimeLength. "captureParams is currently
//   non-operational".
// - PromptSaveCapturesToGallery(captures, resultCallback): the prompt card (web/runtime/purchases.js, kind
//   SaveCaptures). Save downloads them; OURS: the device's downloads stand in for the Captures gallery. The callback
//   gets each capture (content id or Capture) mapped to whether it was saved.
// - PromptShareCapture(content, launchData, onAccepted, onDenied): the prompt card (kind ShareCapture). Share uses the
//   device's share sheet with the file and launchData, or downloads it where there's none ("prompts them to download
//   the capture instead").
// Everything is on the client: with no local player these are errors. OURS: the gallery and upload calls aren't here.
defineClass('Capture', 'Instance', {
  creatable: false,
  props: { CaptureTime: ['DateTime', null], CaptureType: ['Enum.CaptureType', 'Screenshot'], FilePathString: ['string', ''], LocalId: ['string', ''], SourcePlaceId: ['number', 0], SourceUniverseId: ['number', 0] },
});
defineClass('ScreenshotCapture', 'Capture', { creatable: false });
defineClass('VideoCapture', 'Capture', { creatable: false, props: { TimeLength: ['number', 0] } });
// A capture the device made ({ url, mime, w, h, seconds }): its temporary id, and the Capture object when asked for.
function keepCapture(dm, type, shot, object) {
  const id = 'rbxtemp://' + dm.nextSequence++; // (one counter for every temporary id: registered animations' too)
  (dm.captures || (dm.captures = new Map())).set(id, { type, ...shot });
  if (!object) return id;
  const c = new Instance(dm, type === 'Video' ? 'VideoCapture' : 'ScreenshotCapture');
  Object.assign(c.props, { Name: c.ClassName, CaptureTime: new DateTimeV(Date.now()), CaptureType: type, LocalId: id, SourcePlaceId: dm.game.props.PlaceId || 0, SourceUniverseId: dm.game.props.GameId || 0 });
  if (type === 'Video') c.props.TimeLength = shot.seconds || 0;
  return c;
}
// The capture a content id, Content or Capture names (null when it isn't one of this session's).
function captureOf(dm, v) {
  if (v instanceof ContentV) v = v.kind === 'Object' ? v.object : v.uri;
  if (v instanceof Instance && isA(v.ClassName, 'Capture')) v = v.props.LocalId;
  const c = typeof v === 'string' && dm.captures && dm.captures.get(v);
  return c ? { id: v, ...c } : null;
}
// An event the next frame (a Luau wrapper connects to __CaptureDone just after the call that may fire it).
const later = (dm, inst, ev, args) => (dm.deferred || (dm.deferred = [])).push([inst, ev, args]);
function captureClient(self, method) { const me = localPlayer(self.dm); if (!me) throw new Error(`${method} can only be called from the client`); return me; }
defineClass('CaptureService', 'Instance', {
  creatable: false, service: true,
  methods: {
    // (written in Luau, luau/lib_callbacks.h; these stubs name them for the class table)
    CaptureScreenshot() { return []; }, TakeScreenshotCaptureAsync() { return []; }, StartVideoCaptureAsync() { return []; },
    PromptSaveCapturesToGallery() { return []; }, PromptShareCapture() { return []; },
    StopVideoCapture(self) { captureClient(self, 'StopVideoCapture'); if (self.dm.hooks.videoStop) self.dm.hooks.videoStop('Success'); return []; },
    // A screenshot: CaptureBegan now, then the device's picture; __CaptureDone(token, result, id or Capture).
    __CaptureShot(self, object, ui) {
      captureClient(self, object ? 'TakeScreenshotCaptureAsync' : 'CaptureScreenshot');
      const dm = self.dm, token = (dm.captureTokens = (dm.captureTokens || 0) + 1), type = enumItem('CaptureType', 'Screenshot');
      const done = (result, value) => { later(dm, self, 'CaptureEnded', [type]); later(dm, self, '__CaptureDone', [token, object ? enumItem('ScreenshotCaptureResult', result) : result, value ?? null]); };
      dm.fire(self, 'CaptureBegan', [type]);
      if (!dm.hooks.capture) { done('NoDeviceSupport'); return [token]; }
      dm.hooks.capture({ ui: !!ui }).then(shot => done('Success', keepCapture(dm, 'Screenshot', shot, object)), err => { console.warn('CaptureService', err); done('OtherError'); });
      return [token];
    },
    // A recording: started now (an Enum.VideoCaptureStartedResult, and the token its __CaptureDone will carry).
    __VideoStart(self) {
      captureClient(self, 'StartVideoCaptureAsync');
      const dm = self.dm;
      const res = r => enumItem('VideoCaptureStartedResult', r);
      if (dm.recording) return [res('CapturingAlready'), 0];
      if (!dm.hooks.videoStart) return [res('NoDeviceSupport'), 0];
      const token = (dm.captureTokens = (dm.captureTokens || 0) + 1), type = enumItem('CaptureType', 'Video');
      const started = dm.hooks.videoStart(30, (result, shot) => {
        dm.recording = null;
        dm.fire(self, 'CaptureEnded', [type]);
        dm.fire(self, '__CaptureDone', [token, enumItem('VideoCaptureResult', shot ? result : 'OtherError'), shot ? keepCapture(dm, 'Video', shot, true) : null]);
      });
      if (started !== 'Success') return [res(started), 0];
      dm.recording = token;
      dm.fire(self, 'CaptureBegan', [type]);
      return [res('Success'), token];
    },
    // The save prompt for these captures; __CaptureDone(token, saved) when it closes.
    __SavePrompt(self, list) {
      const me = captureClient(self, 'PromptSaveCapturesToGallery'), dm = self.dm;
      const items = (list instanceof LuaTable ? list.entries.map(([, v]) => v) : []).map(v => captureOf(dm, v)).filter(Boolean);
      const token = (dm.captureTokens = (dm.captureTokens || 0) + 1);
      if (!items.length || dm.purchasing) { later(dm, self, '__CaptureDone', [token, false]); return [token]; } // (OURS: one prompt at a time)
      dm.purchasing = { kind: 'SaveCaptures', player: me, name: items.length === 1 ? (items[0].type === 'Video' ? 'Video' : 'Screenshot') : `${items.length} captures`, price: null, icon: items.find(c => c.type === 'Screenshot')?.url || '', owned: false, bought: false, items, done: saved => dm.fire(self, '__CaptureDone', [token, saved]) };
      if (dm.hooks.purchase) dm.hooks.purchase(dm.purchasing);
      return [token];
    },
    // The share prompt for this capture; __CaptureDone(token, shared) when it closes.
    __SharePrompt(self, content, launchData) {
      const me = captureClient(self, 'PromptShareCapture'), dm = self.dm, item = captureOf(dm, content);
      const token = (dm.captureTokens = (dm.captureTokens || 0) + 1);
      if (!item || dm.purchasing) { later(dm, self, '__CaptureDone', [token, false]); return [token]; }
      dm.purchasing = { kind: 'ShareCapture', player: me, name: item.type === 'Video' ? 'Video' : 'Screenshot', price: null, icon: item.type === 'Screenshot' ? item.url : '', owned: false, bought: false, items: [item], launchData: launchData == null ? '' : String(launchData), done: shared => dm.fire(self, '__CaptureDone', [token, shared]) };
      if (dm.hooks.purchase) dm.hooks.purchase(dm.purchasing);
      return [token];
    },
  },
  events: ['CaptureBegan', 'CaptureEnded', 'UserCaptureSaved', '__CaptureDone'],
});
// ExperienceNotificationService (classes/ExperienceNotificationService.yaml): asking the local player to turn on the
// experience's notifications. PromptOptIn shows the prompt card (web/runtime/purchases.js, kind NotifyOptIn; one at a
// time with purchase prompts); OptInPromptClosed fires when it closes, either way. CanPromptOptInAsync: true until the
// player turns them on (kept in this browser, as test purchases are; the Store panel's Forget clears it).
// Both "always infer the local player" and run on the client: with no local player they're errors.
// OURS: no notifications are ever sent; there's no age check. UNSURE: what PromptOptIn does for a player who already
// turned them on (here, nothing shows and nothing fires).
const notifyKey = uid => `${MARKET_PREFIX}notify|${uid}`;
function notifyPlayer(self, method) {
  const me = localPlayer(self.dm);
  if (!me) throw new Error(`${method} can only be called from the client`);
  return me;
}
defineClass('ExperienceNotificationService', 'Instance', {
  creatable: false, service: true,
  methods: {
    CanPromptOptInAsync(self) { const me = notifyPlayer(self, 'CanPromptOptInAsync'); return self.dm.defer(self, [!storage(self.dm).get(notifyKey(me.props.UserId))]); },
    PromptOptIn(self) {
      const dm = self.dm, me = notifyPlayer(self, 'PromptOptIn');
      if (dm.purchasing || storage(dm).get(notifyKey(me.props.UserId))) return [];
      dm.purchasing = { kind: 'NotifyOptIn', player: me, name: String(dm.game.props.Name || 'This experience'), price: null, icon: '', owned: false, bought: false };
      if (dm.hooks.purchase) dm.hooks.purchase(dm.purchasing);
      return [];
    },
  },
  events: ['OptInPromptClosed'],
});
const dateOf = ms => ms == null ? null : new DateTimeV(ms);
function rankedItem(dm, type, id) { return new LuaTable([['ProductIdentifier', new LuaTable([['InfoType', enumItem('InfoType', type)], ['Id', id]])], ['ProductInfo', productInfo(dm, id, type)]]); }
const INFO_TYPES = { GamePass: 'passes', Product: 'products' };
// The local player's unresolved receipts, each to the Luau side once at a time (or acknowledged when no handler is set).
function deliverReceipts(dm) {
  const svc = dm.services.MarketplaceService, me = localPlayer(dm);
  if (!svc || !me) return;
  const st = storage(dm), pre = MARKET_PREFIX + 'receipt|', flying = svc.receiptsInFlight || (svc.receiptsInFlight = new Set());
  const handled = (svc.callbacksSet && svc.callbacksSet.has('ProcessReceipt')) || svc.receiptHandlers > 0;
  for (const k of st.keys().filter(k => k.startsWith(pre)).sort()) {
    const r = JSON.parse(st.get(k));
    if (r.PlayerId !== me.props.UserId || flying.has(r.PurchaseId)) continue; // ("The user must be on the server")
    if (!handled) { st.remove(k); continue; }
    flying.add(r.PurchaseId);
    dm.fire(svc, '__Receipt', [new LuaTable([['PurchaseId', r.PurchaseId], ['PlayerId', r.PlayerId], ['PlaceIdWherePurchased', r.PlaceIdWherePurchased], ['ReceiptType', enumItem('ReceiptType', 'DeveloperProduct')], ['ProductId', r.ProductId], ['CurrencyType', enumItem('CurrencyType', r.CurrencyType)], ['CurrencySpent', r.CurrencySpent]])]);
  }
}
function productInfo(dm, id, type) {
  const t = enumName(type) || 'Asset', item = t === 'Product' ? storeItem(dm, 'products', id) : t === 'GamePass' ? storeItem(dm, 'passes', id) : null;
  if (!item) throw new Error(`GetProductInfoAsync: no ${t === 'Product' ? 'developer product' : t === 'GamePass' ? 'pass' : t.toLowerCase()} with id ${id} in this place`);
  const when = isoTime(item.created), e = [['Name', String(item.name || '')]];
  if (item.description) e.push(['Description', String(item.description)]); // ("can be nil if blank")
  e.push(['PriceInRobux', item.price ?? 0], ['Created', when], ['Updated', isoTime(item.updated || item.created)], ['ContentRatingTypeId', 0], ['MinimumMembershipLevel', 0], ['IsPublicDomain', false], ['TargetId', id],
    ['Creator', new LuaTable([['CreatorType', 'User'], ['CreatorTargetId', 0], ['HasVerifiedBadge', false], ['Name', ''], ['Id', 0]])],
    ['IconImageAssetId', assetIdOf(item.icon)], ['IsForSale', true], ['IsLimited', false], ['IsLimitedUnique', false], ['IsNew', false], ['Sales', 0]);
  if (t === 'Product') e.push(['ProductId', id]);
  return new LuaTable(e);
}
defineClass('MarketplaceService', 'Instance', {
  creatable: false, service: true,
  methods: {
    PromptProductPurchase(self, player, id) { return promptPurchase(self, 'Product', player, id, 'PromptProductPurchase'); },
    PromptGamePassPurchase(self, player, id) { return promptPurchase(self, 'GamePass', player, id, 'PromptGamePassPurchase'); },
    PromptPurchase(self, player, id) { return promptPurchase(self, 'Asset', player, id, 'PromptPurchase'); },
    UserOwnsGamePassAsync(self, userId, id) { return self.dm.defer(self, [owns(self.dm, 'GamePass', userId, id)]); },
    PlayerOwnsAssetAsync(self, player, id) { if (!isPlayer(player)) throw new Error('PlayerOwnsAssetAsync: player must be a Player'); return self.dm.defer(self, [owns(self.dm, 'Asset', player.props.UserId, id)]); },
    PlayerOwnsAsset(self, player, id) { if (!isPlayer(player)) throw new Error('PlayerOwnsAsset: player must be a Player'); return self.dm.defer(self, [owns(self.dm, 'Asset', player.props.UserId, id)]); },
    GetProductInfoAsync(self, id, type) { return self.dm.defer(self, [productInfo(self.dm, id, type)]); },
    GetProductInfo(self, id, type) { return self.dm.defer(self, [productInfo(self.dm, id, type)]); },
    // (UNSURE, from memory: the page doesn't list an entry's fields.)
    GetDeveloperProductsAsync(self) {
      const items = ((self.dm.store && self.dm.store.products) || []).map(p => new LuaTable([['ProductId', p.id], ['DeveloperProductId', p.id], ['Name', String(p.name || '')], ['Description', String(p.description || '')], ['IconImageAssetId', assetIdOf(p.icon)], ['PriceInRobux', p.price ?? 0]]));
      return self.dm.defer(self, [standardPages(self.dm, items)]);
    },
    BindReceiptHandler() { return []; }, // (luau/lib_callbacks.h)
    // ---- subscriptions (OURS: the place's own; see subscriptionOf)
    PromptSubscriptionPurchase(self, user, id) {
      const sub = subscriptionOf(self.dm, id, 'PromptSubscriptionPurchase'), r = isPlayer(user) ? subRecord(self.dm, user.props.UserId, id) : null;
      return promptOther(self, user, { kind: 'Subscription', id, name: sub.name, price: sub.price ?? 0, icon: sub.icon || '', owned: subscribed(r) }, 'PromptSubscriptionPurchase'); // (already subscribed: "the prompt shows a message telling the user they're already subscribed")
    },
    PromptCancelSubscription(self, user, id) {
      const sub = subscriptionOf(self.dm, id, 'PromptCancelSubscription'), r = isPlayer(user) ? subRecord(self.dm, user.props.UserId, id) : null;
      return promptOther(self, user, { kind: 'CancelSubscription', id, name: sub.name, icon: sub.icon || '', unavailable: !r || !r.renewing || !subscribed(r) }, 'PromptCancelSubscription'); // (OURS: nothing to cancel says so)
    },
    GetUserSubscriptionStatusAsync(self, user, id) {
      if (!isPlayer(user)) throw new Error('GetUserSubscriptionStatusAsync: user must be a Player');
      subscriptionOf(self.dm, id, 'GetUserSubscriptionStatusAsync');
      const r = subRecord(self.dm, user.props.UserId, id);
      return self.dm.defer(self, [new LuaTable([['IsSubscribed', subscribed(r)], ['IsRenewing', subState(r) === 'SubscribedWillRenew']])]);
    },
    GetUserSubscriptionDetailsAsync(self, user, id) {
      if (!isPlayer(user)) throw new Error('GetUserSubscriptionDetailsAsync: user must be a Player');
      subscriptionOf(self.dm, id, 'GetUserSubscriptionDetailsAsync');
      const r = subRecord(self.dm, user.props.UserId, id), state = subState(r), e = [['SubscriptionState', enumItem('SubscriptionState', state)]];
      if (state === 'SubscribedWillRenew') e.push(['NextRenewTime', dateOf(r.cycles[0].end)]); // ("nil if the subscription will not renew, is Expired, or the user never subscribed")
      if (r && r.cancelled != null) e.push(['ExpireTime', dateOf(r.cycles[0].end)]); // ("nil if the subscription is not cancelled or the user never subscribed")
      if (state === 'Expired') e.push(['ExpirationDetails', new LuaTable([['ExpirationReason', enumItem('SubscriptionExpirationReason', 'SubscriberCancelled')]])]);
      return self.dm.defer(self, [new LuaTable(e)]);
    },
    GetUserSubscriptionPaymentHistoryAsync(self, user, id) {
      if (!isPlayer(user)) throw new Error('GetUserSubscriptionPaymentHistoryAsync: user must be a Player');
      subscriptionOf(self.dm, id, 'GetUserSubscriptionPaymentHistoryAsync');
      const r = subRecord(self.dm, user.props.UserId, id), year = Date.now() - 365 * 86400e3; // ("sorted from the most recent status to the least recent")
      return self.dm.defer(self, [(r ? r.cycles : []).filter(c => c.end > year).map(c => new LuaTable([['CycleStartTime', dateOf(c.start)], ['CycleEndTime', dateOf(c.end)], ['PaymentStatus', enumItem('SubscriptionPaymentStatus', c.status)]]))]);
    },
    GetSubscriptionProductInfoAsync(self, id) {
      const sub = subscriptionOf(self.dm, id, 'GetSubscriptionProductInfoAsync'), price = sub.price ?? 0;
      // (OURS: the price is in Robux, so DisplayPrice is too, and PriceTier is the price)
      return self.dm.defer(self, [new LuaTable([['Name', String(sub.name || '')], ['Description', String(sub.description || '')], ['IconImageAssetId', assetIdOf(sub.icon)], ['SubscriptionPeriod', enumItem('SubscriptionPeriod', 'Month')], ['DisplayPrice', `R$${price}`], ['DisplaySubscriptionPeriod', '/month'], ['SubscriptionProviderName', String(self.dm.game.props.Name || '')], ['IsForSale', true], ['PriceTier', price], ['PriceInRobux', price]])]);
    },
    // ---- Roblox's own memberships: there's no account here (Player.HasRobloxSubscription and MembershipType say so),
    // so their prompts say they can't be bought.
    PromptRobloxSubscriptionPurchase(self, user) { return promptOther(self, user, { kind: 'RobloxSubscription', name: 'Roblox Plus', unavailable: true }, 'PromptRobloxSubscriptionPurchase'); },
    PromptPremiumPurchase(self, player) { return promptOther(self, player, { kind: 'Premium', name: 'Premium', unavailable: true }, 'PromptPremiumPurchase'); },
    GetRobloxSubscriptionDetailsAsync(self, user) {
      if (!isPlayer(user)) throw new Error('GetRobloxSubscriptionDetailsAsync: user must be a Player');
      return self.dm.defer(self, [new LuaTable([['IsSubscribed', false], ['IsOriginExperience', false]])]); // (StartTime: "only returned if IsOriginExperience is true")
    },
    PromptVIPServerPurchase(self, player) { return promptOther(self, player, { kind: 'VIPServer', name: 'Private server', unavailable: true }, 'PromptVIPServerPurchase'); }, // (no servers here)
    // ---- bundles and bulk avatar purchases: Roblox's catalog isn't here, so the prompt shows the kind and id; buying one
    // makes it owned in this place, as PromptPurchase does for assets (OURS).
    PromptBundlePurchase(self, player, id) {
      if (typeof id !== 'number' || !Number.isFinite(id)) throw new Error('PromptBundlePurchase: bundleId must be a number');
      return promptOther(self, player, { kind: 'Bundle', id, owned: isPlayer(player) && owns(self.dm, 'Bundle', player.props.UserId, id) }, 'PromptBundlePurchase');
    },
    PlayerOwnsBundleAsync(self, player, id) { if (!isPlayer(player)) throw new Error('PlayerOwnsBundleAsync: player must be a Player'); return self.dm.defer(self, [owns(self.dm, 'Bundle', player.props.UserId, id)]); },
    PromptBulkPurchase(self, player, lineItems) {
      const list = idList(lineItems);
      if (!list) throw new Error('PromptBulkPurchase: lineItems must be an array');
      if (list.length > 20) throw new Error('PromptBulkPurchase: at most 20 items'); // ("A maximum of 20 items")
      const items = list.map((li, i) => {
        const m = li instanceof LuaTable ? new Map(li.entries) : null, type = m && enumName(m.get('Type')), id = m && +m.get('Id');
        if (type !== 'AvatarAsset' && type !== 'AvatarBundle') throw new Error(`PromptBulkPurchase: line item ${i + 1} needs a Type (Enum.MarketplaceProductType)`);
        if (!Number.isFinite(id)) throw new Error(`PromptBulkPurchase: line item ${i + 1} needs an Id`);
        const opts = idList(m.get('PurchaseOptions')) || [];
        if (opts.length > 1) throw new Error('PromptBulkPurchase: PurchaseOptions takes one entry'); // ("If more than one option is provided, the API throws an error")
        const ot = opts[0] instanceof LuaTable ? enumName(new Map(opts[0].entries).get('Type')) : null;
        if (ot === 'TimedOption') throw new Error('PromptBulkPurchase: PurchaseOption.TimedOption is no longer accepted');
        return { kind: type === 'AvatarBundle' ? 'Bundle' : 'Asset', id };
      });
      return promptOther(self, player, { kind: 'Bulk', items, name: `${items.length} item${items.length === 1 ? '' : 's'}` }, 'PromptBulkPurchase');
    },
    // ---- the Shop (OURS: the place's passes, then its developer products, in the store's order; nothing is
    // personalised). Choosing one prompts it as PromptGamePassPurchase / PromptProductPurchase do.
    OpenShop(self, player) {
      if (!isPlayer(player)) throw new Error('OpenShop: player must be a Player');
      const dm = self.dm;
      if (player !== localPlayer(dm) || dm.purchasing || !dm.hooks.shop) return [];
      const S = dm.store || {}, items = [...(S.passes || []).map(x => ({ kind: 'GamePass', ...x })), ...(S.products || []).map(x => ({ kind: 'Product', ...x }))];
      dm.hooks.shop(items.map(x => ({ kind: x.kind, id: x.id, name: x.name, price: x.price ?? 0, icon: x.icon || '', owned: x.kind === 'GamePass' && owns(dm, 'GamePass', player.props.UserId, x.id) })), it => promptPurchase(self, it.kind, player, it.id, 'OpenShop'));
      return [];
    },
    // RankProductsAsync: the products asked about, in the order given (OURS: nothing to personalise by).
    RankProductsAsync(self, ids) {
      const list = idList(ids);
      if (!list) throw new Error('RankProductsAsync: productIdentifiers must be an array');
      if (list.length > 50) throw new Error('RankProductsAsync: at most 50 products'); // ("up to 50 items")
      const out = list.map((pi, i) => {
        const m = pi instanceof LuaTable ? new Map(pi.entries) : null, type = m && enumName(m.get('InfoType')), id = m && m.get('Id');
        if (!INFO_TYPES[type]) throw new Error(`RankProductsAsync: item ${i + 1}'s InfoType must be GamePass or Product`);
        return rankedItem(self.dm, type, id);
      });
      return self.dm.defer(self, [out]);
    },
    // RecommendTopProductsAsync: the place's products of the types asked for, up to 50 (OURS: in the store's order).
    RecommendTopProductsAsync(self, types) {
      const list = idList(types);
      if (!list) throw new Error('RecommendTopProductsAsync: infoTypes must be an array');
      const out = [];
      for (const t of list.map(enumName)) {
        if (!INFO_TYPES[t]) throw new Error('RecommendTopProductsAsync: the InfoTypes are GamePass and Product');
        for (const x of (self.dm.store && self.dm.store[INFO_TYPES[t]]) || []) if (out.length < 50) out.push(rankedItem(self.dm, t, x.id));
      }
      return self.dm.defer(self, [out]);
    },
    __ReceiptDone(self, id, granted) { if (self.receiptsInFlight) self.receiptsInFlight.delete(id); if (granted) storage(self.dm).remove(`${MARKET_PREFIX}receipt|${id}`); return []; },
    __ReceiptHandlerBound(self) { self.receiptHandlers = (self.receiptHandlers || 0) + 1; self.dm.receiptsDue = true; return []; },
  },
  events: ['PromptGamePassPurchaseFinished', 'PromptProductPurchaseFinished', 'PromptPurchaseFinished', 'PromptSubscriptionPurchaseFinished', 'PromptBundlePurchaseFinished', 'PromptBulkPurchaseFinished', 'PromptRobloxSubscriptionPurchaseFinished', 'PromptPremiumPurchaseFinished', '__Receipt'],
  callbacks: ['ProcessReceipt'],
});

// BadgeService: the place's badges (dm.store.badges). AwardBadge "In order to successfully award a badge: The player must
// be presently connected ... must not already have the badge ... The badge must be awarded in a place that is part of
// the experience associated with the badge ... The badge must be enabled". OURS: those failures error, except already
// having it, which returns false (UNSURE); nothing checks the calling side. The local player's award shows a
// notification (runtime/notifications.js; OURS look) unless SetCore("BadgesNotificationsActive", false).
function badgeOf(dm, id, method) { const b = storeItem(dm, 'badges', id); if (!b) throw new Error(`${method}: badge ${id} isn't one of this place's badges`); return b; }
const hasBadge = (dm, userId, id) => storage(dm).get(BADGE_PREFIX + userId + '|' + id) !== null;
function awardBadge(dm, userId, id, method) {
  const p = playerByUserId(dm, userId);
  if (!p) throw new Error(`${method}: user ${userId} isn't in the game`);
  const b = badgeOf(dm, id, method);
  if (b.enabled === false) throw new Error(`${method}: badge ${id} isn't enabled`);
  if (hasBadge(dm, userId, id)) return false;
  storage(dm).set(BADGE_PREFIX + userId + '|' + id, String(Date.now()));
  if (p === localPlayer(dm) && dm.coreSettings.BadgesNotificationsActive !== false && dm.hooks.notify) dm.hooks.notify({ id: -(dm.badgeToasts = (dm.badgeToasts || 0) + 1), title: 'Badge earned', text: String(b.name || ''), icon: String(b.icon || ''), duration: 5, b1: '', b2: '' });
  return true;
}
defineClass('BadgeService', 'Instance', {
  creatable: false, service: true,
  methods: {
    AwardBadgeAsync(self, userId, id) { return self.dm.defer(self, [awardBadge(self.dm, userId, id, 'AwardBadgeAsync')]); },
    AwardBadge(self, userId, id) { return self.dm.defer(self, [awardBadge(self.dm, userId, id, 'AwardBadge')]); },
    UserHasBadgeAsync(self, userId, id) { return self.dm.defer(self, [hasBadge(self.dm, userId, id)]); },
    UserHasBadge(self, userId, id) { return self.dm.defer(self, [hasBadge(self.dm, userId, id)]); },
    CheckUserBadgesAsync(self, userId, ids) {
      const list = idList(ids);
      if (!list) throw new Error('CheckUserBadgesAsync: badgeIds must be an array');
      if (list.length > 10) throw new Error('CheckUserBadgesAsync: at most 10 badge ids at a time'); // ("batches of up to 10 badges")
      return self.dm.defer(self, [list.filter(id => hasBadge(self.dm, userId, id))]);
    },
    // GetUserBadgesAsync(user, badgeIds): for each badge owned, { BadgeId, AwardedDate } ("batches of up to 100 badges").
    GetUserBadgesAsync(self, userId, ids) {
      const list = idList(ids);
      if (!list) throw new Error('GetUserBadgesAsync: badgeIds must be an array');
      if (list.length > 100) throw new Error('GetUserBadgesAsync: at most 100 badge ids at a time');
      const st = storage(self.dm), got = [];
      for (const id of list) { const at = st.get(BADGE_PREFIX + userId + '|' + id); if (at !== null) got.push(new LuaTable([['BadgeId', id], ['AwardedDate', new DateTimeV(+at || 0)]])); }
      return self.dm.defer(self, [got]);
    },
    GetBadgeInfoAsync(self, id) {
      const b = badgeOf(self.dm, id, 'GetBadgeInfoAsync'), me = localPlayer(self.dm), n = me && hasBadge(self.dm, me.props.UserId, id) ? 1 : 0; // (OURS: the counts are this browser's)
      return self.dm.defer(self, [new LuaTable([['Name', String(b.name || '')], ['Description', String(b.description || '')], ['IconImageId', assetIdOf(b.icon)], ['IsEnabled', b.enabled !== false], ['AwardCount', n], ['PastDayAwardCount', n], ['Rarity', 0]])]);
    },
    IsDisabled(self, id) { return self.dm.defer(self, [badgeOf(self.dm, id, 'IsDisabled').enabled === false]); },
    IsLegal(self) { return self.dm.defer(self, [true]); }, // ("will always return true")
  },
});

// TeleportService. Studio's tests teleport within one experience; here places aren't an experience (OURS), so there's
// nowhere to go: TeleportAsync errors (the guide: "wrap TeleportAsync() in a protected call"); the deprecated calls,
// which "aren't supported in testing", fire TeleportInitFailed (Failure) the next frame.
const NOWHERE = 'there are no other places to teleport to here';
function teleportFailed(self, players, placeId) { for (const p of players) if (isPlayer(p)) nextFrame(self.dm, self, 'TeleportInitFailed', [p, enumItem('TeleportResult', 'Failure'), `Teleport to place ${placeId} failed: ${NOWHERE}`, placeId, null]); return []; }
const ROUTING = ['ReservedServerId', 'VipServerId', 'ReservedServerAccessCode', 'ServerInstanceId'];
defineClass('TeleportService', 'Instance', {
  creatable: false, service: true,
  methods: {
    TeleportAsync(self, placeId, players, options) {
      const list = idList(players);
      if (!list || !list.length || !list.every(isPlayer)) throw new Error('TeleportAsync: players must be a non-empty array of Players');
      if (options != null) {
        if (!(options instanceof Instance) || options.ClassName !== 'TeleportOptions') throw new Error('TeleportAsync: teleportOptions must be a TeleportOptions');
        if (ROUTING.filter(k => options.props[k]).length + (options.props.ShouldReserveServer ? 1 : 0) > 1) throw new Error('TeleportOptions: only one of ReservedServerId, VipServerId, ReservedServerAccessCode, ShouldReserveServer and ServerInstanceId may be set');
      }
      throw new Error(`TeleportAsync: ${NOWHERE} (place ${placeId})`);
    },
    Teleport(self, placeId, player) { return teleportFailed(self, [player ?? localPlayer(self.dm)], placeId); },
    TeleportToPlaceInstance(self, placeId, instanceId, player) { return teleportFailed(self, [player ?? localPlayer(self.dm)], placeId); },
    TeleportToSpawnByName(self, placeId, spawnName, player) { return teleportFailed(self, [player ?? localPlayer(self.dm)], placeId); },
    TeleportToPrivateServer(self, placeId, code, players) { return teleportFailed(self, idList(players) || [], placeId); },
    TeleportPartyAsync(self, placeId) { throw new Error(`TeleportPartyAsync: ${NOWHERE} (place ${placeId})`); },
    ReserveServer(self, placeId) { throw new Error(`ReserveServer: ${NOWHERE} (place ${placeId})`); },
    ReserveServerAsync(self, placeId) { throw new Error(`ReserveServerAsync: ${NOWHERE} (place ${placeId})`); },
    GetPlayerPlaceInstanceAsync() { throw new Error("GetPlayerPlaceInstanceAsync doesn't work in testing"); },
    GetLocalPlayerTeleportData() { return [null]; },
    SetTeleportGui(self, gui) { self.teleportGui = gui instanceof Instance ? gui : null; return []; },
    GetArrivingTeleportGui() { return [null]; },
    SetTeleportSetting(self, key, v) { (self.settings || (self.settings = new Map())).set(String(key), v); return []; },
    GetTeleportSetting(self, key) { return [self.settings && self.settings.has(String(key)) ? self.settings.get(String(key)) : null]; },
  },
  events: ['TeleportInitFailed', 'LocalPlayerArrivedFromTeleport'],
});
defineClass('TeleportOptions', 'Instance', {
  props: { ReservedServerId: ['string', ''], ServerInstanceId: ['string', ''], VipServerId: ['string', ''], ReservedServerAccessCode: ['string', ''], ShouldReserveServer: ['bool', false], ForcePublicServer: ['bool', false] },
  methods: { SetTeleportData(self, v) { self.data = v ?? null; return []; }, GetTeleportData(self) { return [self.data ?? null]; } },
});

// PolicyService:GetPolicyInfoForPlayerAsync: the documented keys; the values are OURS (a Studio default with no ads
// and no commerce).
defineClass('PolicyService', 'Instance', {
  creatable: false, service: true,
  methods: {
    GetPolicyInfoForPlayerAsync(self, player) {
      if (!isPlayer(player)) throw new Error('Instance was not a player');
      return self.dm.defer(self, [new LuaTable([['AreAdsAllowed', false], ['ArePaidRandomItemsRestricted', false], ['IsContentSharingAllowed', true], ['IsEligibleToPurchaseCommerceProduct', false], ['IsEligibleToPurchaseSubscription', false],
        ['IsPaidItemTradingAllowed', true], ['IsPhotoToAvatarAllowed', false], ['IsSubjectToChinaPolicies', false], ['AllowedExternalLinkReferences', []], ['IsEndlessContentLoadAllowed', true], ['IsEndlessContentAutoplayAllowed', true]])]);
    },
    CanViewBrandProjectAsync(self) { return self.dm.defer(self, [false]); },
  },
});
// GroupService: no groups here (OURS: no account): nobody is in one, and none can be looked up.
const noGroup = (method, id) => { throw new Error(`${method}: group ${id} not found`); };
defineClass('GroupService', 'Instance', {
  creatable: false, service: true,
  methods: {
    GetGroupsAsync(self) { return self.dm.defer(self, [[]]); },
    GetGroupInfoAsync(self, id) { return noGroup('GetGroupInfoAsync', id); },
    GetAlliesAsync(self, id) { return noGroup('GetAlliesAsync', id); },
    GetEnemiesAsync(self, id) { return noGroup('GetEnemiesAsync', id); },
    GetRolesInGroupAsync(self) { return self.dm.defer(self, [new LuaTable([['IsMember', false], ['Roles', []]])]); },
    PromptJoinAsync(self) { return self.dm.defer(self, [enumItem('GroupMembershipStatus', 'None')]); }, // ("If the player is ineligible")
  },
});
// SocialService: nobody to invite (OURS); a prompt shows nothing and reports closing the next frame.
defineClass('SocialService', 'Instance', {
  creatable: false, service: true,
  methods: {
    CanSendGameInviteAsync(self) { return self.dm.defer(self, [false]); },
    CanSendCallInviteAsync(self) { return self.dm.defer(self, [false]); },
    PromptGameInvite(self, player) { if (!isPlayer(player)) throw new Error('PromptGameInvite: player must be a Player'); nextFrame(self.dm, self, 'GameInvitePromptClosed', [player, []]); return []; },
    PromptPhoneBook(self, player) { if (!isPlayer(player)) throw new Error('PromptPhoneBook: player must be a Player'); nextFrame(self.dm, self, 'PhoneBookPromptClosed', [player]); return []; },
    ShowSelfView() { return []; }, HideSelfView() { return []; },
  },
  events: ['GameInvitePromptClosed', 'PhoneBookPromptClosed', 'CallInviteStateChanged', 'ShareSheetClosed'],
});
// MessagingService: PublishAsync / SubscribeAsync written in Luau (luau/lib_callbacks.h): this one server is the whole game.
defineClass('MessagingService', 'Instance', { creatable: false, service: true, methods: { PublishAsync() { return []; }, SubscribeAsync() { return []; } } });

// LogService: every line of output (print, warn, errors, its own methods) goes through dm.emit (makeHost), which keeps
// the history ("capped at a maximum of 512 entries") and fires MessageOut. Templates: "{key}" from the context; "{{"
// and "}}" are literal braces. Context values: Instances "as their full path", functions as " ", other non-primitive
// types by tostring (the binding's own), numeric keys as strings. OURS: Error and Log(MessageError) throw the rendered
// message (not yet the structured error table); no Logger (GetLogger).
const LOG_TYPES = ['MessageOutput', 'MessageWarning', 'MessageError', 'MessageInfo']; // (dm.emit's levels: 0 print, 1 warn, 2 error, 3 info)
function logContext(ctx) {
  if (!(ctx instanceof LuaTable)) return null;
  const out = new Map();
  for (const [k, v] of ctx.entries) {
    const key = String(k);
    if (typeof k === 'number' && out.has(key)) continue; // ("the explicit string key takes precedence")
    out.set(key, v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : v instanceof Instance ? methodOf('Instance', 'GetFullName')(v)[0] : v instanceof LuauFunction ? ' ' : v instanceof LuaTable ? v : String(v));
  }
  return out;
}
function renderLog(msg, ctx) {
  return String(msg).replace(/\{\{|\}\}|\{([^{}]*)\}/g, (m, k) => m === '{{' ? '{' : m === '}}' ? '}' : ctx && ctx.has(k) ? String(ctx.get(k)) : m);
}
function logVia(self, level, msg, ctx) {
  if (typeof msg !== 'string') throw new Error('LogService: message must be a string');
  const c = logContext(ctx), text = renderLog(msg, c);
  if (level === 2) throw new Error(text);
  self.dm.emit(text, level, c);
  return [];
}
defineClass('LogService', 'Instance', {
  creatable: false, service: true,
  methods: {
    GetLogHistory(self) { return [(self.dm.logHistory || []).map(e => new LuaTable([['message', e.message], ['messageType', enumItem('MessageType', LOG_TYPES[e.level])], ['timestamp', e.timestamp], ...(e.context ? [['context', new LuaTable([...e.context])]] : [])]))]; },
    ClearOutput(self) { self.dm.logHistory = []; if (self.dm.hooks.clearOutput) self.dm.hooks.clearOutput(); return []; },
    Output(self, msg, ctx) { return logVia(self, 0, msg, ctx); },
    Info(self, msg, ctx) { return logVia(self, 3, msg, ctx); },
    Warn(self, msg, ctx) { return logVia(self, 1, msg, ctx); },
    Error(self, msg, ctx) { return logVia(self, 2, msg, ctx); },
    Log(self, type, msg, ctx) { const i = LOG_TYPES.indexOf(enumName(type)); if (i < 0) throw new Error('LogService:Log: messageType must be an Enum.MessageType'); return logVia(self, i, msg, ctx); },
    GetLogger(self, name) { return [loggerFor(self.dm, null, name)]; },
    // GetLogHistoryAsync(user): "only available from a participant's client during a Team Test"; there's none here.
    GetLogHistoryAsync() { throw new Error('GetLogHistoryAsync is only available during a Team Test'); },
  },
  events: ['MessageOut'],
});
// Logger (classes/Logger.yaml): LogService:GetLogger(name) and Logger:GetLogger(name) give the logger at that dot-joined
// FullPath (the same one each time); a name must be non-empty, without "." or control characters. Its Output, Info,
// Warn, Error and Log go where LogService's structured logging goes (the output, GetLogHistory, LogService.MessageOut;
// templates and context alike), except that Error "does not throw"; then MessageOut(message, messageType, context) fires
// on it and on each logger above it. OURS: a Logger is an Instance here (Roblox's is an Object), kept for the session;
// no limit on live loggers or path length.
function loggerFor(dm, parent, name) {
  if (typeof name !== 'string' || !name || name.includes('.') || /[\x00-\x1f\x7f]/.test(name)) throw new Error('GetLogger: a logger\'s name must be non-empty, without "." or control characters');
  const path = (parent ? parent.props.FullPath + '.' : '') + name, reg = dm.loggers || (dm.loggers = new Map());
  let l = reg.get(path);
  if (!l) { l = new Instance(dm, 'Logger'); l.props.Name = name; l.props.FullPath = path; l.loggerParent = parent; reg.set(path, l); }
  return l;
}
function loggerLog(self, level, msg, ctx) {
  if (typeof msg !== 'string') throw new Error('Logger: message must be a string');
  const c = logContext(ctx), text = renderLog(msg, c);
  self.dm.emit(text, level, c);
  for (let l = self; l; l = l.loggerParent) self.dm.fire(l, 'MessageOut', [text, enumItem('MessageType', LOG_TYPES[level]), c ? new LuaTable([...c]) : null]);
  return [];
}
defineClass('Logger', 'Instance', {
  creatable: false,
  props: { FullPath: ['string', ''] },
  methods: {
    GetLogger(self, name) { return [loggerFor(self.dm, self, name)]; },
    Output(self, msg, ctx) { return loggerLog(self, 0, msg, ctx); },
    Info(self, msg, ctx) { return loggerLog(self, 3, msg, ctx); },
    Warn(self, msg, ctx) { return loggerLog(self, 1, msg, ctx); },
    Error(self, msg, ctx) { return loggerLog(self, 2, msg, ctx); },
    Log(self, type, msg, ctx) { const i = LOG_TYPES.indexOf(enumName(type)); if (i < 0) throw new Error('Logger:Log: messageType must be an Enum.MessageType'); return loggerLog(self, i, msg, ctx); },
  },
  events: ['MessageOut'],
});

// LocalizationService: the browser's locale, lower-case ("en-us" when there's none; OURS); the region is the locale's
// (OURS: Roblox geolocates the IP). Not yet: translators and LocalizationTables.
const localeOf = dm => String((dm.hooks.locale && dm.hooks.locale()) || 'en-us').toLowerCase();
// Localization (classes/LocalizationService.yaml, LocalizationTable.yaml, Translator.yaml):
// - A LocalizationTable's entries: Key (unique when set), Source, Context (a full name), Example, Values (locale ->
//   text); "at least either Key or Source must be non-empty"; "No two entries can have the same Key, Source, and
//   Context". An entry is found by its Key when one is given, else by Source and Context. Locales are kept lower case.
// - A Translator searches its tables in order: LocalizationTable:GetTranslator, that table then "ancestor tables";
//   LocalizationService's, its tables (depth first, in child order). Translate(context, text): an entry with that Source
//   whose Context matches the context's full name "backwards from the end" (contextScore: the longest wins), else one
//   with no Context; its text for the locale, or for its language ("es" for "es-es"; OURS), else the text itself.
//   FormatByKey(key, args): the entry with that Key, its text for the locale (else its language, else its Source: "the
//   Source value can be used as a translation for SourceLocaleId"), {1}, {2} filled from an array or {name} from a
//   dictionary (OURS: a ":int" after a name rounds down, ":fixed" gives 2 places, other types as text); errors as the
//   docs list. No cloud tables here: the Async getters just yield once.
// - Not yet: automatic translation of GUI text (AutoLocalize) when the player's locale differs from the source.
const lc = s => String(s ?? '').toLowerCase();
const locEntries = t => t.locEntries || (t.locEntries = []);
function locFind(t, key, source, context) {
  const E = locEntries(t);
  return key ? E.find(e => e.Key === key) : E.find(e => !e.Key && e.Source === source && e.Context === context) || E.find(e => e.Source === source && e.Context === context);
}
function locEntry(t, key, source, context, create) {
  key = String(key ?? ''); source = String(source ?? ''); context = String(context ?? '');
  let e = locFind(t, key, source, context);
  if (!e && create) { if (!key && !source) throw new Error('LocalizationTable: an entry needs a Key or a Source'); e = { Key: key, Source: source, Context: context, Example: '', Values: {} }; locEntries(t).push(e); }
  return e;
}
function locCheck(t) {
  const keys = new Set(), triples = new Set();
  for (const e of locEntries(t)) {
    if (!e.Key && !e.Source) throw new Error('LocalizationTable: an entry needs a Key or a Source');
    if (e.Key) { if (keys.has(e.Key)) throw new Error(`LocalizationTable: the key "${e.Key}" is used twice`); keys.add(e.Key); }
    const tr = `${e.Key}\u0000${e.Source}\u0000${e.Context}`;
    if (triples.has(tr)) throw new Error('LocalizationTable: two entries with the same Key, Source and Context'); triples.add(tr);
  }
}
const locText = (e, locale, sourceLocale) => { const L = lc(locale), lang = L.split('-')[0]; return e.Values[L] ?? e.Values[lang] ?? (L === lc(sourceLocale) || lang === lc(sourceLocale).split('-')[0] ? (e.Source || null) : null); };
// How well an entry's Context fits a full name, "matching backwards from the end": the number of its names that match
// the full name's last ones (OURS: case aside, as the docs' own example writes "workspace."); 0 for no Context; -1 when
// it doesn't fit.
function contextScore(full, ctx) {
  if (!ctx) return 0;
  const a = full.split('.'), b = ctx.split('.');
  if (!full || b.length > a.length) return -1;
  for (let i = 1; i <= b.length; i++) if (lc(a[a.length - i]) !== lc(b[b.length - i])) return -1;
  return b.length;
}
function makeTranslator(dm, tables, locale) { const tr = new Instance(dm, 'Translator'); tr.props.Name = 'Translator'; tr.props.LocaleId = lc(locale); tr.tables = tables; return tr; }
function serviceTables(dm) { const out = [], walk = i => { for (const c of i.children) { if (c.ClassName === 'LocalizationTable') out.push(c); walk(c); } }; walk(dm.service('LocalizationService')); return out; }
function formatLocalized(text, args) {
  const names = [...text.matchAll(/\{([^{}:]+)(?::([A-Za-z]+))?\}/g)];
  if (!names.length) return text;
  const numbered = names.every(m => /^\d+$/.test(m[1]));
  if (!(args instanceof LuaTable)) throw new Error('FormatByKey: the format string has parameters; args must be a table');
  const list = args.list(), dict = new Map(args.entries.filter(([k]) => typeof k === 'string'));
  if (numbered && !list.length && dict.size) throw new Error('FormatByKey: numbered parameters want an array of args');
  if (!numbered && !dict.size) throw new Error('FormatByKey: named parameters want a table of key-value args');
  return text.replace(/\{([^{}:]+)(?::([A-Za-z]+))?\}/g, (m, name, ty) => {
    const v = numbered ? list[+name - 1] : dict.get(name);
    if (v === undefined || v === null) throw new Error(`FormatByKey: no value for {${name}}`);
    const t = lc(ty);
    if (t === 'int' && typeof v === 'number') return String(Math.floor(v));
    if (t === 'fixed' && typeof v === 'number') return v.toFixed(2);
    return typeof v === 'number' ? String(v) : v instanceof Instance ? v.props.Name : String(v);
  });
}
defineClass('LocalizationTable', 'Instance', {
  props: { SourceLocaleId: ['string', 'en-us'] },
  methods: {
    GetEntries(self) { return [locEntries(self).map(e => new LuaTable([['Key', e.Key], ['Source', e.Source], ['Context', e.Context], ['Example', e.Example], ['Values', new LuaTable(Object.entries(e.Values))]]))]; },
    SetEntries(self, list) {
      if (!(list instanceof LuaTable)) throw new Error('SetEntries: entries must be an array of dictionaries');
      const old = self.locEntries;
      self.locEntries = list.list().map(d => {
        if (!(d instanceof LuaTable)) throw new Error('SetEntries: each entry must be a dictionary');
        const g = k => { const f = d.entries.find(([x]) => x === k); return f ? f[1] : undefined; }, vals = g('Values');
        const Values = {}; if (vals instanceof LuaTable) for (const [k, v] of vals.entries) if (typeof k === 'string') Values[lc(k)] = String(v);
        return { Key: String(g('Key') ?? ''), Source: String(g('Source') ?? ''), Context: String(g('Context') ?? ''), Example: String(g('Example') ?? ''), Values };
      });
      try { locCheck(self); } catch (err) { self.locEntries = old; throw err; }
      return [];
    },
    GetTranslator(self, locale) { const tables = []; for (let a = self; a; a = a.parent) if (a.ClassName === 'LocalizationTable') tables.push(a); return [makeTranslator(self.dm, tables, locale)]; },
    RemoveEntry(self, key, source, context) { const e = locEntry(self, key, source, context, false); if (e) self.locEntries = locEntries(self).filter(x => x !== e); return []; },
    RemoveEntryValue(self, key, source, context, locale) { const e = locEntry(self, key, source, context, false); if (e) delete e.Values[lc(locale)]; return []; },
    RemoveTargetLocale(self, locale) { for (const e of locEntries(self)) delete e.Values[lc(locale)]; return []; },
    SetEntryValue(self, key, source, context, locale, text) { locEntry(self, key, source, context, true).Values[lc(locale)] = String(text ?? ''); return []; },
    SetEntryExample(self, key, source, context, ex) { locEntry(self, key, source, context, true).Example = String(ex ?? ''); return []; },
    SetEntryContext(self, key, source, context, v) { const e = locEntry(self, key, source, context, true), was = e.Context; e.Context = String(v ?? ''); try { locCheck(self); } catch (err) { e.Context = was; throw err; } return []; },
    SetEntryKey(self, key, source, context, v) { const e = locEntry(self, key, source, context, true), was = e.Key; e.Key = String(v ?? ''); try { locCheck(self); } catch (err) { e.Key = was; throw err; } return []; },
    SetEntrySource(self, key, source, context, v) { const e = locEntry(self, key, source, context, true), was = e.Source; e.Source = String(v ?? ''); try { locCheck(self); } catch (err) { e.Source = was; throw err; } return []; },
  },
});
defineClass('Translator', 'Instance', {
  creatable: false,
  props: { LocaleId: ['string', 'en-us'] },
  methods: {
    Translate(self, context, text) {
      text = String(text ?? '');
      const full = context instanceof Instance ? methodOf('Instance', 'GetFullName')(context)[0] : '';
      for (const t of self.tables || []) {
        let best = null, bestLen = -1;
        for (const e of locEntries(t)) {
          if (e.Source !== text) continue;
          const len = contextScore(full, e.Context);
          if (len > bestLen) { best = e; bestLen = len; }
        }
        const out = best && locText(best, self.props.LocaleId, t.props.SourceLocaleId);
        if (out != null) return [out];
      }
      return [text];
    },
    FormatByKey(self, key, args) {
      for (const t of self.tables || []) {
        const e = locEntries(t).find(x => x.Key === String(key));
        const out = e && locText(e, self.props.LocaleId, t.props.SourceLocaleId);
        if (out != null) return [formatLocalized(out, args)];
      }
      throw new Error(`FormatByKey: no LocalizationTable has a value for key "${key}"`);
    },
  },
});
defineClass('LocalizationService', 'Instance', {
  creatable: false, service: true,
  props: { RobloxLocaleId: ['string', 'en-us'], SystemLocaleId: ['string', 'en-us'] },
  methods: {
    GetCountryRegionForPlayerAsync(self, player) { if (!isPlayer(player)) throw new Error('GetCountryRegionForPlayerAsync: player must be a Player'); const m = /-([a-z]{2})$/.exec(localeOf(self.dm)); return self.dm.defer(self, [m ? m[1].toUpperCase() : 'US']); },
    GetTranslatorForPlayer(self, player) { if (!isPlayer(player)) throw new Error('GetTranslatorForPlayer: player must be a Player'); return [makeTranslator(self.dm, serviceTables(self.dm), player.props.LocaleId || localeOf(self.dm))]; },
    GetTranslatorForPlayerAsync(self, player) { if (!isPlayer(player)) throw new Error('GetTranslatorForPlayerAsync: player must be a Player'); return self.dm.defer(self, [makeTranslator(self.dm, serviceTables(self.dm), player.props.LocaleId || localeOf(self.dm))]); },
    GetTranslatorForLocaleAsync(self, locale) { return self.dm.defer(self, [makeTranslator(self.dm, serviceTables(self.dm), locale)]); },
    // GetTableEntries(instance?): the tables searched for it (a RootLocalizationTable on it or an ancestor, then the
    // service's), each as GetEntries gives them.
    GetTableEntries(self, inst) {
      const tables = [];
      for (let a = inst instanceof Instance ? inst : null; a; a = a.parent) { const r = a.props.RootLocalizationTable; if (r && r.ClassName === 'LocalizationTable' && !tables.includes(r)) tables.push(r); }
      for (const t of serviceTables(self.dm)) if (!tables.includes(t)) tables.push(t);
      return [tables.map(t => CLASSES.LocalizationTable.methods.GetEntries(t)[0])];
    },
    GetCorescriptLocalizations() { return [[]]; },
  },
});
// VRService, HapticService, GamepadService: no headset, no motors, no gamepad cursor drawn (OURS).
// VRService's settings (classes/VRService.yaml; defaults from the page where it gives them: ControllerModels Transparent,
// FadeOutViewOnCollision true, LaserPointer Pointer; OURS: AutomaticScaling World, AvatarGestures false, GuiInputUserCFrame
// Head, each touchpad Touch): kept, as no VR device is ever present here (VREnabled false). SetTouchpadMode fires
// TouchpadModeChanged(pad, mode) when it changes one.
defineClass('VRService', 'Instance', {
  creatable: false, service: true,
  props: { VREnabled: ['bool', false], AutomaticScaling: ['Enum.VRScaling', 'World'], AvatarGestures: ['bool', false], ControllerModels: ['Enum.VRControllerModelMode', 'Transparent'], FadeOutViewOnCollision: ['bool', true],
    GuiInputUserCFrame: ['Enum.UserCFrame', 'Head'], LaserPointer: ['Enum.VRLaserPointerMode', 'Pointer'], ThirdPersonFollowCamEnabled: ['bool', false] },
  methods: { GetUserCFrameEnabled() { return [false]; }, GetUserCFrame() { return [new CF()]; }, RecenterUserHeadCFrame() { return []; }, RequestNavigation() { return []; },
    GetTouchpadMode(self, pad) { const p = enumName(pad); if (!(p in ENUMS.VRTouchpad)) throw new Error('Unable to cast value to VRTouchpad'); return [enumItem('VRTouchpadMode', (self.touchpads || {})[p] || 'Touch')]; },
    SetTouchpadMode(self, pad, mode) {
      const p = enumName(pad), m = enumName(mode);
      if (!(p in ENUMS.VRTouchpad)) throw new Error('Unable to cast value to VRTouchpad');
      if (!(m in ENUMS.VRTouchpadMode)) throw new Error('Unable to cast value to VRTouchpadMode');
      const t = self.touchpads || (self.touchpads = {});
      if ((t[p] || 'Touch') !== m) { t[p] = m; self.dm.fire(self, 'TouchpadModeChanged', [enumItem('VRTouchpad', p), enumItem('VRTouchpadMode', m)]); }
      return [];
    } },
  events: ['NavigationRequested', 'TouchpadModeChanged', 'UserCFrameChanged', 'UserCFrameEnabled'],
});
// HapticService (classes/HapticService.yaml): a gamepad's motors (runtime/gamepad.js, through runtime/input.js); GetMotor
// "will not return anything if SetMotor() has not been called prior". OURS: no phone vibration, no VR hands.
// HapticEffect (classes/HapticEffect.yaml): a rumble on the local player's devices (runtime/haptics.js). Type picks the
// waveform: Custom is SetWaveformKeys' FloatCurveKeys (times in milliseconds, values 0 to 1; written in Luau,
// luau/lib_callbacks.h), the others ours (HAPTIC_WAVES: short and light for UIHover, crisp for UIClick, three pulses
// for UINotification, a long strong fade for GameplayExplosion, a sharp shorter one for GameplayCollision). Play starts
// it from the beginning, Stop ends it (no Ended); Looped repeats it; Ended fires at its end otherwise. Position and
// Radius weigh the motors (OURS: a gamepad's Large motor at X -0.5 and Small at X 0.5, each full within Radius of
// Position and fading to nothing a Radius further). UNSURE: the defaults (Type UIClick, Radius 1).
export const HAPTIC_WAVES = {
  UIHover: [[0, 0.25, 'Constant'], [30, 0, 'Constant']], UIClick: [[0, 0.6, 'Constant'], [45, 0, 'Constant']],
  UINotification: [[0, 0.7, 'Constant'], [80, 0, 'Constant'], [160, 0.7, 'Constant'], [240, 0, 'Constant'], [320, 0.7, 'Constant'], [400, 0, 'Constant']],
  GameplayExplosion: [[0, 1, 'Linear'], [700, 0, 'Linear']], GameplayCollision: [[0, 0.9, 'Linear'], [250, 0, 'Linear']],
};
export function hapticKeys(fx) {
  const type = enumName(fx.props.Type);
  return type === 'Custom' ? (fx.curveKeys || []) : (HAPTIC_WAVES[type] || []).map(([t, v, mode]) => ({ t, v, mode, lt: null, rt: null }));
}
defineClass('HapticEffect', 'Instance', {
  props: { Type: ['Enum.HapticEffectType', 'UIClick'], Looped: ['bool', false], Position: ['Vector3', [0, 0, 0]], Radius: ['number', 1] },
  methods: {
    Play(self) { self.hapticStart = self.dm.clock || 0; self.dm.haptics = (self.dm.haptics || new Set()).add(self); return []; },
    Stop(self) { self.hapticStart = null; if (self.dm.haptics) self.dm.haptics.delete(self); return []; },
    SetWaveformKeys() { return []; }, GetWaveformKeys() { return []; }, // (written in Luau: luau/lib_callbacks.h; these stubs name them)
    __HapticKeys(self) {
      if (enumName(self.props.Type) !== 'Custom') throw new Error('HapticEffect.Type is not Custom');
      return [(self.curveKeys || []).map(k => [k.t, k.v, k.mode, k.lt, k.rt])];
    },
    __HapticSetKeys(self, list) {
      const raw = list instanceof LuaTable ? list.entries.map(([, v]) => v) : list;
      self.curveKeys = sortedKeys(raw.map(e => { const a = e instanceof LuaTable ? e.entries.map(([, v]) => v) : e; if (typeof a[0] !== 'number' || typeof a[1] !== 'number') throw new Error('SetWaveformKeys: each key must be a FloatCurveKey'); const m = enumName(a[2]); return { t: a[0], v: Math.max(0, Math.min(1, a[1])), mode: MODES.includes(m) ? m : 'Cubic', lt: typeof a[3] === 'number' ? a[3] : null, rt: typeof a[4] === 'number' ? a[4] : null }; }));
      return [];
    },
  },
  events: ['Ended'],
});
defineClass('HapticService', 'Instance', { creatable: false, service: true, methods: {
  IsVibrationSupported(self, t) { return [!!uis(self, 'vibrationSupported', enumName(t))]; },
  IsMotorSupported(self, t, m) { return [!!uis(self, 'motorSupported', enumName(t), enumName(m))]; },
  SetMotor(self, t, m, ...v) { uis(self, 'setMotor', enumName(t), enumName(m), +v[0] || 0); return []; },
  GetMotor(self, t, m) { const v = uis(self, 'getMotor', enumName(t), enumName(m)); return v === undefined ? [] : [v]; },
} });
defineClass('GamepadService', 'Instance', {
  creatable: false, service: true,
  props: { GamepadCursorEnabled: ['bool', false] },
  methods: { EnableGamepadCursor(self) { self.props.GamepadCursorEnabled = true; self.dm.notify(self, 'GamepadCursorEnabled'); return []; }, DisableGamepadCursor(self) { self.props.GamepadCursorEnabled = false; self.dm.notify(self, 'GamepadCursorEnabled'); return []; } },
});
// AnalyticsService: its events report to the Creator Dashboard; there's none here, so they're accepted and dropped.
// GetPlayerSegmentsAsync (classes/AnalyticsService.yaml): "If segment data is unavailable, this method does not throw.
// Instead, it returns HasData = false and all enum fields are set to Unknown": so it always is here (no segment data
// leaves Roblox); it yields a frame. An argument that isn't a Player is an error.
const SEGMENTS = { ActivePayerStatus: 'ActivePayerStatus', WhenUserFirstPlayed: 'WhenUserFirstPlayed', PlatformSpenderStatus: 'PlayerPlatformSpenderStatus', ExperienceActivationStatus: 'ExperienceActivationStatus', EngagementLevel: 'EngagementLevel', PlatformActivationStatus: 'PlayerPlatformActivationStatus', UserNewReturningStatus: 'UserNewReturningStatus', UserAcquisitionSource: 'UserAcquisitionSource' };
defineClass('AnalyticsService', 'Instance', {
  creatable: false, service: true,
  methods: {
    ...Object.fromEntries(['LogCustomEvent', 'LogEconomyEvent', 'LogFunnelStepEvent', 'LogOnboardingFunnelStepEvent', 'LogProgressionEvent', 'LogProgressionStartEvent', 'LogProgressionCompleteEvent', 'LogProgressionFailEvent', 'LogJourneyEvent'].map(n => [n, () => []])),
    GetPlayerSegmentsAsync(self, player) {
      if (!(player instanceof Instance) || player.ClassName !== 'Player') throw new Error('GetPlayerSegmentsAsync: a Player was expected');
      return self.dm.defer(self, [new LuaTable([['HasData', false], ...Object.entries(SEGMENTS).map(([k, e]) => [k, enumItem(e, 'Unknown')])])]);
    },
  },
});
// Actor (classes/Actor.yaml): a Model whose scripts may use task.synchronize / desynchronize (Parallel Luau; OURS: they
// run serially, as every script here does). Its messages (SendMessage, BindToMessage, BindToMessageParallel) and
// SharedTableRegistry are written in Luau (luau/lib_callbacks.h); these are the stubs the VM replaces.
defineClass('Actor', 'Model', { methods: { SendMessage() { return []; }, BindToMessage() { return [null]; }, BindToMessageParallel() { return [null]; } } });
defineClass('SharedTableRegistry', 'Instance', { creatable: false, service: true, methods: { GetSharedTable() { return [null]; }, SetSharedTable() { return []; } } });
// StarterGear: "a child of each Player object"; "When a player spawns, the contents of that player's StarterGear is
// copied into the player's Backpack" (runtime/players.js; OURS: after StarterPack's).
defineClass('StarterGear', 'Instance', { props: { Loaded: ['bool', false] } }); // (Loaded: in the API dump, read-only, undescribed)

// ContentProvider:PreloadAsync(list, callback?) "Yields until all of the assets ... have loaded": here it resumes the
// next frame (OURS: the runtime loads what it can on its own; nothing is fetched from Roblox). RequestQueueSize 0.
// ContentProvider (classes/ContentProvider.yaml). PreloadAsync(list, callback) (luau/lib_callbacks.h, over __PreloadStart
// and __PreloadWait): the content each item links to (a string is a content id; an Instance, the content its properties
// and its descendants' name; UNSURE: descendants) is fetched by the page (dm.hooks.fetchAsset; a Roblox asset id fails
// here: the asset gate). It yields until every one has finished, and the callback runs for each as it finishes with the
// id and its "final Enum.AssetFetchStatus". SurfaceAppearance and MaterialVariant are skipped ("not supported"). A
// failure warns in the output and fires AssetFetchFailed; "The method itself will not error". GetAssetFetchStatus(id):
// None until asked for, then Loading, then Success or Failure; GetAssetFetchStatusChangedSignal(id) fires with the new
// status. RequestQueueSize: the fetches still going. OURS: only PreloadAsync fetches count (the page's own loading of an
// image or a sound doesn't), and a finished fetch isn't made again (a failed one is, when asked again).
const NO_PRELOAD = new Set(['SurfaceAppearance', 'MaterialVariant']);
const CONTENT_ID = /^(rbxassetid:\/\/|rbxasset:\/\/|rbxthumb:\/\/|rbxhttp:\/\/|https?:\/\/|data:|assets\/|\.{1,2}\/)|\.(png|jpe?g|webp|gif|glb|gltf|mp3|ogg|wav|m4a)$/i;
function contentIdsOf(inst, out) {
  if (NO_PRELOAD.has(inst.ClassName)) return;
  for (const p of propertiesOf(inst.ClassName)) {
    const v = inst.props[p.name];
    if (v instanceof ContentV) { if (v.kind === 'Uri' && v.uri) out.add(v.uri); }
    else if (p.type === 'string' && typeof v === 'string' && v && CONTENT_ID.test(v.trim())) out.add(v.trim());
  }
  for (const c of inst.children) contentIdsOf(c, out);
}
function fetchStatus(dm, id, status) {
  const S = dm.assetFetch || (dm.assetFetch = new Map()), cp = dm.service('ContentProvider');
  const was = S.get(id);
  S.set(id, { ...(was || {}), status });
  if (!was || was.status !== status) dm.fire(cp, 'FetchStatusChanged:' + id, [enumItem('AssetFetchStatus', status)]);
  dm.set(cp, 'RequestQueueSize', [...S.values()].filter(r => r.status === 'Loading').length);
}
// One asset's fetch (shared by everyone asking while it runs): resolves to Success or Failure.
function fetchAsset(dm, id) {
  const S = dm.assetFetch || (dm.assetFetch = new Map()), r = S.get(id);
  if (r && r.status === 'Success') return Promise.resolve('Success');
  if (r && r.status === 'Loading' && r.promise) return r.promise;
  fetchStatus(dm, id, 'Loading');
  const promise = Promise.resolve(dm.hooks.fetchAsset ? dm.hooks.fetchAsset(id) : false).then(ok => !!ok, () => false).then(ok => {
    const status = ok ? 'Success' : 'Failure';
    fetchStatus(dm, id, status);
    if (!ok) { const m = `ContentProvider: failed to load ${id}`; if (dm.output) dm.output(m, 1); else console.warn(m); dm.fire(dm.service('ContentProvider'), 'AssetFetchFailed', [id]); }
    return status;
  });
  S.get(id).promise = promise;
  return promise;
}
defineClass('ContentProvider', 'Instance', {
  creatable: false, service: true,
  props: { RequestQueueSize: ['number', 0], BaseUrl: ['string', 'https://www.roblox.com/'] },
  methods: {
    PreloadAsync() { return []; }, // (written in Luau: luau/lib_callbacks.h; this stub names it for the class table)
    __PreloadStart(self, list) {
      const items = list instanceof LuaTable ? list.list() : Array.isArray(list) ? list : null;
      if (!items) throw new Error('PreloadAsync: contentIdList must be an array');
      const ids = new Set();
      for (const it of items) {
        if (it instanceof Instance) contentIdsOf(it, ids);
        else if (it instanceof ContentV) { if (it.kind === 'Uri' && it.uri) ids.add(it.uri); }
        else if (typeof it === 'string' && it) ids.add(it);
      }
      const dm = self.dm, token = dm.nextPreload = (dm.nextPreload || 0) + 1, S = dm.assetFetch || new Map();
      // Loaded already: its step next frame (dm.deferred, after the Luau side has connected to __PreloadStep). The rest:
      // each step as its fetch ends. With nothing left to fetch, the wait ends next frame too (a Promise would wait for
      // the page's next task).
      const step = (id, st) => [self, '__PreloadStep', [token, id, enumItem('AssetFetchStatus', st)]];
      const pending = [];
      for (const id of ids) { const r = S.get(id); if (r && r.status === 'Success') (dm.deferred || (dm.deferred = [])).push(step(id, 'Success')); else pending.push(fetchAsset(dm, id).then(st => dm.fire(...step(id, st)))); }
      (self.preloads || (self.preloads = new Map())).set(token, pending.length ? Promise.all(pending) : null);
      return [token];
    },
    __PreloadWait(self, token) {
      if (!self.preloads || !self.preloads.has(token)) return [];
      const p = self.preloads.get(token); self.preloads.delete(token);
      return p ? self.dm.async(self, p.then(() => [])) : self.dm.defer(self, []);
    },
    GetAssetFetchStatus(self, id) { const r = self.dm.assetFetch && self.dm.assetFetch.get(contentKey(id)); return [enumItem('AssetFetchStatus', r ? r.status : 'None')]; },
    GetAssetFetchStatusChangedSignal(self, id) { return [new SignalRef(self, 'FetchStatusChanged:' + contentKey(id))]; },
  },
  events: ['AssetFetchFailed', '__PreloadStep'],
});
const contentKey = id => id instanceof ContentV ? (id.kind === 'Uri' ? id.uri : '') : String(id ?? '');
// GuiService:GetGuiInset(): the top bar's inset (runtime/gui.js GUI_INSET, 58 px) from the top left, none at the bottom
// right; IsTenFootInterface false.
// GuiService (classes/GuiService.yaml). MenuIsOpen and MenuOpened / MenuClosed follow the page's menu ("the user opens /
// closes the ... escape menu": runtime/menu.js, web/play.js). TopbarInset: "the unoccupied area between the Roblox
// left-most controls and the edge of the device safe area" (here: right of the menu and chat buttons, the top bar's
// 58 px; dm.hooks.topbarInset). GetInsetArea(ScreenInsets): the usable rectangle of that area (OURS: no notch, so
// DeviceSafeInsets and None are the whole view; CoreUISafeInsets is below the top bar; TopbarSafeInsets is
// TopbarInset). PreferredTextSize: Medium (no text size setting here). TouchControlsEnabled hides the touch controls
// (runtime/controls.js). ViewportDisplaySize: Small on a phone, else Medium. Select(parent): the first selectable,
// visible GuiObject under it becomes SelectedObject.
const viewSize = dm => (dm.hooks.viewport ? dm.hooks.viewport() : [1280, 720]);
defineClass('GuiService', 'Instance', {
  creatable: false, service: true,
  props: { SelectedObject: ['Instance', null], AutoSelectGuiEnabled: ['bool', true], GuiNavigationEnabled: ['bool', true], MenuIsOpen: ['bool', false], TopbarInset: ['Rect', [0, 0, 0, 0]], PreferredTextSize: ['Enum.PreferredTextSize', 'Medium'], TouchControlsEnabled: ['bool', true], ViewportDisplaySize: ['Enum.DisplaySize', 'Medium'], ReducedMotionEnabled: ['bool', false] },
  methods: {
    GetGuiInset() { return [new V2(0, 58), new V2(0, 0)]; }, IsTenFootInterface() { return [false]; },
    GetInsetArea(self, kind) {
      const k = kind instanceof EnumItem ? kind.name : enumName(kind) || String(kind), [W, H] = viewSize(self.dm);
      if (k === 'TopbarSafeInsets') return [self.props.TopbarInset];
      if (k === 'CoreUISafeInsets') return [new Rect(0, 58, W, H)];
      return [new Rect(0, 0, W, H)];
    },
    // SendNotification / DismissNotification: written in Luau (luau/lib_callbacks.h), over __Notify and __Dismiss. The
    // card is runtime/notifications.js's (Claude Studio's own look); it reports back through __GuiNotification (id,
    // "Display" | "Button" | "Dismiss", button index). The id: a new GUID string; "" when there's no page to show it.
    SendNotification() { return ['']; }, DismissNotification() { return [false]; }, // (stubs: luau/lib_callbacks.h)
    __Notify(self, title, text, icon, buttons) {
      const dm = self.dm;
      if (!dm.hooks.notify) return [''];
      const key = uuid4(), list = (buttons instanceof LuaTable ? buttons.list() : []).map(b => { const [t, primary] = b instanceof LuaTable ? b.list() : []; return { text: String(t ?? ''), primary: primary !== false }; });
      // (OURS: it shows for 5 s, as SetCore's do, unless a button or DismissNotification ends it first)
      dm.hooks.notify({ id: dm.guiNotes = (dm.guiNotes || 0) + 1, key, source: 'GuiService', title: String(title ?? ''), text: String(text ?? ''), icon: typeof icon === 'string' ? icon : '', duration: 5, buttons: list.slice(0, 2), b1: '', b2: '' });
      return [key];
    },
    __Dismiss(self, key) { return [!!(self.dm.hooks.dismissNotification && self.dm.hooks.dismissNotification(String(key ?? '')))]; },
    // GetGameplayPausedNotificationEnabled / Set...: kept (OURS: gameplay is never paused here, so nothing shows either way).
    GetGameplayPausedNotificationEnabled(self) { return [self.pausedNote !== false]; },
    SetGameplayPausedNotificationEnabled(self, on) { self.pausedNote = !!on; return []; },
    Select(self, parent) {
      if (!(parent instanceof Instance)) throw new Error('GuiService:Select: selectionParent must be an Instance');
      const walk = i => { for (const c of i.children) { if (c.props.Visible === false) continue; if (c.props.Selectable && 'Visible' in c.props) return c; const r = walk(c); if (r) return r; } return null; };
      const got = (self.dm.hooks.guiFirst && self.dm.hooks.guiFirst(parent)) || walk(parent); // (lowest SelectionOrder first: runtime/guinav.js)
      if (got) self.dm.set(self, 'SelectedObject', got);
      return [];
    },
  },
  events: ['MenuOpened', 'MenuClosed', '__GuiNotification'],
});
/** The page's menu opening or closing (web/play.js): GuiService.MenuIsOpen, MenuOpened / MenuClosed. */
export function menuToggled(dm, open) {
  const g = dm.service('GuiService');
  if (g.props.MenuIsOpen === open) return;
  dm.set(g, 'MenuIsOpen', open);
  dm.fire(g, open ? 'MenuOpened' : 'MenuClosed', []);
}
// Explosion (classes/Explosion.yaml). Parented into the Workspace while the game runs, it goes off at the next step
// (dm.stepClock: detonate) and "within a few seconds, it becomes unparented" (OURS: 3 s; not destroyed). Every BasePart
// "even if they are only partially in range" of BlastRadius (0 to 100) fires Hit(part, distance) (distance to the part's
// centre: OURS), with BlastPressure 0 too, "not disrupted by obstacles"; within BlastRadius x DestroyJointRadiusPercent
// its joints (JointInstances and WeldConstraints, not Constraints) break, and a character there not under a ForceField
// dies ("the explosion breaks the character Model neck joint": OURS, Health 0, its rig's joints kept); with BlastPressure
// above 0 loose parts are pushed straight away from it, equally at any distance ("accelerate equally away from the
// origin regardless of distance": OURS, an impulse of BlastPressure / 2000 per square stud the part shows it, as
// Roblox's strength isn't given); ExplosionType Craters (or CratersAndDebris) empties a ball of BlastRadius from the
// Terrain, water aside. Visible: the fireball (runtime/explosions.js; OURS, its look).
defineClass('Explosion', 'Instance', {
  props: {
    BlastPressure: ['number', 500000], BlastRadius: ['number', 4], DestroyJointRadiusPercent: ['number', 1], ExplosionType: ['Enum.ExplosionType', 'Craters'],
    LocalTransparencyModifier: ['number', 0], Position: ['Vector3', [0, 0, 0]], TimeScale: ['number', 1], Visible: ['bool', true],
  },
  events: ['Hit'],
});
// ForceField (classes/ForceField.yaml): its parent model's parts are kept from explosions' kill (Explosion), and
// Humanoid:TakeDamage does nothing to a character holding one; under a part, it keeps that part's joints only if the
// part at the joint's other end is guarded too. Visible: its particles (runtime/legacyeffects.js). A character
// spawning on a SpawnLocation gets one for its Duration (runtime/players.js).
defineClass('ForceField', 'Instance', { props: { Visible: ['bool', true] } });
const shielded = inst => { for (let a = inst; a; a = a.parent) if (a.children.some(c => c.ClassName === 'ForceField')) return true; return false; };
// A part a ForceField guards: one under the part itself, or under a Model it's in.
const guarded = p => p.children.some(c => c.ClassName === 'ForceField') || (() => { for (let a = p.parent; a; a = a.parent) if (a.ClassName === 'Model' && a.children.some(c => c.ClassName === 'ForceField')) return true; return false; })();
function detonate(dm, e) {
  const P = e.props, c = P.Position, R = Math.max(0, Math.min(100, P.BlastRadius)), jr = R * Math.max(0, Math.min(1, P.DestroyJointRadiusPercent));
  const parts = [], walk = i => i.children.forEach(ch => { if (isA(ch.ClassName, 'BasePart') && ch.ClassName !== 'Terrain' && ch.props.CFrame) parts.push(ch); walk(ch); });
  walk(dm.workspace);
  const near = p => { const m = boxCFrame(p).m, S = p.props.Size, d = [c.x - m[0], c.y - m[1], c.z - m[2]]; let q = 0; for (let k = 0; k < 3; k++) { const x = d[0] * m[3 + k] + d[1] * m[6 + k] + d[2] * m[9 + k], h = [S.x, S.y, S.z][k] / 2, o = Math.max(Math.abs(x) - h, 0); q += o * o; } return Math.sqrt(q); };
  const killed = new Set();
  for (const p of parts) {
    const gap = near(p);
    if (gap > R) continue;
    const cf = p.props.CFrame, dist = Math.hypot(cf.x - c.x, cf.y - c.y, cf.z - c.z);
    dm.fire(e, 'Hit', [p, dist]);
    if (gap <= jr && P.BlastPressure > 0) {
      let model = null; for (let a = p.parent; a && a !== dm.workspace; a = a.parent) if (a.ClassName === 'Model' && a.children.some(k => k.ClassName === 'Humanoid')) { model = a; break; }
      if (model) { const hum = model.children.find(k => k.ClassName === 'Humanoid'); if (hum && !killed.has(hum) && !shielded(p)) { killed.add(hum); dm.set(hum, 'Health', 0); } }
      else for (const j of new Set([...p.children.filter(j => isJoint(j.ClassName) && !isA(j.ClassName, 'Constraint')), ...dm.jointsTouching(p)])) { // ("Constraints will not be broken by an explosion")
        // A ForceField keeps a joint only when both its parts are guarded ("only protected if both the part and the
        // part it's connected to also contain a ForceField"; under a Model, all its parts are).
        const other = j.props.Part0 === p ? j.props.Part1 : j.props.Part0;
        if (!j.destroyed && !(guarded(p) && (!other || guarded(other)))) dm.destroy(j);
      }
    }
    if (P.BlastPressure > 0 && !p.props.Anchored) {
      const d = [cf.x - c.x, cf.y - c.y, cf.z - c.z], l = Math.hypot(...d) || 1, u = d.map(x => x / l), S = p.props.Size, m = cf.m;
      const area = [0, 1, 2].reduce((a, k) => a + Math.abs(u[0] * m[3 + k] + u[1] * m[6 + k] + u[2] * m[9 + k]) * [S.y * S.z, S.x * S.z, S.x * S.y][k], 0);
      const J = P.BlastPressure / 2000 * area;
      dm.pendingImpulses.push([p, new V3(u[0] * J, u[1] * J, u[2] * J), null, false]);
    }
  }
  const T = dm.workspace.children.find(k => k.ClassName === 'Terrain');
  if (T && T.voxels && P.BlastPressure > 0 && enumName(P.ExplosionType) !== 'NoCraters' && R > 0) { T.voxels.crater([c.x, c.y, c.z], R); terrainChanged(T); }
  if (dm.hooks.explosion) dm.hooks.explosion(e);
}
// Legacy body movers (classes/BodyMover.yaml and its subclasses; all deprecated in favour of the constraints): under a
// BasePart they push its assembly (runtime/constraints.js legacy). Their lower-case names are deprecated aliases.
// RocketPropulsion moves only between Fire() and Abort() (its hidden Active).
defineClass('BodyMover', 'Instance', { creatable: false });
defineClass('BodyForce', 'BodyMover', { props: { Force: ['Vector3', [0, 1, 0]] }, aliases: { force: 'Force' } });
defineClass('BodyThrust', 'BodyMover', { props: { Force: ['Vector3', [0, 1, 0]], Location: ['Vector3', [0, 0, 0]] }, aliases: { force: 'Force', location: 'Location' } });
defineClass('BodyVelocity', 'BodyMover', {
  props: { MaxForce: ['Vector3', [4000, 4000, 4000]], P: ['number', 1250], Velocity: ['Vector3', [0, 2, 0]] }, aliases: { maxForce: 'MaxForce', velocity: 'Velocity' },
  methods: { GetLastForce() { return [new V3(0, 0, 0)]; }, lastForce() { return [new V3(0, 0, 0)]; } }, // ("not implemented and it will always return the 0 vector")
});
defineClass('BodyAngularVelocity', 'BodyMover', { props: { AngularVelocity: ['Vector3', [0, 2, 0]], MaxTorque: ['Vector3', [4000, 4000, 4000]], P: ['number', 1250] }, aliases: { angularvelocity: 'AngularVelocity', maxTorque: 'MaxTorque' } });
defineClass('BodyPosition', 'BodyMover', {
  props: { D: ['number', 1250], MaxForce: ['Vector3', [4000, 4000, 4000]], P: ['number', 10000], Position: ['Vector3', [0, 50, 0]] }, aliases: { maxForce: 'MaxForce', position: 'Position' },
  methods: { GetLastForce(self) { const f = self.lastForce || [0, 0, 0]; return [new V3(f[0], f[1], f[2])]; }, lastForce(self) { const f = self.lastForce || [0, 0, 0]; return [new V3(f[0], f[1], f[2])]; } },
  events: ['ReachedTarget'],
});
defineClass('BodyGyro', 'BodyMover', { props: { CFrame: ['CFrame', null], D: ['number', 500], MaxTorque: ['Vector3', [400000, 0, 400000]], P: ['number', 3000] }, aliases: { cframe: 'CFrame', maxTorque: 'MaxTorque' } });
defineClass('RocketPropulsion', 'BodyMover', {
  props: {
    CartoonFactor: ['number', 0.7], MaxSpeed: ['number', 30], MaxThrust: ['number', 4000], MaxTorque: ['Vector3', [400000, 400000, 0]], Target: ['Instance', null], TargetOffset: ['Vector3', [0, 0, 0]],
    TargetRadius: ['number', 4], ThrustD: ['number', 0.001], ThrustP: ['number', 5], TurnD: ['number', 500], TurnP: ['number', 3000],
  },
  methods: { Fire(self) { self.active = true; self.reached = false; return []; }, fire(self) { self.active = true; self.reached = false; return []; }, Abort(self) { self.active = false; return []; } },
  events: ['ReachedTarget'],
});
// Teams (classes/Teams.yaml, Team.yaml, Player.yaml). A player is on a team when its Team is that team and Neutral is
// false (Team:GetPlayers, PlayerAdded / PlayerRemoved as that changes). Setting Team sets TeamColor to the team's and
// Neutral false; setting TeamColor finds the team of that colour (none: Team nil, Neutral true); setting Neutral true
// takes the player off its team without changing Team or TeamColor (the Teams page; Player.Neutral's page says Team
// becomes nil: they disagree, the Teams page is followed). Joining, a player goes to the AutoAssignable team with the
// fewest players, or is Neutral (runtime/players.js join). Team.TeamColor's default: UNSURE (White).
defineClass('Teams', 'Instance', { creatable: false, service: true, methods: { GetTeams(self) { return [self.children.filter(c => c.ClassName === 'Team')]; } } });
defineClass('Team', 'Instance', {
  props: { TeamColor: ['BrickColor', 1], AutoAssignable: ['bool', true] },
  methods: { GetPlayers(self) { return [self.dm.service('Players').children.filter(p => p.ClassName === 'Player' && p.props.Team === self && !p.props.Neutral)]; } },
  events: ['PlayerAdded', 'PlayerRemoved'],
});
defineClass('BindableEvent', 'Instance', { methods: { Fire(self, ...a) { self.dm.fire(self, 'Event', a); return []; } }, events: ['Event'] });
defineClass('BindableFunction', 'Instance', { methods: { Invoke() { return []; } }, callbacks: ['OnInvoke'] });
defineClass('BaseRemoteEvent', 'Instance', {
  creatable: false,
  methods: {
    FireServer(self, ...a) { remoteFire(self, 'OnServerEvent', [localPlayer(self.dm), ...a]); return []; },
    FireClient(self, player, ...a) {
      if (!(player instanceof Instance) || player.ClassName !== 'Player') throw new Error('FireClient: player argument must be a Player object');
      if (player === localPlayer(self.dm)) remoteFire(self, 'OnClientEvent', a.map(toClient));
      return [];
    },
    FireAllClients(self, ...a) { remoteFire(self, 'OnClientEvent', a.map(toClient)); return []; },
  },
  events: ['OnServerEvent', 'OnClientEvent'],
});
defineClass('RemoteEvent', 'BaseRemoteEvent');
defineClass('UnreliableRemoteEvent', 'BaseRemoteEvent');
defineClass('RemoteFunction', 'Instance', { methods: { InvokeServer() { return []; }, InvokeClient() { return []; } }, callbacks: ['OnServerInvoke', 'OnClientInvoke'] });

// ------------------------------------------------------------------ instances
// A property's value in a new instance of its class (Instance.new's).
function propDefault(ty, d) {
  return ty === 'Vector3' ? new V3(...d) : ty === 'Color3' ? new C3(...d) : ty === 'CFrame' ? new CF() : ty === 'UDim2' ? new UDim2(...(d || [])) : ty === 'UDim' ? new UDim(...(d || [])) : ty === 'Vector2' ? new V2(...(d || [])) : ty === 'Rect' ? new Rect(...(d || [])) : ty === 'Axes' ? new AxesV(d) : ty === 'Faces' ? new FacesV(d) : ty === 'Ray' ? new RayV() : ty === 'Content' ? new ContentV() : ty === 'NumberRange' ? new NumberRange(...String(d).trim().split(/\s+/).map(Number)) : ty === 'NumberSequence' ? NumberSequence.parse(d) : ty === 'ColorSequence' ? ColorSequence.parse(d) : ty === 'Font' ? new Font(...d) : ty === 'BrickColor' && typeof d === 'number' ? BrickColor.byNumber(d) : d;
}
// What Instance.new(cls) gives a property (undefined: not one of its properties).
export function defaultOf(cls, key) {
  if (key === 'Name') return DEFAULT_NAMES[cls] || cls;
  for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) if (key in c.defaults) return c.defaults[key];
  for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) if (key in c.props) return propDefault(...c.props[key]);
  if (key === 'BrickColor' && isA(cls, 'BasePart')) return brickColorOf(defaultOf(cls, 'Color'));
  return undefined;
}
export class Instance {
  constructor(dm, cls) {
    this.dm = dm;
    this.ClassName = cls;
    this.parent = null;
    this.children = [];
    this.props = {};
    for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) {
      for (const [k, [ty, d]] of Object.entries(c.props)) if (!(k in this.props)) this.props[k] = propDefault(ty, d);
    }
    for (let c = CLASSES[cls], seen = new Set(); c; c = CLASSES[c.base]) for (const [k, v] of Object.entries(c.defaults)) if (!seen.has(k)) { seen.add(k); this.props[k] = v; }
    this.props.Name = DEFAULT_NAMES[cls] || cls;
    if (isA(cls, 'BasePart')) defineBrickColor(this.props);
    if (cls === 'BodyColors') for (const k of BODY_BRICK) Object.defineProperty(this.props, k, { enumerable: true, configurable: true, get() { return brickColorOf(this[k + '3']); }, set(v) { if (v instanceof BrickColor) this[k + '3'] = v.color; } });
    if (cls === 'Terrain') this.voxels = new Voxels();
    this.handle = dm.register(this);
    if (dm.audioSets && dm.audioSets[cls]) dm.audioSets[cls].add(this);
  }
  get Name() { return this.props.Name; }
}

// The ...Content properties (Content, datatypes/Content.yaml) as views of their string properties: reading gives
// Content.fromUri of the string (Content.none when empty); setting a Uri sets the string; an Object (fromObject) is kept
// beside an empty string (OURS: nothing draws an object's content yet).
const CONTENT_VIEWS = {
  Beam: { TextureContent: 'Texture' }, Trail: { TextureContent: 'Texture' }, ParticleEmitter: { TextureContent: 'Texture' },
  Pants: { PantsTemplateContent: 'PantsTemplate' }, Shirt: { ShirtTemplateContent: 'ShirtTemplate' }, ShirtGraphic: { TextureContent: 'Graphic' },
  ClickDetector: { CursorIconContent: 'CursorIcon' }, VideoFrame: { VideoContent: 'Video' }, DragDetector: { ActivatedCursorIconContent: 'ActivatedCursorIcon' }, AudioPlayer: { AudioContent: 'Asset' },
  FileMesh: { MeshContent: 'MeshId', TextureContent: 'TextureId' }, MeshPart: { MeshContent: 'MeshId', TextureContent: 'TextureID' },
  Decal: { TextureContent: 'Texture', ColorMapContent: 'Texture', NormalMapContent: 'NormalMap', RoughnessMapContent: 'RoughnessMap', MetalnessMapContent: 'MetalnessMap' }, ImageLabel: { ImageContent: 'Image' }, ImageButton: { ImageContent: 'Image', HoverImageContent: 'HoverImage', PressedImageContent: 'PressedImage' },
  ScrollingFrame: { BottomImageContent: 'BottomImage', MidImageContent: 'MidImage', TopImageContent: 'TopImage' }, ImageHandleAdornment: { ImageContent: 'Image' },
  Mouse: { IconContent: 'Icon' }, BackpackItem: { TextureContent: 'TextureId' }, Sound: { AudioContent: 'SoundId' }, UserInputService: { MouseIconContent: 'MouseIcon' },
  Animation: { AnimationContent: 'AnimationId' },
  CharacterMesh: { BaseTextureContent: 'BaseTextureId', MeshContent: 'MeshId', OverlayTextureContent: 'OverlayTextureId' }, // (number ids: rbxassetid:// URIs)
  Sky: { SkyboxBackContent: 'SkyboxBk', SkyboxDownContent: 'SkyboxDn', SkyboxFrontContent: 'SkyboxFt', SkyboxLeftContent: 'SkyboxLf', SkyboxRightContent: 'SkyboxRt', SkyboxUpContent: 'SkyboxUp', SunTextureContent: 'SunTextureId', MoonTextureContent: 'MoonTextureId' },
  SurfaceAppearance: { ColorMapContent: 'ColorMap', NormalMapContent: 'NormalMap', RoughnessMapContent: 'RoughnessMap', MetalnessMapContent: 'MetalnessMap' },
  MaterialVariant: { ColorMapContent: 'ColorMap', NormalMapContent: 'NormalMap', RoughnessMapContent: 'RoughnessMap', MetalnessMapContent: 'MetalnessMap' },
};
for (const [cls, views] of Object.entries(CONTENT_VIEWS)) for (const k of Object.keys(views)) if (CLASSES[cls]) CLASSES[cls].props[k] = ['Content', null];
export function contentView(cls, key) { for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) { const v = CONTENT_VIEWS[c.name]; if (v && v[key]) return v[key]; } return null; }
// ---- UI styling (classes/StyleBase.yaml, StyleSheet, StyleRule, StyleLink, StyleDerive, StyleQuery; the engine is
// web/uistyles.js). A StyleRule's properties, its transitions and a StyleQuery's conditions live on the instance (styleProps,
// transitions, conditions), not as Instance properties. OURS: SetStyleRules replaces the rules (those not listed leave);
// SetStyleRules and SetDerives rank the list in its order, the last highest (UNSURE: the docs say only "in the order
// they are listed"); StyleRulesChanged fires for InsertStyleRule and SetStyleRules.
const asList = v => v instanceof LuaTable ? v.list() : Array.isArray(v) ? v : [];
const asDict = (v, what) => { if (!(v instanceof LuaTable)) throw new Error(`${what}: a dictionary was expected`); return v.entries.filter(([k]) => typeof k === 'string'); };
const childRules = self => self.children.map((c, i) => [c, i]).filter(([c]) => c.ClassName === 'StyleRule').sort((a, b) => (a[0].props.Priority || 0) - (b[0].props.Priority || 0) || a[1] - b[1]).map(x => x[0]);
const isRule = r => r instanceof Instance && r.ClassName === 'StyleRule';
const isSheet = r => r instanceof Instance && r.ClassName === 'StyleSheet';
defineClass('StyleBase', 'Instance', {
  creatable: false,
  methods: {
    GetStyleRules(self) { return [childRules(self)]; },
    InsertStyleRule(self, rule, priority) {
      if (!isRule(rule)) throw new Error('InsertStyleRule: a StyleRule was expected');
      const others = childRules(self).filter(r => r !== rule);
      const p = typeof priority === 'number' ? Math.trunc(priority) : others.length ? Math.max(...others.map(r => r.props.Priority || 0)) + 1 : 0;
      self.dm.set(rule, 'Priority', p);
      if (rule.parent !== self) self.dm.setParent(rule, self);
      self.dm.fire(self, 'StyleRulesChanged', []);
      return [];
    },
    SetStyleRules(self, rules) {
      const list = asList(rules);
      if (!list.every(isRule)) throw new Error('SetStyleRules: StyleRules were expected');
      for (const r of childRules(self)) if (!list.includes(r)) self.dm.setParent(r, null);
      list.forEach((r, i) => { self.dm.set(r, 'Priority', i); if (r.parent !== self) self.dm.setParent(r, self); });
      self.dm.fire(self, 'StyleRulesChanged', []);
      return [];
    },
  },
  events: ['StyleRulesChanged'],
});
defineClass('StyleSheet', 'StyleBase', {
  methods: {
    GetDerives(self) { return [self.children.map((c, i) => [c, i]).filter(([c]) => c.ClassName === 'StyleDerive' && isSheet(c.props.StyleSheet)).sort((a, b) => (a[0].props.Priority || 0) - (b[0].props.Priority || 0) || a[1] - b[1]).map(x => x[0].props.StyleSheet)]; },
    SetDerives(self, derives) {
      const list = asList(derives);
      if (!list.every(isSheet)) throw new Error('SetDerives: StyleSheets were expected');
      for (const c of self.children.filter(c => c.ClassName === 'StyleDerive')) self.dm.destroy(c);
      list.forEach((sheet, i) => { const d = new Instance(self.dm, 'StyleDerive'); d.props.StyleSheet = sheet; d.props.Priority = i; d.props.Name = 'StyleDerive'; self.dm.setParent(d, self); });
      self.dm.styles.touch();
      return [];
    },
  },
});
const ruleProps = self => self.styleProps || (self.styleProps = new Map());
const ruleTransitions = self => self.transitions || (self.transitions = new Map());
const transitionOk = v => v instanceof TweenInfo || (typeof v === 'string' && v.startsWith('$'));
function setTransition(self, prop, v) {
  if (typeof prop !== 'string') throw new Error('SetPropertyTransition: a property name was expected');
  if (prop !== '*' && !self.dm.styles.types().has(prop)) return; // (an invalid name silently fails, as SetProperty)
  if (v === null || v === undefined) ruleTransitions(self).delete(prop);
  else if (!transitionOk(v)) throw new Error('SetPropertyTransition: a TweenInfo was expected');
  else ruleTransitions(self).set(prop, v);
  self.dm.styles.touch();
}
defineClass('StyleRule', 'StyleBase', {
  props: { Priority: ['number', 0], Selector: ['string', ''], SelectorError: ['string', ''] },
  methods: {
    GetProperty(self, name) { return [ruleProps(self).has(name) ? ruleProps(self).get(name) : null]; },
    GetProperties(self) { return [new LuaTable([...ruleProps(self)])]; },
    SetProperty(self, name, value) { self.dm.styles.setValue(ruleProps(self), name, value, 'SetProperty'); return []; },
    SetProperties(self, dict) { for (const [k, v] of asDict(dict, 'SetProperties')) self.dm.styles.setValue(ruleProps(self), k, v, 'SetProperties'); return []; },
    GetPropertyTransitions(self) { return [new LuaTable([...ruleTransitions(self)])]; },
    SetPropertyTransition(self, prop, v) { setTransition(self, prop, v); return []; },
    SetPropertyTransitions(self, dict) { const e = asDict(dict, 'SetPropertyTransitions'); ruleTransitions(self).clear(); for (const [k, v] of e) setTransition(self, k, v); self.dm.styles.touch(); return []; },
    GetDefaultPropertyTransition(self) { return [ruleTransitions(self).get('*') || null]; },
    SetDefaultPropertyTransition(self, v) { setTransition(self, '*', v); return []; },
  },
});
defineClass('StyleLink', 'Instance', { props: { StyleSheet: ['Instance', null] } });
defineClass('StyleDerive', 'Instance', { props: { Priority: ['number', 0], StyleSheet: ['Instance', null] } });
const queryConds = self => self.conditions || (self.conditions = new Map());
defineClass('StyleQuery', 'Instance', {
  props: { IsActive: ['bool', false] },
  methods: {
    GetCondition(self, name) { return [queryConds(self).has(name) ? queryConds(self).get(name) : null]; },
    GetConditions(self) { return [new LuaTable([...queryConds(self)])]; },
    SetCondition(self, name, value) { self.dm.styles.setValue(queryConds(self), name, value, 'SetCondition', true); return []; },
    SetConditions(self, dict) { for (const [k, v] of asDict(dict, 'SetConditions')) self.dm.styles.setValue(queryConds(self), k, v, 'SetConditions', true); return []; },
  },
});
// The value scripts see: under a style, the value set or the default (web/uistyles.js keeps the shown one in props).
export function scriptValue(inst, k) { return inst.unstyled && k in inst.unstyled ? inst.unstyled[k] : inst.props[k]; }
// The properties a styled value sets with it: UICorner's CornerRadius its four corners; Font and FontFace each other.
function styleCoupled(inst, k, v) {
  if (k === 'CornerRadius' && inst.ClassName === 'UICorner') return [[k, v], ...['TopLeftRadius', 'TopRightRadius', 'BottomRightRadius', 'BottomLeftRadius'].map(c => [c, v])];
  if ((k === 'Font' || k === 'FontFace') && 'FontFace' in inst.props && 'Font' in inst.props) {
    const face = k === 'Font' ? fontFromEnum(v) : v, item = k === 'Font' ? v : enumFromFont(v);
    return face ? [['FontFace', face], ['Font', enumName(item)]] : [];
  }
  return [[k, v]];
}

export class DataModel {
  constructor() {
    this.byHandle = [null];
    this.tagged = new Map(); // tag -> Set of instances carrying it (in the DataModel or not)
    this.playingSounds = new Set(); // Sounds whose Playing is true (stepSounds)
    this.collections = new Map(); this.collectionSeq = 0; // (CreateCollection: collectionNew)
    this.playingAudio = new Set(); // AudioPlayers whose IsPlaying is true (stepAudio)
    this.audioSets = { Wire: new Set(), AudioEmitter: new Set(), AudioListener: new Set(), AudioDeviceInput: new Set() }; // (each made, until destroyed)
    this.pendingImpulses = []; // [part, impulse, at | null, angular]: runtime/world.js applies them before physics
    this.conns = new Map(); // id -> {inst, ev, ref, once}
    this.connsOf = new Map(); // inst -> Map(ev -> Set(id)): fire looks up only its own
    this.listening = new Map(); // ev -> connections to it anywhere (so tree events skip walks nobody hears)
    this.nextConn = 1;
    this.onFire = null; // (ref, args) -> void, set by the Luau bridge
    // Roblox's own UI is opt-in here (unlike Roblox): a project shows the player
    // list only after StarterGui:SetCoreGuiEnabled(Enum.CoreGuiType.PlayerList, true).
    this.coreGui = Object.fromEntries(Object.keys(ENUMS.CoreGuiType).filter(k => k !== 'All').map(k => [k, k !== 'PlayerList']));
    this.coreSettings = { TopbarEnabled: true, ResetButtonCallback: true, ResetEnabled: true, BadgesNotificationsActive: true }; // StarterGui:SetCore's engine-kept entries
    this.store = emptyStore(); // the place's products, passes and badges (MarketplaceService, BadgeService; placefile.js `store`)
    this.watchers = []; // (inst, key) -> void: the renderer, the player runtime
    this.eventHooks = []; // (inst, event, args) -> void: engine code that answers an event (particles' Emit)
    this.tweens = new Set(); // playing (or delayed or paused) tweens
    this.animators = new Set(); // Animators with loaded tracks
    this.motors = new Set(); // Motors (and Motor6Ds) that might turn toward their DesiredAngle (stepMotors)
    this.chatWindows = new Set(); // TextChannelWindows ever parented
    this.animationPlayers = new Set(); // AnimationPlayers ever parented (stepAnimationPlayers)
    this.videoPlayers = new Set(); // VideoPlayers asked to load or play (stepVideo; runtime/videoplayers.js)
    this.particles2d = new Set(); // ParticleEmitter2Ds ever parented (runtime/particles2d.js finds them here)
    this.engineTouch = new Set(); // parts (or Flags) the engine itself reacts to touching: runtime/touches.js listens to them without a TouchInterest
    this.sequences = new Map(); // registered KeyframeSequences: id -> sequence
    this.nextSequence = 1;
    this.hooks = {};    // runtime callbacks the API needs (e.g. Player:LoadCharacter)
    this.groups = new CollisionGroups(this); // (PhysicsService: before any part exists)
    this.styles = new StyleEngine(this, { // UI styling (web/uistyles.js)
      isA, defaultOf, typeOf, sameValue, readOnly, Instance, enumItem, attributeType,
      classes: () => Object.values(CLASSES),
      classOk: cls => !!CLASSES[cls] && CLASSES[cls].creatable && (isA(cls, 'UIComponent') || cls === 'StyleQuery'),
      coupled: styleCoupled,
    });
    this.game = new Instance(this, 'DataModel');
    this.game.props.Name = 'Game';
    this.services = {};
    this.workspace = this.service('Workspace');
    this.assemblies = new Assemblies(this, isA); // rigid joints (web/assembly.js)
    this.service('Lighting');
    // workspace.CurrentCamera, as Roblox gives every place one.
    const cam = this.create('Camera');
    cam.props.Name = 'Camera'; cam.props.CFrame = new CF([0, 20, 20, 1, 0, 0, 0, 0.7071068, 0.7071068, 0, -0.7071068, 0.7071068]); cam.props.Focus = new CF();
    this.setParent(cam, this.workspace);
    this.workspace.props.CurrentCamera = cam;
    // workspace.Terrain, as every Roblox place has.
    const terrain = new Instance(this, 'Terrain');
    terrain.props.Anchored = true; terrain.props.Locked = true;
    this.setParent(terrain, this.workspace);
  }
  register(inst) { this.byHandle.push(inst); return this.byHandle.length - 1; }
  /** The player's settings (UserSettings()): one per DataModel, outside the game tree. */
  userSettings() { return this._userSettings || (this._userSettings = new Instance(this, 'UserSettings')); }
  /** UserGameSettings, made if needed. */
  userGameSettings() { const u = this.userSettings(); return methodOf('UserSettings', 'GetService')(u, 'UserGameSettings')[0]; }

  service(name) {
    if (!this.services[name]) {
      if (!CLASSES[name] || !CLASSES[name].service) return null;
      const s = new Instance(this, name);
      this.services[name] = s;
      this.setParent(s, this.game);
      if (name === 'StarterPlayer') for (const f of ['StarterPlayerScripts', 'StarterCharacterScripts']) this.setParent(new Instance(this, f), s);
      if (name === 'LocalizationService') s.props.RobloxLocaleId = s.props.SystemLocaleId = localeOf(this);
      this.fire(this.game, 'ServiceAdded', [s]);
    }
    return this.services[name];
  }
  // A promise as a yield: the calling script waits until it settles and gets
  // its values back (a failure warns and returns nothing).
  async(inst, promise) {
    const ev = '__async' + (this.nextAsync = (this.nextAsync || 0) + 1);
    promise.then(vals => this.fire(inst, ev, vals), err => { console.warn(err && err.message || err); this.fire(inst, ev, []); });
    return new Yield(inst, ev);
  }
  // A yield whose values are ready now: the script resumes with them on the next frame (flushDeferred, called by
  // the frame before scripts resume), the same in a live page and in a test's run of frames (a Promise would
  // wait for the test's whole run to end).
  defer(inst, vals) {
    const ev = '__async' + (this.nextAsync = (this.nextAsync || 0) + 1);
    (this.deferred || (this.deferred = [])).push([inst, ev, vals]);
    return new Yield(inst, ev);
  }
  /** The session ends (the page going away): Close fires, and BindToClose's functions run with the reason. */
  close(reason = 'Unknown') {
    if (this.closed) return;
    this.closed = true;
    this.fire(this.game, 'Close', []);
    this.fire(this.game, '__Close', [enumItem('CloseReason', reason)]);
  }
  flushDeferred() {
    if (this.receiptsDue) { this.receiptsDue = false; deliverReceipts(this); } // (MarketplaceService: after a purchase, or a handler set)
    if (this.memoryWaits && this.memoryWaits.length) memoryStorePoll(this); // (MemoryStoreQueue:ReadAsync waiting for items)
    const d = this.deferred; if (!d || !d.length) return;
    this.deferred = [];
    for (const [inst, ev, vals] of d) this.fire(inst, ev, vals);
  }
  create(cls) { return CLASSES[cls] && CLASSES[cls].creatable ? new Instance(this, cls) : null; }

  fire(inst, ev, args) {
    if (ev === 'Changed' && args && typeof args[0] === 'string') this.fire(inst, 'Changed:' + args[0], []); // GetPropertyChangedSignal's
    for (const h of this.eventHooks) h(inst, ev, args);
    const ids = this.connsOf.get(inst)?.get(ev);
    if (!ids) return;
    for (const id of [...ids]) {
      const c = this.conns.get(id);
      if (!c) continue;
      if (c.once) this.disconnect(id);
      // The id travels with the queued event: a connection disconnected before
      // the queue runs must not run (Roblox), and its ref may be reused.
      // Destroying handlers run even though destroy ends the connection (id 0: not checked).
      this.onFire && this.onFire(c.ref, args, c.once || ev === 'Destroying' ? 0 : id);
    }
  }
  connect(inst, ev, ref) {
    const id = this.nextConn++;
    // ref < 0: a thread waiting in Signal:Wait(), resumed once.
    this.conns.set(id, { inst, ev, ref, once: ref < 0 });
    if (!this.connsOf.has(inst)) this.connsOf.set(inst, new Map());
    const byEv = this.connsOf.get(inst);
    if (!byEv.has(ev)) byEv.set(ev, new Set());
    byEv.get(ev).add(id);
    this.listening.set(ev, (this.listening.get(ev) || 0) + 1);
    // TouchTransmitter (classes/TouchTransmitter.yaml): "The TouchTransmitter object named 'TouchInterest' is created and
    // parented to a BasePart when the BasePart.Touched or BasePart.TouchEnded events are listened (connected) to.
    // Removing the TouchTransmitter will prevent the touched events from working" (runtime/touches.js looks for it).
    // A later connection makes another (UNSURE: Roblox's docs don't say).
    if ((ev === 'Touched' || ev === 'TouchEnded') && isA(inst.ClassName, 'BasePart') && !inst.children.some(c => c.ClassName === 'TouchTransmitter')) {
      const t = new Instance(this, 'TouchTransmitter'); t.props.Name = 'TouchInterest'; this.setParent(t, inst);
    }
    // A RemoteEvent's messages kept while nothing listened: delivered in order now (one each to a Wait()).
    const q = inst.queued && inst.queued[ev];
    while (q && q.length && byEv.get(ev).size) this.fire(inst, ev, q.shift());
    if (q && !q.length) delete inst.queued[ev];
    return id;
  }
  disconnect(id) {
    const c = this.conns.get(id);
    if (!c) return;
    this.conns.delete(id);
    if (this.connsOf.get(c.inst)?.get(c.ev)?.delete(id)) this.listening.set(c.ev, (this.listening.get(c.ev) || 1) - 1);
  }
  // Instance.DescendantRemoving / DescendantAdded (classes/Instance.yaml): on each ancestor lost (before the change) or
  // gained (after), for the instance, then its descendants (OURS: nearest ancestor first). AncestryChanged(child,
  // parent) on the instance and every descendant. Walked only when something listens.
  hears(inst, ev) { const ids = this.connsOf.get(inst)?.get(ev); return !!(ids && ids.size); }
  anyHear(ev) { return (this.listening.get(ev) || 0) > 0; }
  treeEvent(from, lost, ev, inst) {
    if (!this.anyHear(ev)) return;
    const heard = []; for (let a = from; a; a = a.parent) if (lost(a) && this.hears(a, ev)) heard.push(a);
    if (!heard.length) return;
    const all = [], walk = i => { all.push(i); for (const c of i.children) walk(c); }; walk(inst);
    for (const a of heard) for (const d of all) this.fire(a, ev, [d]);
  }
  setParent(inst, p) {
    if (inst.destroyed) throw new Error(`The Parent property of ${inst.Name} is locked, current parent: NULL, new parent ${p ? p.Name : 'NULL'}`);
    if (inst.parent === p) return;
    if (p && (p === inst || isDescendant(p, inst))) throw new Error(`Attempt to set ${inst.Name}.Parent to a descendant`);
    if (p && p.ClassName === 'TextChannelWindow' && !CHAT_WINDOW_KIDS.has(inst.ClassName)) throw new Error(`A TextChannelWindow doesn't accept a ${inst.ClassName} as a child`);
    if (p && isA(inst.ClassName, 'Motor')) this.motors.add(inst);
    const old = inst.parent, wasIn = this.inGame(inst);
    const keeps = new Set(); for (let a = p; a; a = a.parent) keeps.add(a); // (p and its ancestors: still ancestors after)
    if (old) this.treeEvent(old, a => !keeps.has(a), 'DescendantRemoving', inst);
    if (old) { old.children.splice(old.children.indexOf(inst), 1); this.fire(old, 'ChildRemoved', [inst]); }
    const had = new Set(); for (let a = old; a; a = a.parent) had.add(a);
    inst.parent = p;
    if (p) { p.children.push(inst); this.fire(p, 'ChildAdded', [inst]); }
    if (p) this.treeEvent(p, a => !had.has(a), 'DescendantAdded', inst);
    if (this.anyHear('AncestryChanged')) { const walk = i => { if (this.hears(i, 'AncestryChanged')) this.fire(i, 'AncestryChanged', [inst, p]); for (const c of i.children) walk(c); }; walk(inst); }
    const isIn = this.inGame(inst);
    if (isIn !== wasIn) {
      if (this.tagged.size > 0) this.taggedMoved(inst, isIn);
      if (this.anyHear(isIn ? 'ItemAdded' : 'ItemRemoved')) this.collectionMoved(inst, isIn);
      if (!isIn) this.soundsLeft(inst);
      else this.audioEntered(inst);
    }
    if (inst.ClassName === 'Explosion' && !inst.went && p && isDescendant(inst, this.workspace)) (this.explosions || (this.explosions = [])).push(inst);
    if (isA(inst.ClassName, 'Attachment')) this.attachmentWorld(inst);
    if (inst.ClassName === 'HopperBin' && inst.props.Active && old && old.ClassName === 'Backpack') this.selectBin(inst, false, old.parent);
    if (inst.ClassName === 'Skin' && p) applySkin(this, inst);
    if (p && ENGINE_TOUCH.has(inst.ClassName)) this.engineTouch.add(inst);
    if (p && inst.ClassName === 'ParticleEmitter2D') this.particles2d.add(inst); // (runtime/particles2d.js)
    if (p && inst.ClassName === 'AnimationPlayer') this.animationPlayers.add(inst);
    if (p && inst.ClassName === 'TextChannelWindow') this.chatWindows.add(inst); // (runtime/gui.js gives them their channel's messages)
    if (isA(inst.ClassName, 'Tool') && p) { const pl = this.services.Players && this.services.Players.children.find(c => c.ClassName === 'Player' && c.props.Character === p); if (pl) this.deselectBins(pl); }
    if (isA(inst.ClassName, 'Tool') && this.services.ContextActionService) {
      const lp = this.services.Players && this.services.Players.props.LocalPlayer, ch = lp && lp.props.Character;
      if (ch && old === ch) this.fire(this.services.ContextActionService, 'LocalToolUnequipped', [inst]);
      if (ch && p === ch) this.fire(this.services.ContextActionService, 'LocalToolEquipped', [inst]);
    }
    this.notify(inst, 'Parent');
    this.fire(inst, 'Changed', ['Parent']);
  }
  destroy(inst) {
    if (inst.destroyed) return;
    if (inst.ClassName === 'Sound') this.playingSounds.delete(inst); // (stops; no Stopped)
    if (inst.ClassName === 'AudioPlayer') this.playingAudio.delete(inst);
    const rewires = this.audioSets.Wire.size > 0;
    this.fire(inst, 'Destroying', []);
    this.destroyDepth = (this.destroyDepth || 0) + 1;
    for (const c of inst.children.slice()) this.destroy(c);
    this.destroyDepth--;
    this.setParent(inst, null);
    inst.destroyed = true;
    if (rewires && !this.destroyDepth) this.rewire(); // (a wire, or an end of one, gone)
    if (this.onDestroy) this.onDestroy(inst); // (web/luau.js: a script's run stops)
    // Its connections end (Roblox: Connected becomes false); their Luau refs are released by the binding.
    const gone = [];
    for (const ids of (this.connsOf.get(inst) || new Map()).values()) for (const id of ids) { const c = this.conns.get(id); if (c && c.ref > 0) gone.push(c.ref); if (c) this.listening.set(c.ev, (this.listening.get(c.ev) || 1) - 1); this.conns.delete(id); }
    this.connsOf.delete(inst);
    if (gone.length) this.onRelease && this.onRelease(gone);
    if (inst.callbacksSet) { inst.callbacksSet = null; this.onForget && this.onForget(inst.handle); } // (the Luau side drops its functions)
  }
  // A Tool's Grip and its views (GripPos, GripRight, GripUp, GripForward): one CFrame, each view a part of it.
  setGrip(inst, key, value) {
    const g = inst.props.Grip, m = g.m.slice();
    if (key === 'Grip') { if (!(value instanceof CF)) return; m.splice(0, 12, ...value.m); }
    else if (!(value instanceof V3)) return;
    else if (key === 'GripPos') { m[0] = value.x; m[1] = value.y; m[2] = value.z; }
    else { const c = { GripRight: 0, GripUp: 1, GripForward: 2 }[key], k = key === 'GripForward' ? -1 : 1; m[3 + c] = k * value.x; m[6 + c] = k * value.y; m[9 + c] = k * value.z; }
    const n = new CF(m), next = { Grip: n, GripPos: new V3(m[0], m[1], m[2]), GripRight: new V3(m[3], m[6], m[9]), GripUp: new V3(m[4], m[7], m[10]), GripForward: new V3(-m[5], -m[8], -m[11]) };
    const changed = Object.keys(next).filter(k => !sameValue(inst.props[k], next[k]));
    if (!changed.length) return;
    Object.assign(inst.props, next);
    this.notify(inst, 'Grip');
    for (const k of changed) this.fire(inst, 'Changed', [k]);
  }
  set(inst, key, value) {
    if (key === 'Parent') return this.setParent(inst, value);
    if (inst.unstyled) { // a write takes the property back from its style (web/uistyles.js), Font and FontFace together
      for (const k of key === 'Font' || key === 'FontFace' ? ['Font', 'FontFace'] : [key]) if (k in inst.unstyled) this.styles.release(inst, k);
    }
    if (inst.ClassName === 'Player' && (key === 'Team' || key === 'TeamColor' || key === 'Neutral')) return this.setTeam(inst, key, value);
    if (inst.ClassName === 'Sound' && key === 'Playing') return this.soundState(inst, !!value);
    if ((key === 'DesiredAngle' || key === 'MaxVelocity' || key === 'CurrentAngle') && isA(inst.ClassName, 'Motor')) this.motors.add(inst);
    if ((inst.ClassName === 'IntConstrainedValue' || inst.ClassName === 'DoubleConstrainedValue') && typeof value === 'number') { // (kept within MinValue and MaxValue)
      const P = inst.props;
      if (key === 'Value') value = Math.min(P.MaxValue, Math.max(P.MinValue, value));
    }
    if (inst.ClassName === 'VideoFrame' && key === 'Playing' && !!value !== !!inst.props.Playing) this.fire(inst, value ? 'Played' : 'Paused', [inst.props.Video]); // (Play, Pause or a script setting Playing)
    if (inst.ClassName === 'Sound' && key === 'TimePosition') inst.startAt = value; // (Play starts from the last TimePosition a script set)
    // A new Asset isn't ready until it has loaded (runtime/audiograph.js): the old one's buffer, IsReady and TimeLength go.
    if (inst.ClassName === 'AudioPlayer' && key === 'Asset' && value !== inst.props.Asset) {
      inst.buf = null; inst.loadingId = null; // (loaded again if it comes back)
      if (inst.props.IsReady) { inst.props.IsReady = false; this.fire(inst, 'Changed', ['IsReady']); }
      if (inst.props.TimeLength) { inst.props.TimeLength = 0; this.fire(inst, 'Changed', ['TimeLength']); }
    }
    // A part's BrickColor sets its Color; naming the BrickColor its Color is already nearest changes
    // nothing, so a custom Color survives props copied one by one (scripts always set: host.newindex).
    if (key === 'BrickColor' && 'Color' in inst.props) { if (!(value instanceof BrickColor) || value === inst.props.BrickColor) return; key = 'Color'; value = value.color; }
    if (inst.ClassName === 'BodyColors' && BODY_BRICK.includes(key)) { if (!(value instanceof BrickColor)) return; key = key + '3'; value = value.color; }
    if (key === 'WorldPivot' && isA(inst.ClassName, 'Model')) inst.pivotSet = true;
    if (value instanceof ContentV && key.endsWith('Content')) { // (a view of its string property)
      const cv = contentView(inst.ClassName, key);
      if (cv) {
        const before = inst.contentObj && inst.contentObj[key];
        if (value.kind === 'Object') (inst.contentObj || (inst.contentObj = {}))[key] = value.object; else if (inst.contentObj) delete inst.contentObj[key];
        let str = value.kind === 'Uri' ? value.uri : '';
        if (typeof inst.props[cv] === 'number') { const m = /^rbxassetid:\/\/(\d+)$/.exec(str); str = m ? +m[1] : 0; } // (an asset id behind it: OURS, other URIs can't be held)
        if (before !== (inst.contentObj && inst.contentObj[key]) && inst.props[cv] === str) this.notify(inst, cv); // (an object came or went: the renderers look again)
        this.set(inst, cv, str);
        this.fire(inst, 'Changed', [key]);
        return;
      }
    }
    if (inst.ClassName === 'DragDetector' && (key === 'Axis' || key === 'SecondaryAxis' || key === 'Orientation') && value instanceof V3) {
      const all = dragAxes(inst.props, key, value);
      for (const [k, v] of Object.entries(all)) if (k !== key) { inst.props[k] = v; this.notify(inst, k); this.fire(inst, 'Changed', [k]); }
      if (key !== 'Orientation') value = all[key];
    }
    if (isA(inst.ClassName, 'Attachment') && (key === 'WorldCFrame' || key === 'WorldPosition' || key === 'WorldOrientation')) {
      // A world placement becomes the local one under the part.
      const w = this.attachmentWorld(inst).WorldCFrame;
      const world = key === 'WorldCFrame' ? value : key === 'WorldPosition' ? w.withPosition(value.x, value.y, value.z) : CF.fromOrientation(w.x, w.y, w.z, value.x, value.y, value.z);
      return this.place(inst, 'CFrame', this.attachmentParentCF(inst).inverse().mul(world));
    }
    if (ACCOUTREMENT_VIEWS.has(key) && isA(inst.ClassName, 'Accoutrement')) { if (value instanceof V3) this.set(inst, 'AttachmentPoint', accoutrementPoint(inst.props.AttachmentPoint || new CF(), key, value)); return; }
    if (inst.ClassName === 'AlignOrientation' && ALIGN_VIEWS.has(key)) { if (value instanceof V3) this.place(inst, 'CFrame', alignCFrame(inst.props.CFrame || new CF(), key, value)); return; }
    if ((key === 'CFrame' || key === 'Position' || key === 'Orientation' || key === 'Rotation') && inst.props.CFrame) return this.place(inst, key, value);
    if (isA(inst.ClassName, 'Tool') && GRIP_VIEWS.has(key)) return this.setGrip(inst, key, value);
    if (key === 'FontSize' && 'TextSize' in inst.props) { const n = +String(enumName(value)).replace('Size', ''); if (n > 0) this.set(inst, 'TextSize', n); }
    if (isA(inst.ClassName, 'Camera') && (key === 'DiagonalFieldOfView' || key === 'MaxAxisFieldOfView') && typeof value === 'number') { const V = inst.props.ViewportSize; return this.set(inst, 'FieldOfView', fovFrom(key, value, V.x, V.y)); }
    if (isA(inst.ClassName, 'Camera') && key === 'CameraType' && enumName(value) !== 'Scriptable' && inst.roll) { inst.roll = 0; this.notify(inst, 'Roll'); }
    if (key === 'CornerRadius' && inst.ClassName === 'UICorner') for (const k of ['TopLeftRadius', 'TopRightRadius', 'BottomRightRadius', 'BottomLeftRadius']) this.set(inst, k, value);
    if (key === 'OpenTypeFeatures' && 'OpenTypeFeaturesError' in inst.props) { const e = openType(value).error; if (inst.props.OpenTypeFeaturesError !== e) { inst.props.OpenTypeFeaturesError = e; this.notify(inst, 'OpenTypeFeaturesError'); this.fire(inst, 'Changed', ['OpenTypeFeaturesError']); } }
    if (inst.ClassName === 'BuoyancySensor' && (key === 'FullySubmerged' || key === 'TouchingSurface') && inst.props[key] !== !!value) this.fire(inst, 'OnSensorOutputChanged', []); // (handlers run after this change: events are deferred)
    if (inst.ClassName === 'ControllerPartSensor' && SENSOR_OUT.has(key) && !sameValue(inst.props[key], value)) this.fire(inst, 'OnSensorOutputChanged', []);
    if (inst.ClassName === 'ControllerManager' && (key === 'FacingDirection' || key === 'UpDirection') && value instanceof V3) { // (unitized; a zero, NaN or infinite one ignored)
      const l = Math.hypot(value.x, value.y, value.z);
      if (!(l > 0) || !Number.isFinite(l)) return;
      value = new V3(value.x / l, value.y / l, value.z / l);
    }
    if (inst.ClassName === 'Path2D' && key === 'SelectedControlPoint') value = Math.min(Math.max(1, Math.trunc(+value) || 1), Math.max(1, (inst.path2d || []).length)); // ("clamped to the range [1, number of control points]")
    if (inst.ClassName === 'Path2D' && key === 'Thickness') value = Math.min(100, Math.max(0, +value || 0)); // ("clamped to the range [0, 100]")
    if (inst.ClassName === 'Humanoid' && key === 'Health') value = Math.min(Math.max(value, 0), inst.props.MaxHealth); // as Roblox clamps it
    if (inst.ClassName === 'TrussPart' && key === 'Size' && value instanceof V3) value = trussSize(value); // 2 x 2 x n
    if (inst.ClassName === 'Lighting' && (key === 'ClockTime' || key === 'TimeOfDay')) {
      // Two views of one time (Roblox): ClockTime wraps into [0, 24); TimeOfDay is its "HH:MM:SS".
      const h = key === 'ClockTime' ? (((+value % 24) + 24) % 24) : (() => { const m = /^(-?\d+):(\d+):(\d+)$/.exec(String(value)); return m ? (((+m[1] + m[2] / 60 + m[3] / 3600) % 24) + 24) % 24 : inst.props.ClockTime; })();
      const ts = clockString(h), changed = [];
      if (!sameValue(inst.props.ClockTime, h)) { inst.props.ClockTime = h; changed.push('ClockTime'); }
      if (inst.props.TimeOfDay !== ts) { inst.props.TimeOfDay = ts; changed.push('TimeOfDay'); }
      if (!changed.length) return;
      this.notify(inst, 'ClockTime');
      for (const k of changed) this.fire(inst, 'Changed', [k]);
      this.fire(inst, 'LightingChanged', [false]);
      return;
    }
    // A text object's Font and FontFace follow each other (TextLabel.FontFace's docs): FontFace takes the
    // Font's family, weight and style (Font.fromEnum); Font becomes the item that FontFace matches, or
    // Unknown. Setting Font to Unknown changes nothing (OURS: it names no font). Each changed one fires its
    // Changed, FontFace first (OURS: the order).
    if ((key === 'Font' || key === 'FontFace') && 'FontFace' in inst.props && 'Font' in inst.props) {
      const face = key === 'Font' ? fontFromEnum(value) : value, item = key === 'Font' ? value : enumFromFont(value);
      if (!face) return;
      const changed = [];
      if (!sameValue(inst.props.FontFace, face)) { inst.props.FontFace = face; changed.push('FontFace'); }
      if (inst.props.Font !== item) { inst.props.Font = item; changed.push('Font'); }
      for (const k of changed) this.notify(inst, k);
      for (const k of changed) this.fire(inst, 'Changed', [k]);
      return;
    }
    // A script's Enabled and Disabled (BaseScript.yaml: "similar but opposite"): setting either sets both; each fires its
    // Changed (OURS: Enabled first). Watchers hear 'Enabled' (web/luau.js starts or stops the script).
    // A Decal's ColorMap is its Texture (the newer name): setting either sets both, each firing its Changed.
    if ((key === 'ColorMap' || key === 'Texture') && isA(inst.ClassName, 'Decal')) {
      const v = String(value ?? '');
      if (inst.props.Texture === v && inst.props.ColorMap === v) return;
      inst.props.Texture = inst.props.ColorMap = v;
      this.notify(inst, 'Texture');
      this.fire(inst, 'Changed', ['Texture']); this.fire(inst, 'Changed', ['ColorMap']);
      for (const k of ['TextureContent', 'ColorMapContent']) this.fire(inst, 'Changed', [k]);
      return;
    }
    if ((key === 'Enabled' || key === 'Disabled') && 'RunContext' in inst.props) {
      const on = key === 'Enabled' ? !!value : !value;
      if (inst.props.Enabled === on) return;
      inst.props.Enabled = on; inst.props.Disabled = !on;
      this.notify(inst, 'Enabled');
      this.fire(inst, 'Changed', ['Enabled']); this.fire(inst, 'Changed', ['Disabled']);
      return;
    }
    if (isA(inst.ClassName, 'Camera') && key === 'FieldOfView') value = Math.min(Math.max(+value || 0, 1), 120);
    if (isA(inst.ClassName, 'Light')) {
      if (key === 'Range') value = Math.min(Math.max(+value || 0, 0), LIGHT_RANGE_MAX);
      if (key === 'Angle') value = Math.min(Math.max(+value || 0, 0), 180);
    }
    if (sameValue(inst.props[key], value)) return; // Roblox fires Changed only on a real change
    inst.props[key] = value;
    this.notify(inst, key);
    if (isA(inst.ClassName, 'ValueBase')) { if (key === 'Value') this.fire(inst, 'Changed', [value]); }
    else this.fire(inst, 'Changed', [key]);
    if (inst.ClassName === 'CustomEventReceiver' && key === 'Source') this.receiverMoved(inst);
    if (inst.ClassName === 'Skin' && key === 'SkinColor') applySkin(this, inst);
    if ((key === 'Text' || key === 'RichText') && 'ContentText' in inst.props) this.syncContentText(inst);
    if (inst.ClassName === 'Wire' && key !== 'Name') this.rewire();
    if ((key === 'MinValue' || key === 'MaxValue') && (inst.ClassName === 'IntConstrainedValue' || inst.ClassName === 'DoubleConstrainedValue')) this.set(inst, 'Value', inst.props.Value); // (re-clamped)
  }
  syncContentText(inst) {
    const ct = contentText(inst.props.Text, inst.props.RichText);
    if (inst.props.ContentText === ct) return;
    inst.props.ContentText = ct; this.notify(inst, 'ContentText'); this.fire(inst, 'Changed', ['ContentText']);
  }
  // A part's placement: CFrame is the truth; Position and Orientation are
  // views of it, and setting any one updates the others (as in Roblox, where
  // each fires its own Changed). Watchers hear one 'CFrame' change.
  place(inst, key, value) {
    const P = inst.props, old = P.CFrame;
    let cf;
    if (key === 'CFrame') cf = value;
    else if (key === 'Position') cf = old.withPosition(value.x, value.y, value.z);
    else if (key === 'Rotation') cf = CF.fromEulerXYZ(old.x, old.y, old.z, value.x, value.y, value.z);
    else cf = CF.fromOrientation(old.x, old.y, old.z, value.x, value.y, value.z);
    // Position and Orientation follow the CFrame on classes that have them (a part, an Attachment),
    // not on ones that don't (a Camera has only CFrame, as in Roblox).
    const next = { CFrame: cf };
    if (lookup(inst.ClassName, 'props', 'Position')) next.Position = new V3(cf.x, cf.y, cf.z);
    if (lookup(inst.ClassName, 'props', 'Orientation')) { const [ox, oy, oz] = cf.toOrientation(); next.Orientation = new V3(Math.fround(ox), Math.fround(oy), Math.fround(oz)); }
    if (lookup(inst.ClassName, 'props', 'Rotation')) { const [rx, ry, rz] = cf.toEulerXYZ(); next.Rotation = new V3(Math.fround(rx), Math.fround(ry), Math.fround(rz)); }
    if (inst.ClassName === 'AlignOrientation') Object.assign(next, alignViews(cf));
    const changed = Object.keys(next).filter(k => !sameValue(P[k], next[k]));
    if (!changed.length) return;
    const part = isA(inst.ClassName, 'BasePart');
    if (part && key === 'CFrame') this.assemblies.moveWith(inst, cf); // its assembly moves with it
    Object.assign(P, next);
    if (isA(inst.ClassName, 'Attachment')) { const R = cf.m; Object.assign(P, { Axis: new V3(R[3], R[6], R[9]), SecondaryAxis: new V3(R[4], R[7], R[10]) }); this.attachmentWorld(inst); }
    else for (const c of inst.children) if (isA(c.ClassName, 'Attachment')) this.attachmentWorld(c);
    this.notify(inst, 'CFrame');
    if (part && key !== 'CFrame') this.assemblies.reweld(inst); // Position, Orientation, Rotation: it moves alone; its WeldConstraints re-take their offsets
    for (const k of changed) this.fire(inst, 'Changed', [k]);
  }
  /** A player's Mouse (Player:GetMouse, and what Tool.Equipped passes): one per player, outside the tree. */
  mouseOf(player) { if (!player.mouse) player.mouse = new Instance(this, 'PlayerMouse'); return player.mouse; }
  /** Brings a property the engine works out when it's read up to date in inst.props: an assembly's (joints placed
   *  first), AssemblyMass, an attachment's World ones (its part may have moved). Scripts' reads and the Properties
   *  panel both go through it. */
  readout(inst, key) {
    const cv = typeof key === 'string' && key.endsWith('Content') ? contentView(inst.ClassName, key) : null;
    if (cv) { const o = inst.contentObj && inst.contentObj[key], v = inst.props[cv], str = typeof v === 'number' ? (v ? 'rbxassetid://' + v : '') : v; inst.props[key] = o && !v && !o.destroyed ? new ContentV('Object', null, o) : ContentV.fromString(str); }
    if (inst.ClassName === 'PlayerMouse' && (key === 'Hit' || key === 'Target' || key === 'TargetSurface' || key === 'Origin')) { if (this.hooks.mouseRead) this.hooks.mouseRead(inst); return; }
    if (ASSEMBLY_READS.has(key)) this.assemblies.flush();
    if (inst.ClassName === 'Players' && key === 'NumPlayers') inst.props.NumPlayers = inst.children.filter(p => p.ClassName === 'Player').length;
    if (key === 'CollisionGroupId' && isA(inst.ClassName, 'BasePart')) inst.props.CollisionGroupId = this.groups.names.indexOf(String(inst.props.CollisionGroup));
    if (inst.ClassName === 'GuiService' && key === 'IsModalDialog') inst.props.IsModalDialog = !!inst.props.MenuIsOpen;
    if (inst.ClassName === 'GuiService' && key === 'IsWindows') inst.props.IsWindows = typeof navigator !== 'undefined' && /Win/.test(navigator.platform || navigator.userAgent || '');
    if (inst.ClassName === 'InputActionLabel' && (key === 'ResolvedText' || key === 'ResolvedImageContent')) {
      const R = resolveActionLabel(inst);
      inst.props.ResolvedText = R.mode === 'text' ? R.text : ''; inst.props.ResolvedImageContent = R.mode === 'image' ? R.content : new ContentV();
    }
    if (inst.ClassName === 'AnimationConstraint' && /^(C0|C1|Part0|Part1)$/.test(key)) { // (read-only aliases)
      const a = inst.props['Attachment' + key[key.length - 1]], ok = a && !a.destroyed && isA(a.ClassName, 'Attachment');
      inst.props[key] = key[0] === 'C' ? (ok ? a.props.CFrame : new CF()) : ok && a.parent && isA(a.parent.ClassName, 'BasePart') ? a.parent : null;
    }
    if (isA(inst.ClassName, 'Attachment') && key.startsWith('World')) this.attachmentWorld(inst);
    if (inst.ClassName === 'Bone' && (key === 'TransformedCFrame' || key === 'TransformedWorldCFrame')) { inst.props.TransformedCFrame = inst.props.CFrame.mul(inst.props.Transform); inst.props.TransformedWorldCFrame = this.boneWorld(inst); }
    if (isA(inst.ClassName, 'BasePart')) {
      if (key === 'Rotation' && inst.props.CFrame) { const [rx, ry, rz] = inst.props.CFrame.toEulerXYZ(); inst.props.Rotation = new V3(Math.fround(rx), Math.fround(ry), Math.fround(rz)); } // (a moving part's, as now)
      else if (key === 'Mass') inst.props.Mass = partMass(inst);
      else if (key === 'CenterOfMass') inst.props.CenterOfMass = new V3(...centerOfMass(inst));
      else if (key === 'AssemblyCenterOfMass') inst.props.AssemblyCenterOfMass = new V3(...assemblyCOM(inst));
      else if (key === 'ExtentsCFrame') inst.props.ExtentsCFrame = boxCFrame(inst);
      else if (key === 'ExtentsSize') inst.props.ExtentsSize = inst.props.Size;
      else if (key === 'CurrentPhysicalProperties') inst.props.CurrentPhysicalProperties = inst.props.CustomPhysicalProperties || PhysicalProperties.of(inst.props.Material) || PhysicalProperties.of('Plastic');
    }
    if (key === 'WorldPivot' && isA(inst.ClassName, 'Model') && !inst.pivotSet) inst.props.WorldPivot = modelPivot(inst);
    if (inst.ClassName === 'DragDetector' && (key === 'WorldAxis' || key === 'WorldSecondaryAxis')) {
      const R = (this.hooks.dragReference ? this.hooks.dragReference(inst) : dragReference(inst)).m, v = inst.props[key === 'WorldAxis' ? 'Axis' : 'SecondaryAxis'];
      inst.props[key] = new V3(R[3] * v.x + R[4] * v.y + R[5] * v.z, R[6] * v.x + R[7] * v.y + R[8] * v.z, R[9] * v.x + R[10] * v.y + R[11] * v.z);
    }
    if (key === 'ContentText' && 'Text' in inst.props) inst.props.ContentText = contentText(inst.props.Text, inst.props.RichText);
    if (key === 'CornerRadius' && inst.ClassName === 'UICorner') inst.props.CornerRadius = inst.props.TopLeftRadius;
    if (inst.ClassName === 'AlignOrientation' && ALIGN_VIEWS.has(key) && inst.props.CFrame) inst.props[key] = alignViews(inst.props.CFrame)[key];
    if (ACCOUTREMENT_VIEWS.has(key) && isA(inst.ClassName, 'Accoutrement') && inst.props.AttachmentPoint) inst.props[key] = accoutrementViews(inst.props.AttachmentPoint)[key];
    if ((key === 'CageOriginWorld' || key === 'ImportOriginWorld' || key === 'ReferenceOriginWorld') && isA(inst.ClassName, 'BaseWrap')) { const p = inst.parent, o = inst.props[key.replace('World', '')]; inst.props[key] = p && isA(p.ClassName, 'BasePart') && p.props.CFrame ? p.props.CFrame.mul(o) : o; } // (from the parent part)
    if (isA(inst.ClassName, 'Camera') && (key === 'DiagonalFieldOfView' || key === 'MaxAxisFieldOfView')) { const V = inst.props.ViewportSize, f = fovs(inst.props.FieldOfView, V.x, V.y); inst.props[key] = key === 'DiagonalFieldOfView' ? f.diagonal : f.maxAxis; }
    if (key === 'FontSize' && 'TextSize' in inst.props) { const t = inst.props.TextSize; inst.props.FontSize = Object.keys(ENUMS.FontSize).reduce((best, k) => Math.abs(+k.slice(4) - t) < Math.abs(+best.slice(4) - t) ? k : best); }
    if (inst.ClassName === 'Humanoid' && key === 'RootPart') { const m = inst.parent, r = m && m.children.find(c => c.props.Name === 'HumanoidRootPart' && isA(c.ClassName, 'BasePart')); inst.props.RootPart = r || null; }
    if (inst.ClassName === 'Workspace' && key === 'DistributedGameTime') inst.props.DistributedGameTime = this.clock || 0;
    if (key === 'WorldRotationAxis' && inst.ClassName === 'CylindricalConstraint') {
      const a0 = inst.props.Attachment0, t = (+inst.props.InclinationAngle || 0) * Math.PI / 180, l = [Math.cos(t), Math.sin(t), 0];
      if (a0 && isA(a0.ClassName, 'Attachment')) { const m = this.attachmentWorld(a0).WorldCFrame.m; inst.props.WorldRotationAxis = new V3(...[0, 1, 2].map(r => m[3 + r * 3] * l[0] + m[4 + r * 3] * l[1] + m[5 + r * 3] * l[2])); }
      else inst.props.WorldRotationAxis = new V3(...l);
    }
    if (key === 'ResizeIncrement' && isA(inst.ClassName, 'BasePart')) inst.props.ResizeIncrement = inst.ClassName === 'TrussPart' ? 2 : 1;
    // ResizeableFaces: "For most implementations of BasePart ... all faces"; a TrussPart "only two faces since those kinds of
    // parts must have two Size dimensions of length 2" (OURS: the long axis's; Top and Bottom when it's a cube).
    if (key === 'ResizeableFaces' && isA(inst.ClassName, 'BasePart')) {
      const S = inst.props.Size;
      inst.props.ResizeableFaces = new FacesV(inst.ClassName !== 'TrussPart' ? 63 : S.x > S.y && S.x >= S.z ? FACE_BITS.Right | FACE_BITS.Left : S.z > S.y && S.z > S.x ? FACE_BITS.Back | FACE_BITS.Front : FACE_BITS.Top | FACE_BITS.Bottom);
    }
    if (key === 'Length' && isA(inst.ClassName, 'AnimationClip')) inst.props.Length = inst.ClassName === 'CurveAnimation' ? compileCurveAnimation(inst).length : Math.max(0, ...inst.children.filter(c => c.ClassName === 'Keyframe').map(k => +k.props.Time || 0));
    if (key === 'Length' && CURVE_DATA[inst.ClassName]) inst.props.Length = curveKeysOf(inst).length;
    if (key === 'Length' && inst.ClassName === 'MarkerCurve') inst.props.Length = markersOf(inst).length;
    if (key === 'ValueType' && inst.ClassName === 'ValueCurve') { const k = curveKeysOf(inst); inst.props.ValueType = k.length ? valueTypeOf(k[0].v) : 'Nil'; }
    if (inst.ClassName === 'RunService' && key === 'FrameNumber') inst.props.FrameNumber = this.frames || 0;
    if (key === 'AssemblyMass' && isA(inst.ClassName, 'BasePart')) { const a = this.assemblies.of.get(inst); inst.props.AssemblyMass = a ? a.parts.reduce((m, q) => m + (massless(q, a) ? 0 : partMass(q)), 0) : partMass(inst); }
  }
  // An attachment's frame in the world: its part's CFrame times its own (refreshed on every read).
  attachmentParentCF(a) { const p = a.parent; return p && isA(p.ClassName, 'BasePart') && p.props.CFrame ? p.props.CFrame : a.ClassName === 'Bone' && p && isA(p.ClassName, 'Attachment') ? this.attachmentWorld(p).WorldCFrame : new CF(); }
  // A Bone's TransformedWorldCFrame: its parent bone's (or its part's frame, or its parent attachment's) times CFrame * Transform.
  boneWorld(b) {
    const p = b.parent, base = p && p.ClassName === 'Bone' ? this.boneWorld(p) : p && isA(p.ClassName, 'Attachment') ? this.attachmentWorld(p).WorldCFrame : p && isA(p.ClassName, 'BasePart') && p.props.CFrame ? p.props.CFrame : new CF();
    return base.mul(b.props.CFrame).mul(b.props.Transform);
  }
  attachmentWorld(a) {
    const P = a.props, w = this.attachmentParentCF(a).mul(P.CFrame), [ox, oy, oz] = w.toOrientation(), R = w.m;
    return Object.assign(P, {
      WorldCFrame: w, WorldPosition: new V3(w.x, w.y, w.z), WorldOrientation: new V3(Math.fround(ox), Math.fround(oy), Math.fround(oz)),
      WorldAxis: new V3(R[3], R[6], R[9]), WorldSecondaryAxis: new V3(R[4], R[7], R[10]),
    });
  }
  // ---- tweens (TweenService)
  tweenPlay(tw) {
    const st = tw.props.PlaybackState, inst = tw.props.Instance;
    if (st === 'Playing' || st === 'Delayed') return;
    if (st === 'Paused') return this.set(tw, 'PlaybackState', tw.elapsed < tw.props.TweenInfo.delay ? 'Delayed' : 'Playing');
    if (!inst || inst.destroyed) return;
    tw.from = tw.goals.map(([k]) => inst.props[k]);
    tw.elapsed = 0;
    for (const o of [...this.tweens]) if (o !== tw && o.props.Instance === inst && o.goals.some(([k]) => tw.goals.some(([k2]) => k2 === k))) this.tweenEnd(o, 'Cancelled');
    this.tweens.add(tw);
    this.set(tw, 'PlaybackState', tw.props.TweenInfo.delay > 0 ? 'Delayed' : 'Playing');
  }
  tweenEnd(tw, state) {
    if (!this.tweens.has(tw)) return;
    this.tweens.delete(tw);
    this.set(tw, 'PlaybackState', state);
    this.fire(tw, 'Completed', [new EnumItem('PlaybackState', state, ENUMS.PlaybackState[state])]);
  }
  stepTweens(dt) {
    for (const tw of [...this.tweens]) {
      const inst = tw.props.Instance, I = tw.props.TweenInfo;
      if (!inst || inst.destroyed) { this.tweens.delete(tw); continue; }
      if (tw.props.PlaybackState === 'Paused') continue;
      tw.elapsed += dt;
      if (tw.elapsed < I.delay) continue;
      if (tw.props.PlaybackState === 'Delayed') this.set(tw, 'PlaybackState', 'Playing');
      const t = tw.elapsed - I.delay, cycle = I.time * (I.reverses ? 2 : 1);
      const total = I.repeat < 0 ? Infinity : cycle * (I.repeat + 1);
      if (t >= total) { this.tweenApply(tw, I.reverses ? 0 : 1); this.tweenEnd(tw, 'Completed'); continue; }
      const c = cycle > 0 ? t % cycle : 0;
      this.tweenApply(tw, I.time <= 0 ? 1 : c < I.time ? c / I.time : 1 - (c - I.time) / I.time);
    }
  }
  tweenApply(tw, alpha) {
    const I = tw.props.TweenInfo, e = ease(alpha, I.style, I.dir), inst = tw.props.Instance;
    tw.goals.forEach(([k, to], i) => this.set(inst, k, lerpValue(tw.from[i], to, alpha >= 1 ? 1 : alpha <= 0 ? 0 : e)));
  }
  // ---- animation (Animator, AnimationTrack; the maths is in animation.js)
  registerSequence(ks, anyClip = false) {
    if (!(ks instanceof Instance) || !(anyClip ? isA(ks.ClassName, 'AnimationClip') : ks.ClassName === 'KeyframeSequence')) throw new Error(`Unable to cast value to ${anyClip ? 'AnimationClip' : 'KeyframeSequence'}`);
    const id = 'rbxtemp://' + this.nextSequence++;
    this.sequences.set(id, ks);
    return id;
  }
  // The KeyframeSequence or CurveAnimation an AnimationId names (registered, or studio:// and a full name), or null.
  sequenceOf(id) {
    if (this.sequences.has(id)) return this.sequences.get(id);
    const m = /^studio:\/\/(.+)$/.exec(id || '');
    if (!m) return null;
    let at = this.game;
    for (const name of m[1].split('.')) at = at && (at === this.game && CLASSES[name] && CLASSES[name].service ? this.service(name) : at.children.find(c => c.props.Name === name));
    return at && (at.ClassName === 'KeyframeSequence' || at.ClassName === 'CurveAnimation') ? at : null;
  }
  animatorOf(hum) {
    let a = hum.children.find(c => c.ClassName === 'Animator');
    if (!a) { a = new Instance(this, 'Animator'); this.setParent(a, hum); }
    return a;
  }
  loadAnimation(animator, anim) {
    if (!(anim instanceof Instance) || anim.ClassName !== 'Animation') throw new Error('Unable to cast value to Object');
    const ks = this.sequenceOf(anim.props.AnimationId);
    if (!ks) console.warn(`Failed to load animation with sanitized ID ${anim.props.AnimationId}`);
    const tr = new Instance(this, 'AnimationTrack');
    tr.props.Name = anim.props.Name;
    tr.props.Animation = anim;
    tr.seq = ks ? (ks.ClassName === 'CurveAnimation' ? compileCurveAnimation(ks) : compileSequence(ks)) : null;
    tr.props.Length = tr.seq ? tr.seq.length : 0;
    tr.props.Looped = tr.seq ? !!tr.seq.loop : false;
    tr.props.Priority = tr.seq ? tr.seq.priority : 'Action';
    tr.animator = animator; tr.time = 0; tr.weight = 0; tr.target = 0; tr.fade = 0; tr.fadeFrom = 0; tr.playing = false;
    return tr;
  }
  playTrack(tr, fade, weight, speed) {
    const a = tr.animator;
    if (!a || a.destroyed) return;
    a.tracks = a.tracks || [];
    if (!a.tracks.includes(tr)) a.tracks.push(tr);
    this.animators.add(a);
    if (!tr.playing) { tr.time = 0; tr.ended = false; }
    tr.playing = true;
    tr.fadeFrom = tr.weight; tr.target = Math.max(0, +weight); tr.fade = Math.max(0, +fade);
    if (tr.fade === 0) tr.weight = tr.target;
    tr.props.Speed = +speed; tr.props.IsPlaying = true; tr.props.WeightTarget = tr.target; tr.props.TimePosition = tr.time; tr.lastTime = tr.time;
    this.fire(a, 'AnimationPlayed', [tr]);
    if (a.parent && (a.parent.ClassName === 'AnimationController' || a.parent.ClassName === 'Humanoid')) this.fire(a.parent, 'AnimationPlayed', [tr]); // (Humanoid's: deprecated)
  }
  stopTrack(tr, fade) { stopTrack(tr, +fade, this.trackOps()); }
  trackOps() { return { fire: (i, e, a) => this.fire(i, e, a), set: (i, k, v) => { i.props[k] = v; if (k === 'TimePosition') i.lastTime = v; } }; }
  stepAnimator(a, dt) {
    for (const tr of a.tracks || []) if (tr.props.TimePosition !== tr.lastTime) tr.time = tr.props.TimePosition; // a script seeked
    stepTracks(a, dt, this.trackOps());
  }
  // A CustomEventReceiver's Source changed (classes/CustomEventReceiver.yaml): the old event lets it go, the new one takes it.
  receiverMoved(r) {
    const old = r.lastSource || null, now = r.props.Source && r.props.Source.ClassName === 'CustomEvent' ? r.props.Source : null;
    if (old === now) return;
    r.lastSource = now;
    if (old) { old.receivers && old.receivers.delete(r); this.fire(r, 'EventDisconnected', [old]); this.fire(old, 'ReceiverDisconnected', [r]); }
    if (now) { (now.receivers || (now.receivers = new Set())).add(r); this.fire(r, 'EventConnected', [now]); this.fire(now, 'ReceiverConnected', [r]); }
  }
  // A HopperBin chosen (on: the player's other HopperBins deselected and Tools put away first) or let go (runtime's
  // hotbar, ToggleSelect, Disable, leaving the Backpack: classes/HopperBin.yaml).
  selectBin(bin, on, player = null) {
    const pack = bin.parent && bin.parent.ClassName === 'Backpack' ? bin.parent : null;
    player = player || (pack && pack.parent && pack.parent.ClassName === 'Player' ? pack.parent : null);
    if (!!bin.props.Active === !!on) return;
    if (on) {
      if (!player || !pack) return; // (only from a player's Backpack)
      this.deselectBins(player, bin);
      const ch = player.props.Character;
      if (ch) for (const t of ch.children.slice()) if (isA(t.ClassName, 'Tool')) this.setParent(t, pack);
      this.set(bin, 'Active', true);
      this.fire(bin, 'Selected', [this.mouseOf(player)]);
    } else {
      this.set(bin, 'Active', false);
      this.fire(bin, 'Deselected', []);
    }
  }
  deselectBins(player, keep = null) {
    const pack = player.children.find(c => c.ClassName === 'Backpack');
    if (pack) for (const b of pack.children.slice()) if (b.ClassName === 'HopperBin' && b !== keep && b.props.Active) this.selectBin(b, false, player);
  }
  // An AnimationPlayer's IsPlaying, as the engine writes it (read only to scripts).
  playerState(p, on) { if (p.props.IsPlaying !== on) { p.props.IsPlaying = on; this.notify(p, 'IsPlaying'); this.fire(p, 'Changed', ['IsPlaying']); } }
  // Each frame: every AnimationPlayer in the game with its content loaded moves on (classes/AnimationPlayer.yaml).
  // The VideoPlayers' clocks: a new VideoContent loads again (while playing) or leaves it unloaded; a playing, loaded one in
  // the game moves at PlaybackSpeed (0 to 1) and at its end loops (DidLoop) or stops (DidEnd; back to 0).
  stepVideo(dt) {
    for (const v of [...this.videoPlayers]) {
      if (v.destroyed) { this.videoPlayers.delete(v); continue; }
      const P = v.props;
      if (v.videoLoad && v.videoLoad.uri !== videoUri(P.VideoContent)) { videoUnload(this, v); if (P.IsPlaying) videoPlaying(this, v, true); }
      if (!P.IsPlaying || !P.IsLoaded || !this.inGame(v)) continue;
      const len = P.TimeLength, tp = Math.max(0, P.TimePosition) + dt * Math.min(1, Math.max(0, +P.PlaybackSpeed || 0));
      if (!(len > 0) || tp < len) { P.TimePosition = tp; continue; }
      if (P.Looping) { P.TimePosition = tp % len; this.fire(v, 'DidLoop', []); continue; }
      P.TimePosition = 0; this.fire(v, 'Changed', ['TimePosition']);
      videoPlaying(this, v, false);
      this.fire(v, 'DidEnd', []);
    }
  }
  stepAnimationPlayers(dt) {
    for (const p of [...this.animationPlayers]) {
      if (p.destroyed) { this.animationPlayers.delete(p); continue; }
      if (!this.inGame(p)) continue;
      const a = playerAnim(p), P = p.props, uri = P.AnimationContent instanceof ContentV && P.AnimationContent.kind === 'Uri' ? P.AnimationContent.uri : '';
      if (a.uri !== uri) { a.uri = uri; a.record = null; a.loading = null; a.frame = 0; a.autoplayed = false; }
      if (!a.record) {
        if (uri && !a.loading) a.loading = animatedImageOf(this, P.AnimationContent).then(r => { if (a.uri === uri) a.record = r; }, () => {});
        if (!a.record) continue;
      }
      if (P.AutoPlay && !a.autoplayed) { a.autoplayed = true; if (!a.paused && !a.stopped) a.playing = true; }
      const c = activeClip(a);
      if (!c || !c.length) continue;
      const len = clipLength(c);
      if (a.playing && !P.IsPlaying) { // (starting: from the beginning unless resuming a pause)
        if (!a.paused) P.TimePosition = P.Speed < 0 ? len : 0;
        a.paused = false; a.stopped = false; this.playerState(p, true);
      }
      let t = +P.TimePosition || 0;
      if (P.IsPlaying && P.Enabled) {
        t += dt * P.Speed;
        if (t >= len || t < 0) {
          if (P.Loop && len > 0) t = ((t % len) + len) % len;
          else { t = Math.max(0, Math.min(len, t)); a.playing = false; P.TimePosition = t; this.playerState(p, false); this.fire(p, 'Ended', []); }
        }
        P.TimePosition = t; // (playing on doesn't fire Changed, as a Sound's TimePosition doesn't: UNSURE)
      }
      const f = frameAt(c, Math.min(Math.max(0, t), len - 1e-9));
      if (f !== a.frame) { a.frame = f; a.frameName = c[f - 1] && c[f - 1].FrameName; this.notify(p, 'CurrentFrame'); }
    }
  }
  // A Motor (and a Motor6D) in the Workspace turns its CurrentAngle toward DesiredAngle, by at most MaxVelocity radians
  // per physics frame (1/60 s), when MaxVelocity is above 0 (classes/Motor.yaml): what the classic R6 Animate script's
  // SetDesiredAngle calls swing limbs with. OURS: straight toward it, not round the shorter way (UNSURE).
  stepMotors(dt) {
    for (const m of [...this.motors]) {
      const P = m.props;
      if (m.destroyed) { this.motors.delete(m); continue; }
      if (!(P.MaxVelocity > 0) || P.CurrentAngle === P.DesiredAngle || !isDescendant(m, this.workspace)) { if (!m.parent || P.CurrentAngle === P.DesiredAngle || !(P.MaxVelocity > 0)) this.motors.delete(m); continue; }
      const d = P.DesiredAngle - P.CurrentAngle, step = P.MaxVelocity * dt * 60;
      this.set(m, 'CurrentAngle', Math.abs(d) <= step ? P.DesiredAngle : P.CurrentAngle + Math.sign(d) * step);
    }
  }
  stepAnimations(dt) {
    for (const a of [...this.animators]) {
      if (a.destroyed || !(a.tracks && a.tracks.length)) { this.animators.delete(a); if (a.posed) this.poseModel(a); continue; }
      this.stepAnimator(a, dt);
      if (a.parent && (a.parent.ClassName === 'AnimationController' || (a.parent.ClassName === 'Humanoid' && ownBody(a.parent.parent)))) this.poseModel(a); // (a rig with a body of its own: its Motor6Ds)
    }
  }
  // An AnimationController's Animator moves its model's parts: each Motor6D (or AnimationConstraint: its Attachment1's
  // part, as its Part1; or a Bone, by its own name) whose Part1 is named by a pose of the playing
  // tracks gets that pose as its Transform (blended toward none by the tracks' weight); one no longer posed goes back to
  // none. The assemblies holding them are placed again from their roots (Part1 = Part0 * C0 * Transform * C1:Inverse()).
  poseModel(a) {
    const model = a.parent && a.parent.parent, joints = a.destroyed ? new Map() : animatedJoints(a), now = new Set();
    const walk = i => { for (const c of i.children) { const p1 = posedPart(c), key = p1 ? p1.props.Name : c.ClassName === 'Bone' ? c.props.Name : null; if (key) { const s = joints.get(key); if (s) { c.props.Transform = s.w >= 1 ? s.cf : new CF().lerp(s.cf, s.w); now.add(c); } } walk(c); } }; // (a Bone by its own name)
    if (model && joints.size) walk(model);
    const all = new Set([...(a.posed || []), ...now]);
    for (const j of a.posed || []) if (!now.has(j)) j.props.Transform = new CF();
    a.posed = now.size ? now : null;
    if (!all.size) return;
    this.assemblies.flush();
    const placed = new Set();
    for (const j of all) { const as = this.assemblies.of.get(posedPart(j)); if (as && !placed.has(as)) { placed.add(as); this.assemblies.place(as); } }
  }
  // Instance:Clone(): a copy of inst and its Archivable descendants, parent
  // nil. References inside the copied tree (a Model's PrimaryPart, an
  // ObjectValue's Value) point at the copies; outside ones are kept.
  // Instance.fromExisting: its class and property values (Instances it points to kept), attributes and tags; no
  // descendants, no parent; Archivable doesn't matter.
  fromExisting(inst) {
    const c = new Instance(this, inst.ClassName);
    for (const [k, v] of Object.entries(inst.props)) c.props[k] = v instanceof V3 ? new V3(v.x, v.y, v.z) : v instanceof C3 ? new C3(v.r, v.g, v.b) : v;
    if (inst.attributes) c.attributes = new Map(inst.attributes);
    if (inst.tags) for (const t of inst.tags) this.addTag(c, t);
    return c;
  }
  clone(inst) {
    if (!inst.props.Archivable) return null;
    const map = new Map();
    const copy = i => {
      const c = new Instance(this, i.ClassName);
      for (const [k, v] of Object.entries({ ...i.props, ...(i.unstyled || {}) })) c.props[k] = v instanceof V3 ? new V3(v.x, v.y, v.z) : v instanceof C3 ? new C3(v.r, v.g, v.b) : v; // (what scripts see: not a style's values)
      for (const m of ['styleProps', 'transitions', 'conditions']) if (i[m]) c[m] = new Map(i[m]); // (a StyleRule's properties and transitions, a StyleQuery's conditions)
      if (i.attributes) c.attributes = new Map(i.attributes);
      if (i.path2d) c.path2d = i.path2d.map(cp => cp.slice()); // (a Path2D's control points)
      if (i.curveKeys) c.curveKeys = i.curveKeys.map(k => ({ ...k })); // (a curve's keys, a MarkerCurve's markers)
      if (i.markers) c.markers = i.markers.map(m => ({ ...m }));
      if (i.tags) for (const t of i.tags) this.addTag(c, t); // (outside the DataModel: no signals yet)
      map.set(i, c);
      for (const ch of i.children) if (ch.props.Archivable) { const cc = copy(ch); cc.parent = c; c.children.push(cc); }
      return c;
    };
    const root = copy(inst);
    for (const c of map.values()) for (const [k, v] of Object.entries(c.props)) if (v instanceof Instance && map.has(v)) c.props[k] = map.get(v);
    return root;
  }
  // TextBox focus (one at a time). ClearTextOnFocus empties Text before Focused fires (OURS: the order).
  // Watchers hear (box, 'Focus'); the GUI shows the box's text field and gives it the keyboard.
  focusTextBox(tb) {
    if (this.focusedTextBox === tb || tb.destroyed) return;
    if (this.focusedTextBox) this.releaseTextBox(this.focusedTextBox, false);
    this.focusedTextBox = tb;
    if (tb.props.ClearTextOnFocus) this.set(tb, 'Text', '');
    this.notify(tb, 'Focus');
    this.fire(tb, 'Focused', []);
    if (this.services.UserInputService) this.fire(this.services.UserInputService, 'TextBoxFocused', [tb]);
  }
  releaseTextBox(tb, enterPressed) {
    if (this.focusedTextBox !== tb) return;
    this.focusedTextBox = null;
    this.notify(tb, 'Focus');
    this.fire(tb, 'FocusLost', [!!enterPressed, (this.hooks.input && this.hooks.input.focusInput) || null]); // (the InputObject that let go: Enter's key, a click elsewhere)
    if (this.services.UserInputService) this.fire(this.services.UserInputService, 'TextBoxFocusReleased', [tb]);
  }
  watch(fn) { this.watchers.push(fn); return () => { this.watchers = this.watchers.filter(w => w !== fn); }; } // (returns the unwatch)
  onEvent(fn) { this.eventHooks.push(fn); }

  // WorldRoot:Raycast's engine half (web/raycast.js): the nearest queryable part the ray
  // enters. Rays longer than 15000 studs are cut there (UNSURE: Roblox's documented cap).
  // group: a collision group name (WorldRoot queries from scripts: the params' CollisionGroup); parts whose group doesn't
  // collide with it are skipped. None (the engine's own rays: the mouse, prompts' line of sight): every group.
  // root: the WorldRoot searched (the Workspace unless given; a WorldModel: its own descendants, no Terrain).
  raycast(origin, direction, { root = this.workspace, filter = [], include = false, respectCanCollide = false, ignoreWater = false, group = null } = {}) {
    const len = Math.min(Math.hypot(direction.x, direction.y, direction.z), 15000);
    if (!(len > 0)) return [];
    const dir = [direction.x / Math.hypot(direction.x, direction.y, direction.z), direction.y / Math.hypot(direction.x, direction.y, direction.z), direction.z / Math.hypot(direction.x, direction.y, direction.z)];
    const listed = new Set(filter.filter(i => i instanceof Instance));
    const inList = inst => { for (let a = inst; a; a = a.parent) if (listed.has(a)) return true; return false; };
    const cands = [];
    const walk = inst => {
      for (const c of inst.children) {
        if (isA(c.ClassName, 'BasePart') && c.ClassName !== 'Terrain' && c.props.CFrame && c.props.CanQuery !== false && !(respectCanCollide && !c.props.CanCollide) && inList(c) === include && this.inGroup(c, group)) {
          const shape = isA(c.ClassName, 'TriangleMeshPart') ? 'Mesh' : shapeName(c);
          cands.push({ inst: c, cf: shape === 'Mesh' ? boxCFrame(c) : c.props.CFrame, size: c.props.Size, shape, mesh: shape === 'Mesh' });
        }
        walk(c);
      }
    };
    walk(root);
    let hit = castRay([origin.x, origin.y, origin.z], dir, len, cands, this.hooks.meshRaycast);
    // Terrain (its surface as drawn; water unless IgnoreWater), when the filter lets it through.
    const T = root === this.workspace && this.workspace.children.find(c => c.ClassName === 'Terrain');
    if (T && T.voxels && inList(T) === include && this.inGroup(T, group)) {
      const th = T.voxels.raycast([origin.x, origin.y, origin.z], dir, hit ? hit.t : len, ignoreWater);
      if (th) hit = { inst: T, t: th.t, normal: th.normal, material: th.material };
    }
    if (!hit) return [];
    const p = [0, 1, 2].map(k => [origin.x, origin.y, origin.z][k] + dir[k] * hit.t);
    return [hit.inst, new V3(...p), new V3(...hit.normal), enumItem('Material', hit.material || hit.inst.props.Material || 'Plastic'), hit.t];
  }
  inGroup(part, group) { return group == null || this.groups.collides(group, part.props.CollisionGroup || 'Default'); }
  notify(inst, key) { for (const w of this.watchers) w(inst, key); }
  // An AudioPlayer's Asset decoded (buf) or failed (null): GetWaveformAsync's waiting threads get their samples.
  waveformReady(a) {
    const w = a.waveWaiters; a.waveWaiters = null;
    for (const x of w || []) this.fire(a, x.ev, [waveform(a.buf, x.range, x.n)]);
  }
  // CollectionService:CreateCollection's engine half: a compiled query and its root, rescanned only when something a
  // query can see changed (a parent, a name, tags, attributes, a property it names) or always when it has :in-radius.
  collectionNew(query, root) {
    const sel = compileSelector(query);
    if (!(root instanceof Instance)) throw new Error('CreateCollection: root must be an Instance');
    if (!this.collectionWatch) this.collectionWatch = this.watch((inst, key) => {
      const any = key === 'Parent' || key === 'Name' || key === 'Tags' || key === 'Attributes';
      for (const r of this.collections.values()) if (any || r.sel.props.has(key)) r.dirty = true;
    });
    const id = ++this.collectionSeq;
    this.collections.set(id, { sel, root, dirty: true });
    return id;
  }
  // What the collection's query matches now (tree order), or null when nothing it can see changed since the last scan.
  collectionScan(id, force = false) {
    const r = this.collections.get(id);
    if (!r || (!r.dirty && !r.sel.dynamic && !force)) return null;
    r.dirty = false;
    return r.root.destroyed ? [] : queryDescendants(r.root, r.sel, this.selectorEnv());
  }
  collectionMatches(id, inst) {
    const r = this.collections.get(id);
    return !!r && !r.root.destroyed && inst instanceof Instance && !inst.destroyed && matchesSelector(inst, r.sel, r.root, this.selectorEnv());
  }
  // What web/selector.js asks of instances: IsA, a position (:in-radius) and a property's value.
  selectorEnv() {
    return this._selEnv || (this._selEnv = {
      isA,
      positionOf: i => isA(i.ClassName, 'BasePart') ? i.props.CFrame : isA(i.ClassName, 'Model') ? modelPivot(i) : isA(i.ClassName, 'Attachment') ? this.attachmentWorld(i).WorldCFrame : null,
      prop: (i, key) => { const k = realKey(i, key); return typeof k === 'string' && k in i.props ? scriptValue(i, k) : undefined; },
    });
  }
  // Shapecasts' engine half: the moving solid, every queryable part whose box its path's box meets, the nearest contact.
  shapecast(kind, a, b, dir, { root = this.workspace, filter = [], include = false, respectCanCollide = false, group = null } = {}) {
    const len = Math.min(Math.hypot(dir.x, dir.y, dir.z), 15000);
    if (!(len > 0)) return [];
    const u = [dir.x / len, dir.y / len, dir.z / len], I = [1, 0, 0, 0, 1, 0, 0, 0, 1], shapeOf = shapeName;
    let A, self = null;
    if (kind === 'block') A = solid('Block', a.m, [b.x, b.y, b.z]);
    else if (kind === 'sphere') A = solid('Ball', [a.x, a.y, a.z, ...I], [2 * b, 2 * b, 2 * b]);
    else { self = a; const o = b instanceof LuaTable ? new Map(b.entries) : new Map(), cf = o.get(1) instanceof CF ? o.get(1) : boxCFrame(a), sz = o.get(2) instanceof V3 ? o.get(2) : a.props.Size; A = solid(shapeOf(a), cf.m, [sz.x, sz.y, sz.z]); }
    // The path's box: A's box at the start and at the end.
    const ext = [0, 1, 2].map(k => { const e = [0, 0, 0]; e[k] = 1; const hi = A.support(e)[k], lo = A.support(e.map(x => -x))[k]; return [lo, hi]; });
    const lo = ext.map(([l], k) => Math.min(l, l + u[k] * len)), hi = ext.map(([, h], k) => Math.max(h, h + u[k] * len));
    const listed = new Set(filter.filter(i => i instanceof Instance)), inList = inst => { for (let x = inst; x; x = x.parent) if (listed.has(x)) return true; return false; };
    let best = null;
    const walk = inst => {
      for (const c of inst.children) {
        if (c !== self && isA(c.ClassName, 'BasePart') && c.ClassName !== 'Terrain' && c.props.CFrame && (respectCanCollide ? c.props.CanCollide !== false : c.props.CanQuery !== false) && inList(c) === include && this.inGroup(c, group)) {
          const m = boxCFrame(c).m, S = c.props.Size;
          const e = [0, 1, 2].map(k => (Math.abs(m[3 + k * 3]) * S.x + Math.abs(m[4 + k * 3]) * S.y + Math.abs(m[5 + k * 3]) * S.z) / 2);
          if ([0, 1, 2].every(k => m[k] + e[k] >= lo[k] && m[k] - e[k] <= hi[k])) {
            const h = castAny(A, u, best ? best.t : len, this.exactSolid(c));
            if (h && h.point && (!best || h.t < best.t)) best = { ...h, inst: c };
          }
        }
        walk(c);
      }
    };
    walk(root);
    if (!best) return [];
    return [best.inst, new V3(...best.point), new V3(...best.normal), enumItem('Material', best.inst.props.Material || 'Plastic'), best.t];
  }
  // A part's solid for the exact queries and shapecasts (web/overlap.js): its shape; a MeshPart's or union's by its
  // CollisionFidelity once the renderer has its triangles (meshSolid; dm.hooks.meshTris), else its box.
  exactSolid(p) {
    const S = [p.props.Size.x, p.props.Size.y, p.props.Size.z], fid = enumName(p.props.CollisionFidelity);
    if (isA(p.ClassName, 'TriangleMeshPart') && fid !== 'Box' && this.hooks.meshTris) {
      const t = this.hooks.meshTris(p), hull = fid === 'Hull' || (fid === 'Tunable' && p.props.CollisionPrecision < 0.5);
      if (t) { // (kept while its CFrame, Size, triangles and fidelity are the same: a character's touches ask every frame)
        const c = p.solidCache;
        if (c && c.cf === p.props.CFrame && c.size === p.props.Size && c.tris === t.tris && c.hull === hull) return c.solid;
        const solid = meshSolid(p.props.CFrame.m, S, t.tris, t.closed, hull);
        p.solidCache = { cf: p.props.CFrame, size: p.props.Size, tris: t.tris, hull, solid };
        return solid;
      }
    }
    return solid(shapeName(p), boxCFrame(p).m, S);
  }
  // The spatial queries' engine half (Workspace:GetPartBoundsInBox and the rest, above; web/overlap.js).
  overlap(kind, a, b, { root = this.workspace, filter = [], include = false, respectCanCollide = false, maxParts = 0, tolerance = 0, shrink = 1e-3, touching = false, group = null } = {}) {
    const listed = new Set(filter.filter(i => i instanceof Instance)), inList = inst => { for (let x = inst; x; x = x.parent) if (listed.has(x)) return true; return false; };
    const m = cf => cf.m, half = s => [s.x / 2, s.y / 2, s.z / 2];
    let test, centre;
    if (kind === 'box') { const h = half(b).map(v => v + tolerance); test = p => obbOverlap(m(a), h, m(boxCFrame(p)), half(p.props.Size)); centre = [a.x, a.y, a.z]; }
    else if (kind === 'sphere') { const c = [a.x, a.y, a.z], r = b + tolerance; test = p => sphereObb(c, r, m(boxCFrame(p)), half(p.props.Size)); centre = c; }
    else {
      // Exact: each part's shape; a MeshPart's or union's by its CollisionFidelity once the renderer has its triangles
      // (web/overlap.js meshSolid; dm.hooks.meshTris), else its box. Boxes first, to skip what's far.
      const exact = p => this.exactSolid(p);
      const ac = boxCFrame(a), A = exact(a), ha = half(a.props.Size);
      test = p => p !== a && obbOverlap(m(ac), ha, m(boxCFrame(p)), half(p.props.Size)) && overlapAny(A, exact(p), shrink);
      centre = [ac.x, ac.y, ac.z];
    }
    const out = [];
    const walk = inst => {
      for (const c of inst.children) {
        if (isA(c.ClassName, 'BasePart') && c.ClassName !== 'Terrain' && c.props.CFrame && (touching ? c.props.CanTouch !== false : respectCanCollide ? c.props.CanCollide !== false : c.props.CanQuery !== false) && inList(c) === include && this.inGroup(c, group) && test(c)) out.push(c);
        walk(c);
      }
    };
    walk(root);
    if (maxParts > 0 && out.length > maxParts) {
      const d = p => Math.hypot(p.props.CFrame.x - centre[0], p.props.CFrame.y - centre[1], p.props.CFrame.z - centre[2]);
      out.sort((x, y) => d(x) - d(y)); out.length = maxParts;
    }
    return out;
  }

  // Every rigid joint (JointInstances, WeldConstraints) that holds this part, wherever the joint is parented.
  jointsTouching(p) {
    const out = [], walk = i => { for (const c of i.children) { if (isJoint(c.ClassName) && (c.props.Part0 === p || c.props.Part1 === p)) out.push(c); walk(c); } };
    walk(this.workspace);
    return out;
  }
  // ---- sounds (Sound, above): their clocks; runtime/soundplayer.js makes them heard
  soundState(s, playing, tp) {
    const P = s.props, before = [P.Playing, P.TimePosition];
    if (tp !== undefined) P.TimePosition = tp;
    P.Playing = playing; P.IsPlaying = playing; P.IsPaused = !playing;
    if (playing) this.playingSounds.add(s); else this.playingSounds.delete(s);
    if (before[0] !== playing) this.fire(s, 'Changed', ['Playing']);
    if (before[1] !== P.TimePosition) this.fire(s, 'Changed', ['TimePosition']);
    this.notify(s, 'Playback');
  }
  // Sounds that left the DataModel: a PlayOnRemove one plays a copy once ("will play when it is removed").
  soundsLeft(root) {
    const walk = i => { if (i.ClassName === 'Sound' && i.props.PlayOnRemove && this.hooks.sound) this.hooks.sound.oneShot(i); i.children.forEach(walk); };
    walk(root);
  }
  stepSounds(dt) {
    for (const s of this.playingSounds) {
      if (s.destroyed) { this.playingSounds.delete(s); continue; }
      const P = s.props, len = P.TimeLength;
      if (!P.IsLoaded || !(len > 0) || !this.inGame(s)) continue; // (waits until it's loaded and in the game)
      const R = P.PlaybackRegionsEnabled ? P.PlaybackRegion : null, L = P.LoopRegion;
      const start = R ? Math.max(0, R.min) : 0, end = R ? Math.min(len, R.max) : len;
      const ls = R ? Math.max(start, L.min) : start, le = R ? Math.min(end, L.max) : end;
      let tp = Math.max(P.TimePosition, start) + dt * Math.max(0, P.PlaybackSpeed);
      if (P.Looped && tp >= le && le > ls) {
        while (tp >= le) tp -= le - ls;
        P.TimePosition = tp;
        s.loops = (s.loops || 0) + 1;
        this.fire(s, 'DidLoop', [P.SoundId, s.loops]);
      } else if (!P.Looped && tp >= end) {
        this.soundState(s, false, 0);
        this.fire(s, 'Ended', [P.SoundId]);
      } else P.TimePosition = tp;
    }
  }

  // ---- the audio API (AudioPlayer and the rest, above): wires, AudioPlayer clocks, audibility
  mixerTime() { return 1000 + (this.clock || 0); }
  audioState(a, playing) {
    const P = a.props;
    if (playing) { const R = P.PlaybackRegion; if (R && P.TimePosition < Math.max(0, R.min)) { P.TimePosition = Math.max(0, R.min); this.fire(a, 'Changed', ['TimePosition']); } }
    if (playing) this.playingAudio.add(a); else this.playingAudio.delete(a);
    if (P.IsPlaying !== playing) { P.IsPlaying = playing; this.fire(a, 'Changed', ['IsPlaying']); }
    this.notify(a, 'Playback');
  }
  audioSchedule(a, kind, at) {
    const id = this.nextAudioAction = (this.nextAudioAction || 0) + 1;
    (this.audioActions || (this.audioActions = [])).push({ id, player: a, kind, at });
    return id;
  }
  runAudioActions() {
    const now = this.mixerTime();
    this.audioActions = this.audioActions.filter(x => {
      if (x.at > now) return true;
      if (!x.player.destroyed) this.audioState(x.player, x.kind === 'play');
      return false;
    });
  }
  // An AudioPlayer entering the DataModel for the first time with AutoPlay plays.
  audioEntered(root) {
    const walk = i => { if (i.ClassName === 'AudioPlayer' && !i.everIn) { i.everIn = true; if (i.props.AutoPlay) this.audioState(i, true); } i.children.forEach(walk); };
    walk(root);
  }
  stepAudio(dt) {
    for (const a of this.playingAudio) {
      if (a.destroyed) { this.playingAudio.delete(a); continue; }
      const P = a.props, len = P.TimeLength;
      if (!P.IsReady || !(len > 0) || !this.inGame(a)) continue; // (waits until it's loaded and in the game)
      const R = P.PlaybackRegion, L = P.LoopRegion, start = Math.max(0, R.min), end = Math.min(len, R.max);
      const ls = Math.max(start, L.min), le = Math.min(end, L.max);
      let tp = Math.max(P.TimePosition, start) + dt * Math.min(20, Math.max(0, P.PlaybackSpeed));
      if (P.Looping && tp >= le && le > ls) {
        while (tp >= le) tp -= le - ls;
        P.TimePosition = tp;
        this.fire(a, 'Looped', []);
      } else if (!P.Looping && tp >= end) {
        P.TimePosition = start; this.fire(a, 'Changed', ['TimePosition']);
        this.audioState(a, false);
        this.fire(a, 'Ended', []);
      } else P.TimePosition = tp;
    }
  }
  /** Wires connected at an instance's pin. */
  wiresAt(inst, pin) {
    const out = [];
    for (const w of this.audioSets.Wire) if (w.linked && ((w.linked.src === inst && w.linked.sn === pin) || (w.linked.tgt === inst && w.linked.tn === pin))) out.push(w);
    return out;
  }
  // Which wires are Connected (Wire, above): those set to existing pins, in the order they connected, each refused if it
  // would close a loop. Each change fires Changed and both ends' WiringChanged (disconnections first).
  rewire() {
    const W = this.audioSets.Wire, ok = w => {
      const P = w.props, S = P.SourceInstance, T = P.TargetInstance;
      if (w.destroyed || !S || !T || S.destroyed || T.destroyed || S === T) return null;
      const ps = AUDIO_PINS[S.ClassName], pt = AUDIO_PINS[T.ClassName];
      if (!ps || !pt || !ps[1].includes(P.SourceName) || !pt[0].includes(P.TargetName)) return null;
      if (T.ClassName === 'VideoDisplay' && S.ClassName !== 'VideoPlayer') return null; // (a picture comes only from a VideoPlayer)
      return { src: S, sn: P.SourceName, tgt: T, tn: P.TargetName };
    };
    const order = [...W].filter(w => w.linked).sort((a, b) => a.linkedAt - b.linkedAt).concat([...W].filter(w => !w.linked));
    const next = new Map(), edges = new Map(), reaches = (from, to) => { const seen = new Set([from]), st = [from]; while (st.length) { const x = st.pop(); if (x === to) return true; for (const y of edges.get(x) || []) if (!seen.has(y)) { seen.add(y); st.push(y); } } return false; };
    for (const w of order) {
      const l = ok(w);
      if (!l || reaches(l.tgt, l.src)) continue;
      const same = w.linked && w.linked.src === l.src && w.linked.sn === l.sn && w.linked.tgt === l.tgt && w.linked.tn === l.tn;
      next.set(w, same ? w.linked : l);
      (edges.get(l.src) || edges.set(l.src, []).get(l.src)).push(l.tgt);
    }
    const off = [], on = [];
    for (const w of order) { const n = next.get(w) || null; if (n === w.linked) continue; if (w.linked) off.push([w, w.linked]); if (n) on.push([w, n]); }
    for (const [w, l] of off) w.linked = null;
    for (const [w, l] of on) { w.linked = l; w.linkedAt = this.wireSerial = (this.wireSerial || 0) + 1; }
    for (const w of W) if (w.destroyed && !w.linked) W.delete(w);
    const tell = (w, l, c) => { this.fire(l.src, 'WiringChanged', [c, l.sn, w, l.tgt]); this.fire(l.tgt, 'WiringChanged', [c, l.tn, w, l.src]); };
    for (const [w, l] of off) { if (!next.has(w)) this.setConnected(w, false); tell(w, l, false); }
    for (const [w, l] of on) { this.setConnected(w, true); tell(w, l, true); }
    if (off.length || on.length) this.notify(this.game, 'Wiring');
  }
  setConnected(w, c) { if (w.props.Connected === c) return; w.props.Connected = c; this.notify(w, 'Connected'); if (!w.destroyed) this.fire(w, 'Changed', ['Connected']); }
  // Where an emitter or listener is: its PositionInstance's (PositionType Instance) or its parent's world CFrame (an
  // Attachment, a Camera, a part or a model), or null (silent, deaf).
  audioCFrame(i) {
    const at = enumName(i.props.PositionType) === 'Instance' ? i.props.PositionInstance : i.parent;
    if (!at || at.destroyed) return null;
    if (isA(at.ClassName, 'Attachment')) return at.parent ? this.attachmentWorld(at).WorldCFrame : null;
    if (isA(at.ClassName, 'Camera') || isA(at.ClassName, 'BasePart')) return at.props.CFrame || null;
    if (isA(at.ClassName, 'Model')) return modelPivot(at);
    return null;
  }
  /** How loud a listener hears an emitter, 0 to 1: both ends' distance and angle curves multiplied (0 out of their
   *  shared AudioInteractionGroup, or when either has no place). OURS: a listener's default distance curve is 1. */
  audibility(e, l) {
    if (e.props.AudioInteractionGroup !== l.props.AudioInteractionGroup) return 0;
    const ec = this.audioCFrame(e), lc = this.audioCFrame(l);
    if (!ec || !lc) return 0;
    const d = [lc.x - ec.x, lc.y - ec.y, lc.z - ec.z], dist = Math.hypot(...d);
    const angle = (cf, v) => { const n = Math.hypot(...v); if (n < 1e-9) return 0; const lk = [-cf.m[5], -cf.m[8], -cf.m[11]]; return Math.acos(Math.max(-1, Math.min(1, (lk[0] * v[0] + lk[1] * v[1] + lk[2] * v[2]) / n))) * 180 / Math.PI; };
    const ea = curveAt(e.angleCurve || [], angle(ec, d)), la = curveAt(l.angleCurve || [], angle(lc, d.map(x => -x))), ld = curveAt(l.distCurve || [], dist);
    return emitterRolloff(e.props, e.distCurve, dist) * (ea ?? 1) * (la ?? 1) * (ld ?? 1);
  }

  // ---- teams: a player's Team, TeamColor and Neutral move together (Teams, above)
  teamOf(player) { const P = player.props; return P.Team && !P.Neutral && !P.Team.destroyed ? P.Team : null; }
  setTeam(player, key, value) {
    const P = player.props, was = this.teamOf(player), before = { Team: P.Team, TeamColor: P.TeamColor, Neutral: P.Neutral };
    if (key === 'Team') { P.Team = value; if (value) { P.TeamColor = value.props.TeamColor; P.Neutral = false; } }
    else if (key === 'TeamColor') {
      P.TeamColor = value;
      const teams = this.services.Teams, t = teams && teams.children.find(c => c.ClassName === 'Team' && c.props.TeamColor && value && c.props.TeamColor.number === value.number);
      P.Team = t || null; P.Neutral = !t;
    } else P.Neutral = !!value;
    for (const k of ['Team', 'TeamColor', 'Neutral']) if (!sameValue(before[k], P[k])) { this.notify(player, k); this.fire(player, 'Changed', [k]); }
    const now = this.teamOf(player);
    if (was !== now) { if (was) this.fire(was, 'PlayerRemoved', [player]); if (now) this.fire(now, 'PlayerAdded', [player]); }
  }
  // A joining player: the AutoAssignable team with the fewest players, or Neutral.
  autoAssignTeam(player) {
    const teams = this.services.Teams, list = teams ? teams.children.filter(c => c.ClassName === 'Team' && c.props.AutoAssignable) : [];
    if (!list.length) return this.setTeam(player, 'Neutral', true);
    const count = t => this.service('Players').children.filter(p => p !== player && this.teamOf(p) === t).length;
    let best = list[0]; for (const t of list) if (count(t) < count(best)) best = t;
    this.setTeam(player, 'Team', best);
  }

  // ---- attributes and tags (Instance:SetAttribute, AddTag; CollectionService)
  setAttribute(inst, name, value) {
    const A = inst.attributes || (inst.attributes = new Map());
    if (value === null) { if (!A.has(name)) return; A.delete(name); }
    else { if (A.has(name) && sameValue(A.get(name), value)) return; A.set(name, value); }
    this.fire(inst, 'AttributeChanged', [name]);
    this.fire(inst, 'AttributeChanged:' + name, []);
    this.notify(inst, 'Attributes');
  }
  inGame(inst) { for (let i = inst; i; i = i.parent) if (i === this.game) return true; return false; }
  // CollectionService.ItemAdded / ItemRemoved (deprecated): one of COLLECTED's classes entering or leaving the DataModel.
  collectionMoved(inst, isIn) {
    const cs = this.services.CollectionService; if (!cs) return;
    const walk = i => { if (COLLECTED.has(i.ClassName)) this.fire(cs, isIn ? 'ItemAdded' : 'ItemRemoved', [i]); i.children.forEach(walk); };
    walk(inst);
  }
  // How many instances in the DataModel carry the tag.
  tagCount(tag) { let n = 0; for (const i of this.tagged.get(tag) || []) if (this.inGame(i)) n++; return n; }
  cs() { return this.services.CollectionService || null; }
  addTag(inst, tag) {
    if (inst.tags && inst.tags.has(tag)) return;
    (inst.tags || (inst.tags = new Set())).add(tag);
    if (!this.tagged.has(tag)) this.tagged.set(tag, new Set());
    this.tagged.get(tag).add(inst);
    this.notify(inst, 'Tags');
    if (!this.inGame(inst)) return;
    const cs = this.service('CollectionService');
    if (this.tagCount(tag) === 1) this.fire(cs, 'TagAdded', [tag]);
    this.fire(cs, 'InstanceAdded:' + tag, [inst]);
  }
  removeTag(inst, tag) {
    if (!inst.tags || !inst.tags.has(tag)) return;
    inst.tags.delete(tag);
    const set = this.tagged.get(tag); if (set) { set.delete(inst); if (!set.size) this.tagged.delete(tag); }
    this.notify(inst, 'Tags');
    if (!this.inGame(inst)) return;
    const cs = this.service('CollectionService');
    this.fire(cs, 'InstanceRemoved:' + tag, [inst]);
    if (this.tagCount(tag) === 0) this.fire(cs, 'TagRemoved', [tag]);
  }
  // A subtree entered (isIn) or left the DataModel: its tagged instances' signals, and tags coming or going.
  taggedMoved(root, isIn) {
    const hits = [], walk = i => { if (i.tags && i.tags.size) hits.push(i); i.children.forEach(walk); };
    walk(root);
    if (!hits.length) return;
    const cs = this.service('CollectionService');
    for (const i of hits) for (const tag of i.tags) {
      const n = this.tagCount(tag), inSub = hits.filter(h => h.tags.has(tag)).length;
      if (isIn) { if (n === inSub && i === hits.find(h => h.tags.has(tag))) this.fire(cs, 'TagAdded', [tag]); this.fire(cs, 'InstanceAdded:' + tag, [i]); }
      else { this.fire(cs, 'InstanceRemoved:' + tag, [i]); if (n === 0 && i === hits.find(h => h.tags.has(tag))) this.fire(cs, 'TagRemoved', [tag]); }
    }
  }
  // The game's clock moves on (runtime/play.js each frame): Debris items whose time has come go.
  stepClock(dt) {
    this.lastDt = dt; // (TweenService:SmoothDamp's default)
    this.clock = (this.clock || 0) + dt; this.frames = (this.frames || 0) + 1;
    if (this.explosions && this.explosions.length) for (const e of this.explosions.splice(0)) { if (e.went || e.destroyed || !isDescendant(e, this.workspace)) continue; e.went = this.clock; detonate(this, e); (this.spent || (this.spent = [])).push(e); }
    if (this.spent && this.spent.length) this.spent = this.spent.filter(e => { if (this.clock - e.went < 3) return true; if (!e.destroyed && e.parent) this.setParent(e, null); return false; });
    if (this.cameraTweens && this.cameraTweens.size) stepCameraTweens(this, dt);
    if (this.playingSounds.size) this.stepSounds(dt);
    if (this.audioActions && this.audioActions.length) this.runAudioActions();
    if (this.playingAudio.size) this.stepAudio(dt);
    const d = this.debris;
    if (!d || !d.length) return;
    for (let i = 0; i < d.length;) { if (d[i].at <= this.clock) { const { inst } = d.splice(i, 1)[0]; if (!inst.destroyed) this.destroy(inst); } else i++; }
  }
}
function sameValue(a, b) {
  if (a === b) return true;
  if (a instanceof V3 && b instanceof V3) return a.x === b.x && a.y === b.y && a.z === b.z;
  if (a instanceof C3 && b instanceof C3) return a.r === b.r && a.g === b.g && a.b === b.b;
  if (a instanceof CF) return a.equals(b);
  if ((a instanceof AxesV || a instanceof FacesV || a instanceof InstanceHandleV) && a.equals) return a.equals(b);
  if (a instanceof UDim2 && b instanceof UDim2) return a.xs === b.xs && a.xo === b.xo && a.ys === b.ys && a.yo === b.yo;
  if (a instanceof UDim && b instanceof UDim) return a.s === b.s && a.o === b.o;
  if (a instanceof V2 && b instanceof V2) return a.x === b.x && a.y === b.y;
  if (a instanceof Font) return a.equals(b);
  if (a instanceof NumberRange && b instanceof NumberRange) return a.min === b.min && a.max === b.max;
  if (a instanceof PhysicalProperties || a instanceof Rect) return a.equals(b);
  if ((a instanceof NumberSequence && b instanceof NumberSequence) || (a instanceof ColorSequence && b instanceof ColorSequence)) return a.toString() === b.toString();
  if (a instanceof EnumItem && b instanceof EnumItem) return a.type === b.type && a.name === b.name;
  if (a instanceof BrickColor && b instanceof BrickColor) return a.number === b.number;
  return false;
}
function isDescendant(a, b) { for (let p = a.parent; p; p = p.parent) if (p === b) return true; return false; }

// Properties scripts may read but not write (the engine sets them), as in Roblox.
// Members that are Claude Studio's own, not Roblox's, with their one-line docs: the editor says so
// where it describes them (Roblox's own members get theirs from web/editor/apidocs.json).
export const STUDIO_OWN = new Map([
  ['ParticleEmitter.CastLight', 'Whether the particles light their surroundings, in their average colour, from their centre.'],
  ['ParticleEmitter.LightRange', 'How far, in studs, the light from CastLight reaches.'],
  ['ParticleEmitter.Collision', 'What particles do when they hit a collidable part: pass through, bounce, stick or die.'],
  ['ParticleEmitter.Bounciness', 'The share of a particle\'s speed kept when it bounces off a part (Collision Bounce), 0 to 1.'],
  ['PartOperation.PartColors', 'The colour of each part a solid-modelling operation was made from, shown on its faces unless UsePartColor is set.'],
  ['Enum.ParticleCollision','What a ParticleEmitter\'s particles do when they hit a part (its Collision property).'],
  ['ToonEffect', 'Cel shading for the whole scene: direct light falls into a few flat bands.'],
  ['ToonEffect.Bands', 'How many steps of light a lit surface shows (2 to 8).'],
  ['ToonEffect.Softness', 'How soft the step between two bands is, as a share of a band (0 hard, 0.5 smooth).'],
  ['OutlineEffect', 'Ink lines on the whole scene: around silhouettes and along creases.'],
  ['OutlineEffect.Color', 'The colour of the lines.'],
  ['OutlineEffect.Transparency', 'How see-through the lines are (0 solid, 1 invisible).'],
  ['OutlineEffect.Thickness', 'The width of the lines in pixels (1 to 4).'],
  ['OutlineEffect.DepthSensitivity', 'How small a jump in distance draws a line (0 only big gaps, 1 every step).'],
  ['OutlineEffect.NormalSensitivity', 'How shallow a crease draws a line (0 only sharp corners, 1 gentle bends).'],
  ['PixelEffect', 'A low-resolution, pixel-art look for the whole screen.'],
  ['PixelEffect.PixelSize', 'How many screen pixels make one big pixel (1 to 16).'],
  ['PixelEffect.Colors', 'Levels per colour channel (2 to 32) for a limited palette; 0 keeps every colour.'],
  ['PixelEffect.Dither', 'Whether a limited palette is dithered (an ordered pattern) instead of banded.'],
  ['BodyShape', 'The shape of a generated R15 body, in studs: under a HumanoidDescription, the body its scales and colours apply to.'],
  ['BodyShape.LegLength', 'Hip to sole, in studs.'],
  ['BodyShape.TorsoLength', 'Both torso parts together, in studs.'],
  ['BodyShape.LowerTorsoShare', 'The lower torso\'s share of the torso\'s length (0 to 1).'],
  ['BodyShape.ShoulderWidth', 'Across the shoulders, in studs.'],
  ['BodyShape.HipWidth', 'Across the hips, in studs.'],
  ['BodyShape.TorsoDepth', 'The torso from front to back, in studs.'],
  ['BodyShape.ArmLength', 'Shoulder to wrist, in studs.'],
  ['BodyShape.ForearmShare', 'The forearm\'s share of the arm\'s length (0 to 1).'],
  ['BodyShape.HandLength', 'Wrist to fingertips, in studs.'],
  ['BodyShape.FootLength', 'Heel to toe, in studs.'],
  ['BodyShape.ArmThickness', 'How thick the arms are, in studs.'],
  ['BodyShape.LegThickness', 'How thick the legs are, in studs.'],
  ['BodyShape.HeadHeight', 'The head from chin to top, in studs.'],
  ['BodyShape.HeadWidth', 'The head from side to side, in studs.'],
  ['BodyShape.HeadDepth', 'The head from front to back, in studs.'],
  ['BodyShape.NeckGap', 'The space between the torso\'s top and the head, in studs.'],
  ['BodyShape.Roundness', 'How rounded the limbs and torso are (0 boxes, 1 fully rounded).'],
  ['BodyShape.HeadRoundness', 'How rounded the head is (0 a box, 1 fully rounded).'],
  ['BodyShape.Taper', 'How much the limbs narrow towards their lower ends (0 none, 0.4 strong).'],
  ['BodyShape.Chest', 'How much wider the upper torso is at the shoulders than at the waist (0 none).'],
  ['BodyShape.Face', 'The face on the head: 0 none, 1 our eyes and smile.'],
]);
const ASSEMBLY_READS = new Set(['CFrame', 'Position', 'Orientation', 'Rotation', 'AssemblyRootPart', 'AssemblyMass', 'Active', 'ChildName']);
// A part's mass, as World's bodies have it (runtime/world.js): density x the shape's own volume.
// ContentText (TextLabel's docs): Text as drawn. With RichText its tags go (<br /> a new line), comments too, and its
// escapes (&lt; &gt; &quot; &apos; &amp;) are read.
// A text object's OpenTypeFeatures (classes/TextLabel.yaml): comma-separated feature tags ("zero", "ss03"; "-liga" off,
// "aalt=2"), as CSS font-feature-settings, or the error OpenTypeFeaturesError reports ("Failed to parse features.",
// "Partial feature enabling not supported."). OURS: every well-formed tag is applied (Roblox applies "a supported subset"
// and names the rest "Unsupported feature: <tag>"; the docs don't list it).
export function openType(str) {
  const items = String(str || '').split(',').map(x => x.trim()).filter(Boolean), css = [];
  for (const it of items) {
    if (/\[/.test(it)) return { css: '', error: 'Partial feature enabling not supported.' };
    const m = /^([+-]?)([A-Za-z0-9]{4})(?:=(\d+|on|off))?$/.exec(it);
    if (!m) return { css: '', error: 'Failed to parse features.' };
    const v = m[1] === '-' || m[3] === 'off' ? 0 : m[3] && m[3] !== 'on' ? +m[3] : 1;
    css.push(`"${m[2]}" ${v}`);
  }
  return { css: css.join(', '), error: '' };
}
export function contentText(text, rich) {
  text = String(text);
  if (!rich) return text;
  return text.replace(/<!--[\s\S]*?-->/g, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/?(b|i|u|s|font|stroke|mark|uppercase|uc|smallcaps|sc)\b[^>]*>/gi, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
// A MeshPart's or union's volume (as a share of its box) and centroid (over its Size), from the renderer's collision
// triangles once loaded (runtime/world.js dm.hooks.meshMass), unless it collides as its box; else null.
function meshMassOf(p) {
  if (!isA(p.ClassName, 'TriangleMeshPart') || enumName(p.props.CollisionFidelity) === 'Box' || !p.dm || !p.dm.hooks.meshMass) return null;
  return p.dm.hooks.meshMass(p);
}
// A part's shape as the geometry code names it: Wedge (WedgePart), CornerWedge (CornerWedgePart), or its Shape.
export function shapeName(p) { return p.ClassName === 'WedgePart' ? 'Wedge' : p.ClassName === 'CornerWedgePart' ? 'CornerWedge' : enumName(p.props.Shape) || 'Block'; }
export function partMass(p) {
  const P = p.props, S = P.Size, density = physicalOf(p)[0], sh = shapeName(p);
  const mm = meshMassOf(p);
  if (mm) return density * mm.volume * S.x * S.y * S.z;
  const volume = sh === 'Ball' ? Math.PI / 6 * Math.min(S.x, S.y, S.z) ** 3 : sh === 'Cylinder' ? Math.PI / 4 * Math.min(S.y, S.z) ** 2 * S.x : sh === 'Wedge' ? S.x * S.y * S.z / 2 : sh === 'CornerWedge' ? S.x * S.y * S.z / 3 : S.x * S.y * S.z;
  return density * volume;
}
const SENSOR_OUT = new Set(['SensedPart', 'HitFrame', 'HitNormal', 'SensedMaterial']);
const READ_ONLY = new Set(['Player.User', 'AnimationPlayer.IsPlaying', 'SkateboardPlatform.Controller', 'SkateboardPlatform.ControllingHumanoid', 'SkateboardController.Steer', 'SkateboardController.Throttle', 'TeleportAsyncResult.PrivateServerId', 'TeleportAsyncResult.ReservedServerAccessCode', 'VRService.ThirdPersonFollowCamEnabled', 'BaseWrap.CageOriginWorld', 'BaseWrap.ImportOriginWorld', 'WrapLayer.ReferenceOriginWorld', 'VideoPlayer.IsLoaded', 'VideoPlayer.IsPlaying', 'VideoPlayer.Resolution', 'VideoPlayer.TimeLength', 'TextChannelWindow.IsRendering', 'Bone.TransformedCFrame', 'Bone.TransformedWorldCFrame', 'Players.NumPlayers', 'Debris.MaxItems', 'GuiService.IsModalDialog', 'GuiService.IsWindows', 'UserGameSettings.VignetteEnabled', 'UserGameSettings.VRSmoothRotationEnabled', 'StarterPlayer.AllowCustomAnimations', 'InputActionLabel.ResolvedText', 'InputActionLabel.ResolvedImageContent', 'AnimationConstraint.C0', 'AnimationConstraint.C1', 'AnimationConstraint.Part0', 'AnimationConstraint.Part1', 'AudioDeviceInput.Active', 'AudioDeviceInput.IsReady', 'ControllerBase.Active', 'AtmosphereSensor.AirDensity', 'AtmosphereSensor.RelativeWindVelocity', 'BasePart.ResizeableFaces', 'InputAction.PreferredBinding', 'ParticleEmitter.FlipbookIncompatible', 'StarterGear.Loaded', 'ContentProvider.BaseUrl', 'StyleRule.SelectorError', 'StyleQuery.IsActive', 'GuiService.ReducedMotionEnabled', 'BasePart.ResizeIncrement', 'CylindricalConstraint.WorldRotationAxis', 'CoreGui.Version', 'AnimationClip.Length', 'Dialog.InUse', 'UIPageLayout.CurrentPage', 'TestService.Enabled', 'TestService.ErrorCount', 'TestService.TestCount', 'TestService.WarnCount', 'GuiService.TopbarInset', 'GuiService.PreferredTextSize', 'GuiService.ViewportDisplaySize', ...['ContactsCount', 'DataReceiveKbps', 'DataSendKbps', 'FrameTime', 'HeartbeatTime', 'HeartbeatTimeMs', 'InstanceCount', 'MovingPrimitivesCount', 'PhysicsReceiveKbps', 'PhysicsSendKbps', 'PhysicsStepTime', 'PhysicsStepTimeMs', 'PrimitivesCount', 'RenderCPUFrameTime', 'RenderGPUFrameTime', 'SceneDrawcallCount', 'SceneTriangleCount', 'ShadowsDrawcallCount', 'ShadowsTriangleCount', 'UI2DDrawcallCount', 'UI2DTriangleCount', 'UI3DDrawcallCount', 'UI3DTriangleCount', 'MemoryTrackingEnabled'].map(k => 'Stats.' + k), 'TextChatService.ChatVersion', 'Chat.LoadDefaultChat', 'TextChannel.DirectChatRequester', 'TextSource.UserId', 'ChatWindowConfiguration.AbsolutePosition', 'ChatWindowConfiguration.AbsoluteSize', 'ChatInputBarConfiguration.AbsolutePosition', 'ChatInputBarConfiguration.AbsoluteSize', 'ChatInputBarConfiguration.IsFocused', 'ChannelTabsConfiguration.AbsolutePosition', 'ChannelTabsConfiguration.AbsoluteSize', 'Player.HasVerifiedBadge', 'DataModel.PlaceId', 'DataModel.GameId', 'DataModel.JobId', 'DataModel.PlaceVersion', 'DataModel.CreatorId', 'DataModel.CreatorType', 'DataModel.PrivateServerId', 'DataModel.PrivateServerOwnerId', 'LocalizationService.RobloxLocaleId', 'LocalizationService.SystemLocaleId', 'VRService.VREnabled', 'GamepadService.GamepadCursorEnabled', 'Player.LocaleId', 'Player.FollowUserId', 'Pages.IsFinished', 'DataStoreKeyInfo.CreatedTime', 'DataStoreKeyInfo.UpdatedTime', 'DataStoreKeyInfo.Version', 'Humanoid.SeatPart', 'TextLabel.TextBounds', 'TextButton.TextBounds', 'TextBox.TextBounds', 'TextLabel.ContentText', 'TextButton.ContentText', 'TextBox.ContentText', 'TextLabel.TextFits', 'TextButton.TextFits', 'TextBox.TextFits', 'TextLabel.OpenTypeFeaturesError', 'TextButton.OpenTypeFeaturesError', 'TextBox.OpenTypeFeaturesError', 'GuiObject.GuiState', 'ImageLabel.IsLoaded', 'ImageButton.IsLoaded', 'Seat.Occupant', 'VehicleSeat.Occupant', 'VehicleSeat.AreHingesDetected', 'GuiService.MenuIsOpen', 'ContentProvider.RequestQueueSize', 'Sound.TimeLength', 'Sound.IsLoaded', 'Sound.IsPlaying', 'Sound.IsPaused', 'Sound.PlaybackLoudness', 'UserInputService.AccelerometerEnabled', 'UserInputService.GamepadEnabled', 'UserInputService.GyroscopeEnabled', 'UserInputService.KeyboardEnabled', 'UserInputService.MouseEnabled', 'UserInputService.TouchEnabled', 'UserInputService.VREnabled', 'UserInputService.OnScreenKeyboardPosition', 'UserInputService.OnScreenKeyboardSize', 'UserInputService.OnScreenKeyboardVisible', 'UserInputService.PreferredInput', 'Mouse.Hit', 'Mouse.Origin', 'Mouse.Target', 'Mouse.TargetSurface', 'Mouse.ViewSizeX', 'Mouse.ViewSizeY', 'Mouse.X', 'Mouse.Y', 'BasePart.AssemblyRootPart', 'BasePart.AssemblyMass', 'BasePart.Mass', 'BasePart.CenterOfMass', 'BasePart.AssemblyCenterOfMass', 'BasePart.ExtentsCFrame', 'BasePart.ExtentsSize', 'BasePart.CurrentPhysicalProperties', 'Humanoid.RootPart', 'Player.MembershipType', 'Player.AccountAge', 'Workspace.DistributedGameTime', 'RunService.FrameNumber', 'JointInstance.Active', 'WeldConstraint.Active', 'Constraint.Active', 'HingeConstraint.CurrentAngle', 'CylindricalConstraint.CurrentAngle', 'RopeConstraint.CurrentDistance', 'RodConstraint.CurrentDistance', 'SpringConstraint.CurrentLength', 'SlidingBallConstraint.CurrentPosition', 'Motor6D.ChildName', 'Attachment.Axis', 'Attachment.SecondaryAxis', 'Attachment.WorldAxis', 'Attachment.WorldSecondaryAxis', // (OURS: Roblox lets scripts set the axes; here they follow CFrame)
'TriangleMeshPart.MeshSize', 'PartOperation.TriangleCount', 'Path.Status', 'BillboardGui.CurrentDistance', 'GuiBase2d.AbsolutePosition', 'GuiBase2d.AbsoluteSize', 'GuiBase2d.AbsoluteRotation', 'ScrollingFrame.AbsoluteCanvasSize', 'ScrollingFrame.AbsoluteWindowSize', 'UIGridStyleLayout.AbsoluteContentSize', 'UIGridLayout.AbsoluteCellCount', 'UIGridLayout.AbsoluteCellSize', 'TweenBase.PlaybackState', 'Tween.Instance', 'Tween.TweenInfo', 'Humanoid.MoveDirection', 'Humanoid.FloorMaterial', 'Players.LocalPlayer', 'Player.UserId', 'Instance.ClassName', 'Camera.ViewportSize', 'Camera.NearPlaneZ', 'AnimationTrack.Animation', 'AnimationTrack.IsPlaying', 'AnimationTrack.Length', 'AnimationTrack.Speed', 'AnimationTrack.WeightCurrent', 'AnimationTrack.WeightTarget']);
// The editor's view of a class: every property, the class's own first (as Studio lists them
// by class), with its type and whether scripts may write it.
export function propertiesOf(cls) {
  const out = [];
  for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) for (const [k, [ty]] of Object.entries(c.props)) out.push({ name: k, type: ty, owner: c.name, readOnly: READ_ONLY.has(c.name + '.' + k) });
  return out;
}
/** A class's method (for engine-side tests and tools): fn(self, ...args) -> [returns]. */
export function methodOf(cls, name) { return lookup(cls, 'methods', name); }
/** Classes a creator can insert (Studio's Insert Object list): creatable, not services, by name. */
export function creatableClasses() { return Object.values(CLASSES).filter(c => c.creatable && !c.service).map(c => c.name).sort(); }
/** A class's members for autocomplete: properties, methods and events, its own first, inherited after (not the engine's
 *  internal ones, named __...). */
export function membersOf(cls) {
  const out = { props: [], methods: [], events: [], callbacks: [] }, seen = new Set();
  const internal = k => k.startsWith('__');
  for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) {
    for (const k of c.callbacks) if (!seen.has(k)) { seen.add(k); out.callbacks.push({ name: k, owner: c.name }); }
    for (const [k, [ty]] of Object.entries(c.props)) if (!seen.has(k) && !internal(k)) { seen.add(k); out.props.push({ name: k, type: ty, owner: c.name, readOnly: READ_ONLY.has(c.name + '.' + k), own: STUDIO_OWN.has(c.name + '.' + k) }); }
    for (const [k, fn] of Object.entries(c.methods)) if (!seen.has(k) && !internal(k)) { seen.add(k); out.methods.push({ name: k, owner: c.name, params: paramsOf(fn) }); }
    for (const k of c.events) if (!seen.has(k) && !internal(k)) { seen.add(k); out.events.push({ name: k, owner: c.name }); }
  }
  return out;
}
// A method's parameter names, from its own definition (`fn(self, a, b)` -> ['a', 'b']).
function paramsOf(fn) {
  const m = /^[^(]*\(([^)]*)\)/.exec(String(fn));
  return m ? m[1].split(',').map(x => x.trim().replace(/\s*=.*$/, '')).filter(x => x && x !== 'self' && !x.startsWith('...')) : [];
}
/** Every class, bases before the classes built on them (definition order): { name, base, creatable, service }. */
export function allClasses() { return Object.values(CLASSES).map(c => ({ name: c.name, base: c.base, creatable: c.creatable, service: c.service })); }
/** Service classes (game:GetService's names), by name. */
export function serviceClasses() { return Object.values(CLASSES).filter(c => c.service).map(c => c.name).sort(); }
/** A class's own deprecated names (defineClass aliases, `deprecated(...)`): [alias, the member it names]. */
export function aliasesOf(cls) { const c = CLASSES[cls]; return c ? Object.entries(c.aliases) : []; }
export function classInfo(cls) { const c = CLASSES[cls]; return c ? { creatable: c.creatable, service: c.service, base: c.base } : null; }
// Members only Studio (and the editor here) may touch: PluginSecurity in Roblox's API dump. A script that reads or writes
// one gets Roblox's kind of error (UNSURE: its exact words).
// (Workspace's kill plane: "can be read by scripts, but can only be set by plugins, the command bar, or the properties
// window in Studio": classes/Workspace.yaml.)
const STUDIO_ONLY = new Set(['RunService.RunState', 'TriangleMeshPart.CollisionPrecision', 'Workspace.TouchesUseCollisionGroups', 'MaterialVariant.ColorMap', 'MaterialVariant.NormalMap', 'MaterialVariant.RoughnessMap', 'MaterialVariant.MetalnessMap', 'MaterialVariant.BaseMaterial', 'Workspace.FallenPartsDestroyHeight', 'Workspace.FallHeightEnabled']);
const STUDIO_READABLE = new Set(['RunService.RunState', 'TriangleMeshPart.CollisionPrecision', 'MaterialVariant.BaseMaterial', 'Workspace.FallenPartsDestroyHeight', 'Workspace.FallHeightEnabled']); // (readable by scripts, written only by Studio)
function studioOnly(cls, key, write) { for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) { const k = c.name + '.' + key; if (STUDIO_ONLY.has(k) && (write || !STUDIO_READABLE.has(k))) return true; } return false; }
for (const k of ['VideoFrame.TimeLength', 'VideoFrame.IsLoaded', 'VideoFrame.Resolution', 'FloatCurve.Length', 'RotationCurve.Length', 'ValueCurve.Length', 'ValueCurve.ValueType', 'MarkerCurve.Length', 'ConfigSnapshot.Error', 'ConfigSnapshot.Outdated', 'Capture.CaptureTime', 'Capture.CaptureType', 'Capture.FilePathString', 'Capture.LocalId', 'Capture.SourcePlaceId', 'Capture.SourceUniverseId', 'VideoCapture.TimeLength', 'Player.HasRobloxSubscription', 'PlayerGui.CurrentScreenOrientation', 'Logger.Name', 'Logger.FullPath', 'Animator.EvaluationThrottled', 'Wire.Connected', 'AudioPlayer.IsPlaying', 'AudioPlayer.IsReady', 'AudioPlayer.TimeLength', 'AudioAnalyzer.RmsLevel', 'AudioAnalyzer.PeakLevel']) READ_ONLY.add(k);
function readOnly(cls, key) { for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) if (READ_ONLY.has(c.name + '.' + key)) return true; return false; }

// ------------------------------------------------------------------ the Luau-facing host
// Converts between JS values and the {t, n, s, v} channel.
// Deprecated names Roblox still accepts.
// Roblox's deprecated members that still work (the API dump's Deprecated tag): old scripts and free models use them.
// Most are another member's old name; the rest do what Roblox's docs said (creator-docs' class pages before those
// entries were taken out). `node tools/api-gaps.mjs <dump> --deprecated` lists the ones still missing.
function deprecated(cls, { aliases = {}, methods = {}, props = {}, events = [] }) {
  const c = CLASSES[cls];
  Object.assign(c.aliases, aliases); Object.assign(c.methods, methods); Object.assign(c.props, props); c.events.push(...events);
}
// Instance:Remove "sets the object's Parent to nil, and does the same for all its descendants" (nothing is locked:
// unlike Destroy, the object can be put back).
deprecated('Instance', {
  aliases: { remove: 'Remove', clone: 'Clone', destroy: 'Destroy', findFirstChild: 'FindFirstChild', getChildren: 'GetChildren', children: 'GetChildren', isDescendantOf: 'IsDescendantOf', isA: 'IsA', childAdded: 'ChildAdded', className: 'ClassName' },
  methods: { Remove(self) { const rm = i => { if (i.parent) self.dm.setParent(i, null); for (const c of i.children.slice()) rm(c); }; rm(self); return []; } },
});
// BreakJoints: destroys the Welds and other JointInstances (surface joints among them) and WeldConstraints holding the
// part (UNSURE: BasePart's page names JointInstances only; Model's adds WeldConstraints). A character's Neck going
// kills its Humanoid (RequiresNeck, runtime/players.js). GetRenderCFrame "used to be relevant when ... interpolation
// ... was internal. The interpolation is now applied to the CFrame directly": the CFrame.
function breakJoints(dm, parts) {
  const roots = new Set([...parts].map(p => { let r = p; while (r.parent) r = r.parent; return r; })), doomed = [];
  const walk = i => { for (const c of i.children) { if ((isA(c.ClassName, 'JointInstance') || c.ClassName === 'WeldConstraint') && (parts.has(c.props.Part0) || parts.has(c.props.Part1))) doomed.push(c); walk(c); } };
  roots.forEach(walk);
  for (const j of doomed) if (!j.destroyed) dm.destroy(j);
}
// MakeJoints (BasePart's and Model's): each face of the part(s) that touches another part's face flat ("planar
// touching surfaces": opposite normals, the same plane, overlapping) is joined by their two SurfaceTypes: Weld with
// anything (a Weld), else Glue (a Glue), else Studs, Inlet and Universal with one of the other two (a Snap); Smooth
// makes none. Hinge and Motor would make Rotate and RotateV joints: OURS, not made (those classic motors aren't modelled
// yet). Only for parts in the Workspace ("doesn't work if the Part is not a descendant of Workspace"). The joint's
// frames meet at the middle of the contact, so nothing moves; it goes in Part0 (UNSURE: where Roblox puts it), and
// parts already joined are left alone. OURS: every part is treated as its box (a wedge's slope as a box face).
const FACE_AXES = [['Right', 0, 1], ['Left', 0, -1], ['Top', 1, 1], ['Bottom', 1, -1], ['Back', 2, 1], ['Front', 2, -1]];
const SNAPS = new Set(['Studs', 'Inlet', 'Universal']);
function surfaceJoint(a, b) {
  if (a === 'Weld' || b === 'Weld') return 'Weld';
  if (a === 'Glue' || b === 'Glue') return 'Glue';
  if (SNAPS.has(a) && SNAPS.has(b) && a !== b) return 'Snap';
  return null;
}
// A face of a part in world space: its centre, normal, two in-plane axes and half extents.
function partFace(p, [face, axis, sign]) {
  const m = p.props.CFrame.m, S = p.props.Size, h = [S.x / 2, S.y / 2, S.z / 2];
  const col = i => [m[3 + i], m[6 + i], m[9 + i]];
  const n = col(axis).map(v => v * sign), [u, w] = [0, 1, 2].filter(i => i !== axis);
  return { face, n, c: [m[0] + n[0] * h[axis], m[1] + n[1] * h[axis], m[2] + n[2] * h[axis]], axes: [col(u), col(w)], half: [h[u], h[w]] };
}
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Do two faces touch flat? Opposite normals, the same plane, and their rectangles overlapping (a separating-axis test in the plane).
function facesTouch(f, g) {
  if (dot3(f.n, g.n) > -0.999) return false;
  const d = [g.c[0] - f.c[0], g.c[1] - f.c[1], g.c[2] - f.c[2]];
  if (Math.abs(dot3(d, f.n)) > 0.01) return false;
  for (const ax of [...f.axes, ...g.axes]) {
    const rf = f.half[0] * Math.abs(dot3(f.axes[0], ax)) + f.half[1] * Math.abs(dot3(f.axes[1], ax));
    const rg = g.half[0] * Math.abs(dot3(g.axes[0], ax)) + g.half[1] * Math.abs(dot3(g.axes[1], ax));
    if (Math.abs(dot3(d, ax)) >= rf + rg - 1e-3) return false;
  }
  return true;
}
function makeJoints(dm, parts, only = null) {
  const ws = dm.workspace, inWs = parts.filter(p => p.props.CFrame && isDescendant(p, ws));
  if (!inWs.length) return;
  const all = []; const walk = i => i.children.forEach(c => { if (isA(c.ClassName, 'BasePart') && c.ClassName !== 'Terrain' && c.props.CFrame) all.push(c); walk(c); }); walk(ws);
  const joined = new Set(); const jwalk = i => i.children.forEach(c => { if (isA(c.ClassName, 'JointInstance') || c.ClassName === 'WeldConstraint') { const [x, y] = [c.props.Part0, c.props.Part1]; if (x && y) { joined.add(x.handle + ':' + y.handle); joined.add(y.handle + ':' + x.handle); } } jwalk(c); }); jwalk(ws);
  const boxes = new Map(all.map(p => [p, worldBox([p])]));
  const near = (a, b) => { const A = boxes.get(a), B = boxes.get(b); return A && B && [0, 1, 2].every(k => A.lo[k] <= B.hi[k] + 0.02 && B.lo[k] <= A.hi[k] + 0.02); };
  for (const a of inWs) for (const b of all) {
    if (a === b || (only && !only.has(b)) || joined.has(a.handle + ':' + b.handle) || !near(a, b)) continue;
    let made = false;
    for (const fa of FACE_AXES) {
      const ta = enumName(a.props[fa[0] + 'Surface']);
      if (ta === 'Smooth' || ta === 'SmoothNoOutlines') continue;
      const f = partFace(a, fa);
      for (const fb of FACE_AXES) {
        const kind = surfaceJoint(ta, enumName(b.props[fb[0] + 'Surface']));
        const g = kind && partFace(b, fb);
        if (!g || !facesTouch(f, g)) continue;
        const j = new Instance(dm, kind), mid = a.props.CFrame.withPosition((f.c[0] + g.c[0]) / 2, (f.c[1] + g.c[1]) / 2, (f.c[2] + g.c[2]) / 2);
        j.props.Part0 = a; j.props.Part1 = b; j.props.C0 = a.props.CFrame.inverse().mul(mid); j.props.C1 = b.props.CFrame.inverse().mul(mid);
        dm.setParent(j, a);
        joined.add(a.handle + ':' + b.handle); joined.add(b.handle + ':' + a.handle); made = true;
        break;
      }
      if (made) break;
    }
  }
}
deprecated('BasePart', { aliases: { makeJoints: 'MakeJoints' }, methods: { MakeJoints(self) { makeJoints(self.dm, [self]); return []; } } });
deprecated('Model', { aliases: { makeJoints: 'MakeJoints' }, methods: { MakeJoints(self) { makeJoints(self.dm, partsOf(self)); return []; } } });
deprecated('BasePart', {
  aliases: { brickColor: 'BrickColor', breakJoints: 'BreakJoints', getMass: 'GetMass', resize: 'Resize', StoppedTouching: 'TouchEnded', LocalSimulationTouched: 'Touched' },
  methods: {
    BreakJoints(self) { breakJoints(self.dm, new Set([self])); return []; },
    GetRenderCFrame(self) { return [self.props.CFrame]; },
  },
});
// GetPrimaryPartCFrame is "Model.PrimaryPart.CFrame"; SetPrimaryPartCFrame sets it and moves the other parts with it,
// keeping their offsets; both "throw an error if no primary part exists". GetModelCFrame "historically returned the
// CFrame of a central position in the model": GetBoundingBox's (OURS). GetModelSize: GetExtentsSize. move, moveTo: MoveTo.
const primaryOf = (m, method) => {
  const pp = m.props.PrimaryPart;
  if (!pp || pp.destroyed || !isDescendant(pp, m)) throw new Error(`Model:${method}() failed because no PrimaryPart has been set, or the PrimaryPart no longer exists. Please set Model.PrimaryPart before using this.`);
  return pp;
};
deprecated('Model', {
  aliases: { breakJoints: 'BreakJoints', move: 'MoveTo', moveTo: 'MoveTo', GetModelSize: 'GetExtentsSize' },
  methods: {
    GetPrimaryPartCFrame(self) { return [primaryOf(self, 'GetPrimaryPartCFrame').props.CFrame]; },
    SetPrimaryPartCFrame(self, cf) {
      if (!(cf instanceof CF)) throw new Error('Unable to cast value to CFrame');
      const delta = cf.mul(primaryOf(self, 'SetPrimaryPartCFrame').props.CFrame.inverse());
      const targets = partsOf(self).map(p => [p, delta.mul(p.props.CFrame)]); // (every target first, as PivotTo)
      for (const [p, t] of targets) self.dm.set(p, 'CFrame', t);
      if (self.pivotSet) self.props.WorldPivot = delta.mul(self.props.WorldPivot);
      return [];
    },
    GetModelCFrame(self) { return [modelBox(self).cf]; },
    BreakJoints(self) { breakJoints(self.dm, new Set(partsOf(self))); return []; },
  },
});
// Humanoid: GetPlayingAnimationTracks and AnimationPlayed are its Animator's (the Humanoid's own fire with them, DataModel.playTrack).
deprecated('Humanoid', {
  aliases: { maxHealth: 'MaxHealth', takeDamage: 'TakeDamage', loadAnimation: 'LoadAnimation', ApplyDescriptionReset: 'ApplyDescription', PlayEmote: 'PlayEmoteAsync' },
  methods: { GetPlayingAnimationTracks(self) { const a = self.children.find(c => c.ClassName === 'Animator'); return [a ? (a.tracks || []).filter(t => t.playing) : []]; } },
  events: ['AnimationPlayed'],
});
// Players.NumPlayers: "the number of people in the server", read only (worked out when read: DataModel.readout).
deprecated('Players', { aliases: { getPlayers: 'GetPlayers', players: 'GetPlayers', playerFromCharacter: 'GetPlayerFromCharacter' }, props: { NumPlayers: ['number', 0] } });
// Sound: Pitch is PlaybackSpeed's old name, MaxDistance RollOffMaxDistance's, MinDistance and EmitterSize RollOffMinDistance's.
deprecated('Sound', { aliases: { play: 'Play', stop: 'Stop', pause: 'Pause', isPlaying: 'IsPlaying', Pitch: 'PlaybackSpeed', MaxDistance: 'RollOffMaxDistance', MinDistance: 'RollOffMinDistance', EmitterSize: 'RollOffMinDistance' } });
// Debris.MaxItems: "restricted and will error if set. The value is hardcoded to 1,000 items" (AddItem's limit).
deprecated('Debris', { aliases: { addItem: 'AddItem' }, props: { MaxItems: ['number', 1000] } });
deprecated('ValueBase', { aliases: { changed: 'Changed' } });
deprecated('ClickDetector', { aliases: { mouseClick: 'MouseClick' } });
// Mouse.KeyDown/KeyUp(key): runtime/input.js fires them with the key's character.
deprecated('Mouse', { aliases: { keyDown: 'KeyDown' }, events: ['KeyDown', 'KeyUp'] });
// Lighting.Outlines (OURS: default off, as new places have it; nothing draws outlines here) and ShadowColor ("doesn't do
// anything"; Roblox's default 178, 178, 183): kept for scripts that set them.
deprecated('Lighting', { aliases: { getMinutesAfterMidnight: 'GetMinutesAfterMidnight', setMinutesAfterMidnight: 'SetMinutesAfterMidnight' }, props: { Outlines: ['bool', false], ShadowColor: ['Color3', [178 / 255, 178 / 255, 183 / 255]] } });
deprecated('DataModel', { aliases: { lighting: 'Lighting', workspace: 'Workspace' } }); // (the services, as children of game)
// WorldRoot's ray and Region3 queries before Raycast and GetPartBoundsInBox: written in Luau (luau/lib_raycast.h), on their geometry.
deprecated('WorldRoot', { aliases: { findPartOnRay: 'FindPartOnRay', findPartsInRegion3: 'FindPartsInRegion3' }, methods: Object.fromEntries(['FindPartOnRay', 'FindPartOnRayWithIgnoreList', 'FindPartOnRayWithWhitelist', 'FindPartsInRegion3', 'FindPartsInRegion3WithIgnoreList', 'FindPartsInRegion3WithWhiteList', 'IsRegion3Empty', 'IsRegion3EmptyWithIgnoreList'].map(k => [k, () => []])) });
// FormFactor "used to specify a grid constraint of the part's size. No longer does anything" (UNSURE: the default; Custom
// is how every part behaves now). CollisionGroupId: the CollisionGroup's ID (its place in PhysicsService's list),
// "-1" for a group that has been unregistered; set, the part joins the group with that ID (OURS: an ID with no group
// changes nothing; Roblox's "invalid IDs are clamped"). OutfitChanged ("fired if the part's appearance is affected by
// the Shirt class") never fires here.
deprecated('FormFactorPart', { props: { FormFactor: ['Enum.FormFactor', 'Custom'] } });
deprecated('BasePart', { props: { CollisionGroupId: ['number', 0] }, events: ['OutfitChanged'] });
// UserInputService.ModalEnabled hides the touch controls ("character controls are hidden on TouchEnabled devices"):
// GuiService.TouchControlsEnabled's older, inverted switch (web/play.js shows the controls while both allow them).
deprecated('UserInputService', { props: { ModalEnabled: ['bool', false] } });
// GuiService.IsModalDialog: "whether a modal dialog is visible, such as the game menu" (MenuIsOpen, OURS: purchase
// prompts not counted); IsWindows: the browser says it runs on Windows. Both worked out when read.
deprecated('GuiService', { props: { IsModalDialog: ['bool', false], IsWindows: ['bool', false] } });
// StarterGui.ResetPlayerGuiOnSpawn: off, a respawn leaves the PlayerGui as it is (runtime/players.js; the first spawn fills it).
deprecated('StarterGui', { props: { ResetPlayerGuiOnSpawn: ['bool', true] } });
// The pathfinding before CreatePath: ComputeRawPathAsync / ComputeSmoothPathAsync(start, finish, maxDistance) return a
// computed Path, erroring when "MaxDistance is too large" (over 512). OURS: both are the navigation grid's path, so the
// smooth one is no smoother. EmptyCutoff "is unused" (the API dump's default, 0).
const legacyPath = (self, start, finish, max, name) => {
  if (!(start instanceof V3) || !(finish instanceof V3)) throw new Error(`${name}: start and finish must be Vector3s`);
  if (+max > 512) throw new Error('MaxDistance is too large');
  const p = newPath(self.dm, { ...AGENT }); computeInto(p, start, finish); return self.dm.defer(self, [p]);
};
deprecated('PathfindingService', {
  props: { EmptyCutoff: ['number', 0] },
  methods: {
    ComputeRawPathAsync(self, a, b, max) { return legacyPath(self, a, b, max, 'ComputeRawPathAsync'); },
    ComputeSmoothPathAsync(self, a, b, max) { return legacyPath(self, a, b, max, 'ComputeSmoothPathAsync'); },
  },
});
// Teams:RebalanceTeams "does not work correctly and should not be used": OURS, it does nothing.
// CollectionService's first API (classes/CollectionService.yaml, deprecated): GetCollection(class) "returns all instances
// of a given class which are in the DataModel. Only works for Configuration, CustomEvent, CustomEventReceiver, Dialog,
// and VehicleSeat" (others: none); ItemAdded / ItemRemoved fire when one of them enters or leaves it.
const COLLECTED = new Set(['Configuration', 'CustomEvent', 'CustomEventReceiver', 'Dialog', 'VehicleSeat']);
deprecated('CollectionService', {
  methods: { GetCollection(self, cls) { const c = String(cls), out = []; if (!COLLECTED.has(c)) return [out]; const walk = i => { if (i.ClassName === c) out.push(i); i.children.forEach(walk); }; walk(self.dm.game); return [out]; } },
  events: ['ItemAdded', 'ItemRemoved'],
});
deprecated('Teams', { methods: { RebalanceTeams() { return []; } } });
// UIGridStyleLayout:ApplyLayout "forces sibling UI elements to be re-laid out": the layout is marked changed.
deprecated('UIGridStyleLayout', { methods: { ApplyLayout(self) { self.dm.notify(self, 'SortOrder'); return []; } } });
// GuiObject.Draggable: "whether a GuiObject (and its descendants) can be dragged around the screen"; DragBegin(initialPosition) and DragStopped(x, y) (runtime/uidragdetectors.js).
deprecated('GuiObject', { props: { Draggable: ['bool', false] }, events: ['DragBegin', 'DragStopped'] });
// Camera:PanUnits / TiltUnits (deprecated legacy camera controls): CFrame turned about Focus, 45 degrees per unit about
// the world's Y (PanUnits; no need for Scriptable), or 10 degrees per unit about the camera's own X (TiltUnits), the
// pitch kept within 81.05 degrees either way; TiltUnits says whether it had to stop there. (UNSURE: the signs; here a
// positive unit turns counterclockwise seen from above, and tilts the view up.)
const orbit = (cf, F, ax, ay, az, angle) => {
  const s = Math.sin(angle / 2), T = (x, y, z) => new CF([x, y, z, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
  return T(F.x, F.y, F.z).mul(CF.fromQuat(0, 0, 0, ax * s, ay * s, az * s, Math.cos(angle / 2))).mul(T(-F.x, -F.y, -F.z)).mul(cf);
};
deprecated('Camera', {
  aliases: { focus: 'Focus' },
  methods: {
    PanUnits(self, units) { const n = Math.trunc(+units || 0); if (n) self.dm.set(self, 'CFrame', orbit(self.props.CFrame, self.props.Focus || new CF(), 0, 1, 0, n * Math.PI / 4)); return []; },
    TiltUnits(self, units) {
      const cf = self.props.CFrame, m = cf.m, lim = 81.05 * Math.PI / 180, pitch = Math.asin(Math.max(-1, Math.min(1, -m[8]))); // (LookVector.Y: -R12)
      const want = pitch + Math.trunc(+units || 0) * Math.PI / 18, got = Math.max(-lim, Math.min(lim, want));
      const r = [m[3], m[6], m[9]], L = Math.hypot(...r) || 1;
      if (got !== pitch) self.dm.set(self, 'CFrame', orbit(cf, self.props.Focus || new CF(), r[0] / L, r[1] / L, r[2] / L, got - pitch));
      return [Math.abs(got - want) > 1e-9];
    },
  },
});
deprecated('Attachment', { methods: { GetAxis(self) { return [self.props.Axis]; }, GetSecondaryAxis(self) { return [self.props.SecondaryAxis]; } } });
// ContentProvider:Preload "queues an asset to be downloaded": OURS, content loads when it's first used, so nothing to do.
deprecated('ContentProvider', { methods: { Preload() { return []; } } });
// Team.Score: "offers no additional functionality"; AutoColorCharacters: "no longer functional" (UNSURE: its default).
deprecated('Team', { props: { Score: ['number', 0], AutoColorCharacters: ['bool', true] } });
// PhysicsService's collision groups by ID (before RegisterCollisionGroup): an ID is the group's place in the list,
// "Default" 0. CreateCollisionGroup registers and returns the ID; GetCollisionGroupId errors for a name that isn't one;
// GetCollisionGroupName gives "" for an unused ID and errors outside 0-31; RemoveCollisionGroup errors for "Default"
// and ignores a name that isn't one; SetPartCollisionGroup and CollisionGroupContainsPart error unless the part is a
// BasePart and the group exists.
const groupPart = (part, name, groups, method) => {
  if (!(part instanceof Instance) || !isA(part.ClassName, 'BasePart')) throw new Error(`PhysicsService:${method}: part must be a BasePart`);
  if (!groups.has(name)) throw new Error(`PhysicsService:${method}: collision group "${name}" does not exist`);
};
deprecated('PhysicsService', {
  methods: {
    CreateCollisionGroup(self, name) { self.dm.groups.register(name); return [self.dm.groups.names.indexOf(name)]; },
    GetCollisionGroupId(self, name) { const i = self.dm.groups.names.indexOf(name); if (i < 0) throw new Error(`Collision group "${name}" does not exist`); return [i]; },
    GetCollisionGroupName(self, id) { if (!(id >= 0 && id <= 31)) throw new Error('GetCollisionGroupName: the ID must be from 0 to 31'); return [self.dm.groups.names[Math.trunc(id)] || '']; },
    GetCollisionGroups(self) { return [self.dm.groups.list()]; },
    RemoveCollisionGroup(self, name) { if (name === 'Default') throw new Error('Cannot remove the "Default" collision group'); if (self.dm.groups.has(name)) self.dm.groups.unregister(name); return []; },
    SetPartCollisionGroup(self, part, name) { groupPart(part, name, self.dm.groups, 'SetPartCollisionGroup'); self.dm.set(part, 'CollisionGroup', name); return []; },
    CollisionGroupContainsPart(self, name, part) { groupPart(part, name, self.dm.groups, 'CollisionGroupContainsPart'); return [part.props.CollisionGroup === name]; },
  },
});
const ALIASES = { Velocity: 'AssemblyLinearVelocity', RotVelocity: 'AssemblyAngularVelocity', hit: 'Hit', target: 'Target' }; // (Mouse.hit and .target: deprecated lower-case names)
// A member's own name: a class's deprecated alias (defineClass aliases: BodyVelocity.velocity), or one of ALIASES.
function realKey(inst, key) {
  if (typeof key !== 'string') return key;
  const a = lookup(inst.ClassName, 'aliases', key);
  if (a) return a;
  return ALIASES[key] && ALIASES[key] in inst.props ? ALIASES[key] : key;
}
// A property's own name for a method taking one by name (an error for a name that isn't one).
function propertyName(inst, prop, method) {
  const k = realKey(inst, prop);
  if (typeof k !== 'string' || !(k in inst.props)) throw new Error(`${method}: ${prop} is not a valid property name.`);
  return k;
}
function typeOf(cls, key) {
  for (let c = CLASSES[cls]; c; c = CLASSES[c.base]) if (key in c.props) return c.props[key][0];
  return undefined;
}

export function makeHost(dm, log = console.log) {
  // Every line of output (print 0, warn 1, an error 2, LogService:Info 3): to the log, LogService's history
  // ("capped at a maximum of 512 entries") and its MessageOut (when a script has the service).
  dm.emit = (s, level = 0, context = null) => {
    log(s, level);
    const h = dm.logHistory || (dm.logHistory = []);
    h.push({ message: String(s), level, timestamp: Date.now() / 1000, context });
    if (h.length > 512) h.shift();
    const ls = dm.services.LogService;
    if (ls) dm.fire(ls, 'MessageOut', [String(s), enumItem('MessageType', LOG_TYPES[level] || 'MessageOutput'), context ? new LuaTable([...context]) : null]);
  };
  const host = {
    ret: [], args: [],
    // Flatten value v into list `o` (lists become {LIST, n} then their items).
    put(o, v) {
      if (v === null || v === undefined) o.push({ t: T.NIL });
      else if (typeof v === 'boolean') o.push({ t: T.BOOL, n: v ? 1 : 0 });
      else if (typeof v === 'number') o.push({ t: T.NUM, n: v });
      else if (typeof v === 'string') o.push({ t: T.STR, s: v });
      else if (v instanceof Instance) o.push({ t: T.INST, n: v.handle });
      else if (v instanceof V3) o.push({ t: T.VEC, v: [v.x, v.y, v.z] });
      else if (v instanceof C3) o.push({ t: T.COLOR, v: [v.r, v.g, v.b] });
      else if (v instanceof CF) o.push({ t: T.CFRAME, v: v.m });
      else if (v instanceof UDim2) o.push({ t: T.UDIM2, n: v.xs, v: [v.xo, v.ys, v.yo] });
      else if (v instanceof UDim) o.push({ t: T.UDIM, v: [v.s, v.o, 0] });
      else if (v instanceof V2) o.push({ t: T.VEC2, v: [v.x, v.y, 0] });
      else if (v instanceof NumberRange) o.push({ t: T.NUMRANGE, n: v.min, v: [v.max, 0, 0] });
      else if (v instanceof NumberSequence) o.push({ t: T.NUMSEQ, n: v.k.length, s: v.toString() });
      else if (v instanceof ColorSequence) o.push({ t: T.COLORSEQ, n: v.k.length, s: v.toString() });
      else if (v instanceof TweenInfo) o.push({ t: T.TWEENINFO, n: v.time, s: v.style + ',' + v.dir, v: [v.repeat, v.reverses ? 1 : 0, v.delay] });
      else if (v instanceof EnumItem) o.push({ t: T.ENUM, s: v.type + '.' + v.name, n: v.value });
      else if (v instanceof BrickColor) o.push({ t: T.BRICKCOLOR, n: v.number });
      else if (v instanceof Rect) o.push({ t: T.RECT, n: v.x0, v: [v.y0, v.x1, v.y1] });
      else if (v instanceof DateTimeV) o.push({ t: T.DATETIME, n: v.ms });
      else if (v instanceof BufferV) o.push({ t: T.BUFFER, b: v.bytes });
      else if (v instanceof AxesV) o.push({ t: T.AXES, n: v.mask });
      else if (v instanceof FacesV) o.push({ t: T.FACES, n: v.mask });
      else if (v instanceof InstanceHandleV) o.push({ t: T.HANDLE, n: v.target instanceof Instance ? v.target.handle : 0 });
      else if (v instanceof RayV) o.push({ t: T.RAY, v: [v.origin.x, v.origin.y, v.origin.z, v.direction.x, v.direction.y, v.direction.z] });
      else if (v instanceof ContentV) o.push({ t: T.CONTENT, s: v.uri || '', n: v.object instanceof Instance && !v.object.destroyed ? v.object.handle : 0, v: [v.kind === 'Uri' ? 1 : v.kind === 'Object' && v.object ? 2 : 0, 0, 0] });
      else if (v instanceof PhysicalProperties) o.push({ t: T.PHYSPROPS, n: v.density, s: v.elasticityWeight + ',' + v.acousticAbsorption, v: [v.friction, v.elasticity, v.frictionWeight] });
      else if (v instanceof Font) o.push({ t: T.FONT, s: v.family, n: FONT_WEIGHTS[v.weight] ?? 400, v: [FONT_STYLES[v.style] ?? 0, 0, 0] });
      else if (v instanceof SignalRef) o.push({ t: T.SIGNAL, n: v.inst.handle, s: v.ev });
      else if (Array.isArray(v)) { o.push({ t: T.LIST, n: v.length }); v.forEach(x => host.put(o, x)); }
      else if (v instanceof LuaTable) { // a copied table (an event's argument): non-string, non-number keys become strings
        const es = v.entries.filter(([k, x]) => k !== null && x !== null && !(x instanceof LuauFunction));
        o.push({ t: T.DICT, n: es.length });
        for (const [k, x] of es) { host.put(o, typeof k === 'number' || typeof k === 'string' ? k : k instanceof Instance ? k.props.Name : String(k)); host.put(o, x); }
      }
      else o.push({ t: T.NIL });
      return o;
    },
    out(v) { return host.put([], v)[0]; },
    // Arguments arrive flat; a table is {DICT, n} then n key/value pairs.
    readArgs(list) {
      let i = 0;
      const one = () => {
        const a = list[i++];
        if (a.t !== T.DICT) return host.in(a);
        const entries = [];
        for (let k = 0; k < a.n; k++) { const key = one(); entries.push([key, one()]); }
        return new LuaTable(entries);
      };
      const out = [];
      while (i < list.length) out.push(one());
      return out;
    },
    in(a) {
      switch (a.t) {
        case T.TWEENINFO: { const [style, dir] = a.s.split(','); return new TweenInfo(a.n, style, dir, a.v[0], !!a.v[1], a.v[2]); }
        case T.NIL: return null;
        case T.BOOL: return !!a.n;
        case T.NUM: return a.n;
        case T.STR: return a.s;
        case T.VEC: return new V3(a.v[0], a.v[1], a.v[2]);
        case T.COLOR: return new C3(a.v[0], a.v[1], a.v[2]);
        case T.CFRAME: return new CF(a.v);
        case T.UDIM2: return new UDim2(a.n, a.v[0], a.v[1], a.v[2]);
        case T.UDIM: return new UDim(a.v[0], a.v[1]);
        case T.VEC2: return new V2(a.v[0], a.v[1]);
        case T.NUMRANGE: return new NumberRange(a.n, a.v[0]);
        case T.NUMSEQ: return NumberSequence.parse(a.s);
        case T.COLORSEQ: return ColorSequence.parse(a.s);
        case T.ENUM: { const [type, name] = a.s.split('.'); return new EnumItem(type, name, a.n); }
        case T.INST: return dm.byHandle[a.n];
        case T.BRICKCOLOR: return BrickColor.byNumber(a.n);
        case T.FN: return new LuauFunction();
        case T.RECT: return new Rect(a.n, a.v[0], a.v[1], a.v[2]);
        case T.DATETIME: return new DateTimeV(a.n);
        case T.BUFFER: return new BufferV(a.b);
        case T.AXES: return new AxesV(a.n);
        case T.FACES: return new FacesV(a.n);
        case T.HANDLE: return new InstanceHandleV(a.n ? dm.byHandle[a.n] || null : null);
        case T.RAY: return new RayV(new V3(a.v[0], a.v[1], a.v[2]), new V3(a.v[3], a.v[4], a.v[5]));
        case T.CONTENT: return a.v[0] === 1 ? new ContentV('Uri', a.s || '') : a.v[0] === 2 && dm.byHandle[a.n] ? new ContentV('Object', null, dm.byHandle[a.n]) : new ContentV();
        case T.PHYSPROPS: { const [ew, aa] = String(a.s || '1,0').split(',').map(Number); return new PhysicalProperties(a.n, a.v[0], a.v[1], a.v[2], ew, aa); }
        case T.FONT: return new Font(a.s, Object.keys(FONT_WEIGHTS).find(k => FONT_WEIGHTS[k] === a.n) || 'Regular', a.v[0] ? 'Italic' : 'Normal');
      }
      return null;
    },
    err(msg) { host.ret = [{ t: T.ERR, s: msg }]; },
    enumType(type) { return !!ENUMS[type]; },
    // Font.fromEnum (the VM's Font datatype asks for the table here): 1 with the Font in ret, or 0.
    fontFromEnum(name) { const f = fontFromEnum(name); host.ret = f ? host.put([], f) : []; return f ? 1 : 0; },
    // PhysicalProperties.new(material) (luau/more_types.h): 1 with the material's in ret, or 0.
    physPropsOf(name) { const p = PhysicalProperties.of(name); host.ret = p ? host.put([], p) : []; return p ? 1 : 0; },
    enumValue(type, name) { const E = ENUMS[type]; return E && name in E ? E[name] : null; },
    enumItems(type) { const E = ENUMS[type] || {}; host.ret = Object.entries(E).map(([k, v]) => ({ t: T.ENUM, s: type + '.' + k, n: v })); return host.ret.length; },
    global(name) { return name === 'game' ? dm.game.handle : name === 'workspace' ? dm.workspace.handle : name === 'UserSettings' ? dm.userSettings().handle : 0; },
    newInstance(cls) { const i = dm.create(cls); return i ? i.handle : 0; },
    index(h, key) {
      const inst = dm.byHandle[h];
      key = realKey(inst, key);
      if (key === 'Parent') { host.ret = host.put([], inst.parent); return 1; }
      if (key === 'ClassName') { host.ret = host.put([], inst.ClassName); return 1; }
      // A layout's AbsoluteContentSize is current when read (Roblox: 'updates as soon as it's read'): lay out now. So are
      // a GUI object's AbsoluteSize, AbsolutePosition, TextBounds and TextFits (OURS: Roblox's CoreScripts read them
      // right after building a frame; the layout only runs when something changed).
      if ((key === 'AbsoluteContentSize' || key === 'AbsoluteSize' || key === 'AbsolutePosition' || key === 'TextBounds' || key === 'TextFits') && dm.hooks.layoutNow) dm.hooks.layoutNow();
      if (key in inst.props && studioOnly(inst.ClassName, key, false)) return host.err(`The current thread cannot read '${key}' (lacking capability Plugin)`);
      if (key in inst.props) {
        dm.readout(inst, key); // (worked out when read)
        const ty = typeOf(inst.ClassName, key);
        const v = inst.unstyled && key in inst.unstyled ? inst.unstyled[key] : inst.props[key]; // (under a style: the value set or the default, web/uistyles.js)
        host.ret = host.put([], ty && ty.startsWith('Enum.') && typeof v === 'string' ? enumItem(ty.slice(5), v) : v);
        return 1;
      }
      if (lookup(inst.ClassName, 'methods', key)) { host.ret = [{ t: T.METHOD }]; return 1; }
      if (hasEvent(inst.ClassName, key)) { host.ret = [{ t: T.SIGNAL, n: h, s: key }]; return 1; }
      if (hasCallback(inst.ClassName, key)) { host.err(`${key} is a callback member of ${inst.ClassName}; you can only set the callback value, get is not available`); return 1; }
      const child = inst.children.find(c => c.Name === key);
      if (child) { host.ret = host.put([], child); return 1; }
      if (inst.ClassName === 'DataModel' && dm.service(key)) { host.ret = host.put([], dm.service(key)); return 1; }
      host.err(`${key} is not a valid member of ${inst.ClassName} "${inst.Name}"`);
      return 1;
    },
    newindex(h, key) {
      const inst = dm.byHandle[h];
      key = realKey(inst, key);
      const v = host.readArgs(host.args)[0];
      host.ret = [];
      if (key === 'Size') inst.userSized = true; // a MeshPart keeps a script's Size over its mesh's own
      if (key === 'Parent') {
        if (v !== null && !(v instanceof Instance)) return host.err('Parent must be an Instance');
        try { dm.setParent(inst, v); } catch (e) { host.err(e.message); }
        return;
      }
      if (hasCallback(inst.ClassName, key)) { // (the function itself stays in Luau: luau/lib_callbacks.h)
        if (v !== null && !(v instanceof LuauFunction)) return host.err(`Unable to assign property ${key}. Function expected, got ${typeName(v)}`);
        if (v) (inst.callbacksSet || (inst.callbacksSet = new Set())).add(key); else if (inst.callbacksSet) inst.callbacksSet.delete(key);
        if (v && key === 'ProcessReceipt') dm.receiptsDue = true; // (unresolved receipts, to the new handler)
        return;
      }
      if (key === 'ClassName') return host.err('Unable to assign property ClassName. Property is read only');
      const ty = typeOf(inst.ClassName, key);
      if (!ty) return host.err(`${key} is not a valid member of ${inst.ClassName} "${inst.Name}"`);
      if (v instanceof LuauFunction) return host.err(`Unable to assign property ${key}. ${ty} expected, got function`);
      if (readOnly(inst.ClassName, key)) return host.err(`Unable to assign property ${key}. Property is read only`);
      if (studioOnly(inst.ClassName, key, true)) return host.err(`The current thread cannot write '${key}' (lacking capability Plugin)`);
      const ok = { string: 'string', number: 'number', bool: 'boolean' }[ty];
      if (ok && typeof v !== ok) return host.err(`Unable to assign property ${key}. ${ty} expected, got ${typeName(v)}`);
      if (key === 'CollisionGroupId' && isA(inst.ClassName, 'BasePart')) { const n = dm.groups.names[Math.trunc(v)]; if (n !== undefined) dm.set(inst, 'CollisionGroup', n); return; } // (deprecated: the group by its ID)
      if (ty === 'Vector3' && !(v instanceof V3)) return host.err(`Unable to assign property ${key}. Vector3 expected, got ${typeName(v)}`);
      if (ty === 'Color3' && !(v instanceof C3)) return host.err(`Unable to assign property ${key}. Color3 expected, got ${typeName(v)}`);
      if (ty === 'BrickColor') { // as in Roblox, a script's BrickColor always sets a part's Color to its colour
        if (!(v instanceof BrickColor)) return host.err(`Unable to assign property ${key}. BrickColor expected, got ${typeName(v)}`);
        if (key === 'BrickColor' && typeOf(inst.ClassName, 'Color') === 'Color3') return dm.set(inst, 'Color', v.color);
      }
      if (ty === 'CFrame' && !(v instanceof CF)) return host.err(`Unable to assign property ${key}. CFrame expected, got ${typeName(v)}`);
      if (ty === 'Font' && !(v instanceof Font)) return host.err(`Unable to assign property ${key}. Font expected, got ${typeName(v)}`);
      if (ty === 'PhysicalProperties' && v !== null && !(v instanceof PhysicalProperties)) return host.err(`Unable to assign property ${key}. PhysicalProperties expected, got ${typeName(v)}`);
      if (ty === 'Rect' && !(v instanceof Rect)) return host.err(`Unable to assign property ${key}. Rect expected, got ${typeName(v)}`);
      if (ty === 'Axes' && !(v instanceof AxesV)) return host.err(`Unable to assign property ${key}. Axes expected, got ${typeName(v)}`);
      if (ty === 'Faces' && !(v instanceof FacesV)) return host.err(`Unable to assign property ${key}. Faces expected, got ${typeName(v)}`);
      if (ty === 'DateTime' && v !== null && !(v instanceof DateTimeV)) return host.err(`Unable to assign property ${key}. DateTime expected, got ${typeName(v)}`);
      if (ty === 'Ray' && !(v instanceof RayV)) return host.err(`Unable to assign property ${key}. Ray expected, got ${typeName(v)}`);
      if (ty === 'Content' && !(v instanceof ContentV)) return host.err(`Unable to assign property ${key}. Content expected, got ${typeName(v)}`);
      for (const [name, C] of [['UDim2', UDim2], ['UDim', UDim], ['Vector2', V2], ['NumberRange', NumberRange], ['NumberSequence', NumberSequence], ['ColorSequence', ColorSequence]]) if (ty === name && !(v instanceof C)) return host.err(`Unable to assign property ${key}. ${name} expected, got ${typeName(v)}`);
      if (ty.startsWith('Enum.')) {
        // An EnumItem of this type, its name, or its number, as Roblox accepts.
        const type = ty.slice(5);
        const item = v instanceof EnumItem ? (v.type === type ? v : null) : (typeof v === 'string' || typeof v === 'number') ? enumItem(type, v) : null;
        if (!item) return host.err(`Unable to assign property ${key}. Invalid value ${v instanceof EnumItem ? 'Enum.' + v.type + '.' + v.name : JSON.stringify(v)} for enum ${type}`);
        return dm.set(inst, key, item.name);
      }
      if (ty === 'Instance' && v !== null && !(v instanceof Instance)) return host.err(`Unable to assign property ${key}. Instance expected, got ${typeName(v)}`);
      dm.set(inst, key, v);
    },
    call(h, method) {
      const inst = dm.byHandle[h];
      const fn = lookup(inst.ClassName, 'methods', method) || lookup(inst.ClassName, 'methods', lookup(inst.ClassName, 'aliases', method)); // (a deprecated name: DataModel:getService)
      if (!fn) { host.err(`${method} is not a valid member of ${inst.ClassName}`); return 1; }
      let res;
      try { res = fn(inst, ...host.readArgs(host.args)); } catch (e) { host.err(e.message); return 1; }
      host.ret = [];
      if (res instanceof Yield) { host.yieldOn = { h: res.inst.handle, ev: res.ev }; return 0; }
      res.forEach(r => host.put(host.ret, r));
      return res.length;
    },
    connect(h, ev, ref) { return dm.connect(dm.byHandle[h], ev, ref); },
    disconnect(id) { dm.disconnect(id); },
    connected(id) { return dm.conns.has(id) ? 1 : 0; },
    print(s, level) { dm.emit(s, level); },
    // An error no script caught (binding.cpp report_error): the output, and ScriptContext.Error(message, stackTrace,
    // script) when a script has the service (at most 50 a frame).
    scriptError(msg, trace, h) {
      dm.emit(msg + '\n' + trace, 2);
      const sc = dm.services.ScriptContext;
      if (!sc) return;
      const f = dm.frames || 0;
      if (host.errFrame !== f) { host.errFrame = f; host.errCount = 0; }
      if (++host.errCount <= 50) dm.fire(sc, 'Error', [msg, trace, dm.byHandle[h] || null]);
    },
  };
  return host;
}
