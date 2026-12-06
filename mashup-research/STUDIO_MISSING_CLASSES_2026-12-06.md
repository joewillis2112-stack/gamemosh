# Claude Studio: Roblox classes missing entirely (2026-12-06) [Studio]

Method: the API dump's (`/tmp/claude-0/apisrc/Full-API-Dump.json`) classes that are creatable and neither deprecated nor
NotBrowsable, minus every `defineClass` in `claudestudio/web/datamodel.js`. `tools/api-gaps.mjs` only checks classes the
engine already has, so these never showed up there. 190 classes, grouped by their Roblox superclass below.

## Most worth doing (what games and models commonly carry), roughly in order

1. **Clothing on characters:** Shirt, Pants, ShirtGraphic (Clothing / CharacterAppearance). NPC and character models
   carry them, and `Instance.new("Shirt")` errors today. The textures are Roblox assets; through the
   asset gate or CC0 stand-ins.
2. **AnimationController** (an Animator's other parent; non-humanoid rigs). The Animator code already poses joints.
3. **UI:**
   - CanvasGroup (group transparency and colour: CSS opacity in `runtime/gui.js`).
   - UIPageLayout, UITableLayout.
   - ViewportFrame with WorldModel and its Camera: item previews, very common. It needs a second scene render.
4. **Adornments:**
   - SelectionBox, SelectionSphere.
   - The HandleAdornments: Box, Sphere, Cylinder, Cone, Line, Image, Pyramid, Wireframe.
   - Building games and highlights use them.
5. **Parts and constraints:**
   - CornerWedgePart (geometry).
   - RigidConstraint (a weld between attachments: `web/assembly.js` RIGID).
   - LineForce, TorsionSpringConstraint.
   - DragDetector, UIDragDetector.
6. **Options objects scripts pass in, which error today:** DataStoreOptions, DataStoreIncrementOptions,
   ExperienceInviteOptions, AudioSearchParams.
7. **Values:** RayValue, BinaryStringValue.
8. **Classic NPC dialog:** Dialog and DialogChoice (needs a UI in our own look).
9. **Sound effects on Sounds:** Reverb, Echo, Equalizer, Chorus, Compressor, Distortion, Flange, PitchShift and Tremolo.
   WebAudio nodes can do these.
10. **Terrain:** Clouds, TerrainRegion (Terrain:CopyRegion / PasteRegion), TerrainDetail.
11. **The new audio graph:** AudioPlayer, AudioEmitter, AudioListener, Wire and the Audio* effects.
12. **Bigger systems:** Bone (skinned meshes), SurfaceAppearance, layered clothing (WrapLayer and WrapTarget), the
    ControllerManager character controllers, the curve animations (FloatCurve, Vector3Curve, RotationCurve, MarkerCurve,
    CurveAnimation), StyleSheet and StyleRule, Path2D and Path3D, InputAction, InputBinding and InputContext, VideoFrame.

## Not for a game runtime (Studio, plugins, internal)

AdvancedDragger, Dragger, Breakpoint, DebuggerWatch, PluginAction, PluginCapabilities, StandalonePluginScripts,
ReflectionMetadata*, RenderingTest, StudioAttachment, StudioCallout, VisualizationMode*, ExplorerFilter, InternalSyncItem,
HeightmapImporterService, CSGDictionaryService, NonReplicatedCSGDictionaryService, FlyweightService, VirtualInputManager,
Annotation / WorkspaceAnnotation, GeneratedFolder.

## All 190, by superclass

- Instance: AccessoryDescription, AdPortal, AdvancedDragger, AnimationController, AnimationNodeDefinition, AnimationPlayer, AnimationRigData, AnimationValueNodeDefinition, AnimationValueOutputDefinition, Annotation, AudioAnalyzer, AudioChannelMixer, AudioChannelSplitter, AudioChorus, AudioCompressor, AudioDeviceInput, AudioDeviceOutput, AudioDistortion, AudioEcho, AudioEmitter, AudioEqualizer, AudioFader, AudioFilter, AudioFlanger, AudioGate, AudioLimiter, AudioListener, AudioPitchShifter, AudioPlayer, AudioReverb, AudioSearchParams, AudioSpeechToText, AudioTextToSpeech, AudioTremolo, AvatarAbilityRules, AvatarAccessoryRules, AvatarAnimationRules, AvatarBodyRules, AvatarClothingRules, AvatarCollisionRules, AvatarEffectDescription, AvatarRules, BodyPartDescription, Breakpoint, Clouds, CompositeValueCurve, ControllerManager, CustomLog, DataStoreIncrementOptions, DataStoreOptions, DebuggerWatch, Dialog, DialogChoice, DigitsRigDescription, Dragger, EulerRotationCurve, ExperienceInviteOptions, ExplorerFilter, FaceControls, FeatureMatchingTable, FloatCurve, FlyweightService, HapticEffect, HeightmapImporterService, HiddenSurfaceRemovalAsset, HumanoidRigDescription, InputAction, InputBinding, InputContext, InternalSyncItem, LocalizationTable, MakeupDescription, MarkerCurve, Noise, OperationGraph, PartOperationAsset, Path3D, PluginAction, PluginCapabilities, RTAnimationTracker, RealtimeMedia, ReflectionMetadata, ReflectionMetadataCallbacks, ReflectionMetadataClasses, ReflectionMetadataEnums, ReflectionMetadataEvents, ReflectionMetadataFunctions, ReflectionMetadataProperties, ReflectionMetadataYieldFunctions, RenderingTest, RotationCurve, StandalonePluginScripts, StateMachineDefinition, StateMachineTransitionDefinition, StudioAttachment, StudioCallout, StyleDerive, StyleLink, StyleQuery, SurfaceAppearance, TerrainDetail, TerrainRegion, TextGenerator, TrackerStreamAnimation, ValueCurve, Vector3Curve, VideoDeviceInput, VirtualInputManager, VisualizationMode, VisualizationModeCategory, Wire, WrapTextureTransfer
- SoundEffect: ChorusSoundEffect, CompressorSoundEffect, DistortionSoundEffect, EchoSoundEffect, EqualizerSoundEffect, FlangeSoundEffect, PitchShiftSoundEffect, ReverbSoundEffect, TremoloSoundEffect
- HandleAdornment: BoxHandleAdornment, ConeHandleAdornment, CylinderHandleAdornment, ImageHandleAdornment, LineHandleAdornment, PyramidHandleAdornment, SphereHandleAdornment, WireframeHandleAdornment
- GuiObject: CanvasGroup, InputActionLabel, RelativeGui, TextChannelWindow, VideoFrame, ViewportFrame
- Constraint: AnimationConstraint, LineForce, RigidConstraint, TorsionSpringConstraint
- ControllerBase: AirController, ClimbController, GroundController, SwimController
- ReflectionMetadataItem: ReflectionMetadataClass, ReflectionMetadataEnum, ReflectionMetadataEnumItem, ReflectionMetadataMember
- BaseWrap: WrapDeformer, WrapLayer, WrapTarget
- Controller: HumanoidController, SkateboardController, VehicleController
- AnimationClip: AnimationGraphDefinition, CurveAnimation
- CharacterAppearance: CharacterMesh, ShirtGraphic
- Clothing: Pants, Shirt
- FlyweightService: CSGDictionaryService, NonReplicatedCSGDictionaryService
- PVAdornment: ParabolaAdornment, SelectionSphere
- HandlesBase: ArcHandles, Handles
- SensorBase: AtmosphereSensor, FluidForceSensor
- StyleBase: StyleRule, StyleSheet
- UIComponent: UIDragDetector, UIShadow
- UIGridStyleLayout: UIPageLayout, UITableLayout
- ValueBase: BinaryStringValue, RayValue
- Annotation: WorkspaceAnnotation
- Attachment: Bone
- ClickDetector: DragDetector
- Folder: GeneratedFolder
- SurfaceGuiBase: AdGui
- InstanceAdornment: SelectionBox
- PartAdornment: SurfaceSelection
- GuiBase: Path2D
- JointInstance: VelocityMotor
- BasePart: CornerWedgePart
- Camera: ViewportCamera
- Model: ProceduralModel
- WorldRoot: WorldModel
- PoseBase: NumberPose
- ControllerSensor: ControllerPartSensor
