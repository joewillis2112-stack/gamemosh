# Roblox's audio API (AudioPlayer, Wire and the rest): what the docs say

[Studio] 2026-12-12. Sources: creator-docs `content/en-us/reference/engine/classes/Audio*.yaml`, `Wire.yaml`,
`SoundService.yaml`, `enums/{DistanceAttenuationMode,EmitterPositionType,ListenerPositionType,ListenerLocation,AudioFilterType}.yaml`;
defaults from the Full API Dump (the 2026-12 one in `/tmp/claude-0/apisrc`). Quotes are the docs'.

## The graph
- Audio instances are joined by `Wire`s. Each Wire has `SourceInstance`, `SourceName` (default `"Output"`), `TargetInstance`, `TargetName` (default `"Input"`).
- `Wire.Connected` (read-only) is true when all four are set, "the corresponding SourceName and TargetName pins exist on SourceInstance and TargetInstance respectively, and the connection does not result in a cyclic processing graph".
- Pins:
  - Every effect has `Input` and `Output`.
  - AudioPlayer and AudioListener have only `Output`.
  - AudioDeviceOutput and AudioEmitter have only `Input`.
  - AudioCompressor also has `Sidechain`.
- Every wirable class has `GetConnectedWires(pin) -> {Wire}`, `GetInputPins()` and `GetOutputPins()`, and the event `WiringChanged(connected, pin, wire, instance)`. The event fires "after a Wire becomes connected or disconnected, and that Wire is now or was previously connected to a pin on [this] and to some other wirable instance".
- Effects have `Bypass`: "audio streams are passed-through unaffected".

## AudioPlayer
- Properties and defaults:
  - `Asset` = ""
  - `AutoLoad` = true. When false, the asset loads "upon the first attempt to play".
  - `AutoPlay` = false. It starts playing "as soon as it enters the DataModel for the first time".
  - `IsPlaying` (read-only; Play and Stop set it) and `IsReady` (read-only, once loaded).
  - `Looping` = false.
  - `PlaybackRegion` = `0 60000` and `LoopRegion` = `0 60000`. Both are always on; there is no `PlaybackRegionsEnabled`.
    - Playback starts from `max(PlaybackRegion.Min, 0)` and stops at `min(PlaybackRegion.Max, TimeLength)`.
    - The loop is the overlap of LoopRegion and PlaybackRegion.
  - `PlaybackSpeed` = 1 (0 to 20), `TimeLength` (read-only), `TimePosition`, `Volume` = 1 (0 to 10).
- `Play(atTime?)` plays "from wherever its TimePosition is". `Stop(atTime?)` "stops [it] wherever its TimePosition is", so Stop does not rewind (unlike Sound:Stop).
  - With `atTime`, the action is scheduled against `SoundService:GetMixerTime()` and returns an action id.
  - `Cancel(id)` returns true if the action was still pending.
- `Ended` fires after playback completes and the player stops: not when Looping, and not when stopped early.
- `Looped` fires on each wrap at the end of the content or LoopRegion. It does not fire when a script moves TimePosition.
- `GetWaveformAsync(range, samples)` returns volume samples. `GetPlaybackState` is undocumented.

## AudioEmitter and AudioListener (3D)
- An emitter broadcasts what is wired into it "from the emitter's parent's position" (an Attachment, Camera or PVInstance; otherwise it is silent). With `PositionType` Instance, it uses `PositionInstance` instead.
- A listener hears emitters that share its `AudioInteractionGroup` (a string; default "") from its parent's world CFrame (same rules). The listener's stream comes out of its `Output` pin.
- Distance attenuation:
  - `DistanceAttenuationMode` defaults to Custom, which uses the curve set by `SetDistanceAttenuation({[distance] = volume})`.
  - The curve is "linearly interpolating between the volume levels for the points ... directly above and below d"; beyond the ends, the end values hold. It takes up to 400 points.
  - An empty curve means "a distance attenuation curve determined by the inverse-square law". The reference distance isn't given.
  - The preset modes use `DistanceAttenuationBounds` (default `4 10000`) and ignore the custom curve:
    - Linear: (max-d)/(max-min).
    - LinearSquared: Linear squared.
    - Inverse: min/d.
    - InverseTapered: "follows Inverse when close to the lower bound and LinearSquared when close to the upper bound".
- Angle attenuation: `SetAngleAttenuation({[0..180] = volume})`, against the LookVector. Empty means constant 1.
- A listener has its own distance and angle curves. The final volume is the product of all four ("multiplied with the volumes from all other attenuation curves").
- `GetAudibilityFor(other)` returns that product, 0 to 1. `GetInteractingListeners()` and `GetInteractingEmitters()` return the instances sharing the group.
- Acoustic simulation (occlusion, diffraction, reverb) is a separate opt-in (`SoundService.AcousticSimulationEnabled`).

## AudioDeviceOutput
- Its `Input` "is heard". `Player` (optional) says who hears it; nil means everyone.

## SoundService
- `DefaultListenerLocation` (Enum.ListenerLocation, default `Default`):
  - None: nothing is created.
  - Camera: an AudioListener under CurrentCamera, an AudioDeviceOutput under SoundService, and a Wire under the listener joining them.
  - Character: an Attachment on the character's PrimaryPart, turned each frame to face the camera's way, holding the listener; the same output and wire.
  - Default "depends on VoiceChatService.EnableDefaultVoice and UseAudioApi. When using the default voice setup with the audio API, this behaves similarly to Camera."
- The Audio objects guide (create.roblox.com/docs/audio/objects, updated 2026-12-11) is plainer about Default: it "Creates and parents the listener to Workspace.CurrentCamera in experiences that enable voice chat". With Character or Camera, "the engine automatically creates an AudioDeviceOutput object under SoundService at runtime". The listener is made "when players spawn into the experience". The guide gives no default distance curve, says nothing about a listener's own default curve or about panning, and says nothing about TimePosition after playback ends.
- Not found anywhere (reference, guide, a web search): the reference distance of the emitter's default inverse-square curve. Studio uses 4 studs, the bounds' default minimum (UNSURE).
- `GetMixerTime()`: seconds that increase "as the audio engine produces output"; it starts at an arbitrary value.
- `CharacterSoundsUseNewApi` (RolloutState): makes the character's sounds use AudioPlayer and AudioEmitter.

## Effects (properties; defaults from the dump)
| Class | Properties |
|---|---|
| AudioFader | Volume 1 (0 to 10) |
| AudioEqualizer | LowGain / MidGain / HighGain 0 dB (-80 to 10); MidRange `400 4000` (the two crossovers) |
| AudioFilter | FilterType Peak (also LowShelf, HighShelf, Lowpass6/12/24/48dB, Highpass12/24/48dB, Bandpass, Notch); Frequency 2000 (20 to 22000); Gain 0 dB (-30 to 30; Peak and shelves only); Q 0.707 (0.1 to 10) |
| AudioEcho | DelayTime 1 (0.001 to 5); Feedback 0.5; DryLevel 0 dB; WetLevel 0 dB; RampTime 0 |
| AudioReverb | DecayTime 1.5; DecayRatio 0.5; Density 1; Diffusion 1; DryLevel 0; WetLevel -6; EarlyDelayTime 0.02; LateDelayTime 0.04; HighCutFrequency 20000; LowShelfFrequency 250; LowShelfGain 0; ReferenceFrequency 5000 |
| AudioCompressor | Threshold -40 dB; Ratio 40; Attack 0.1; Release 0.1; MakeupGain 0 dB; Sidechain pin |
| AudioDistortion | Level 0.5 (0 to 1) |
| AudioChorus | Depth 0.45 (0 to 1 is 0 to 100 ms of delay); Mix 0.85; Rate 5 Hz |
| AudioFlanger | Depth 0.45 (1 is 10 ms of delay); Mix 0.85; Rate 5 Hz |
| AudioPitchShifter | Pitch 1.25 (0.5 to 2); WindowSize Medium |
| AudioTremolo | Depth 1; Duty 0.5; Frequency 5 (0.1 to 20); Shape 0 (triangle) to 1 (sine); Skew 0; Square 0 |
| AudioLimiter | MaxLevel 0 dB (-12 to 0); Release 0.01 |
| AudioGate | Threshold `-36 -24` dB (opens above the high value, closes below the low); Attack 0.01; Release 0.1 |
| AudioAnalyzer | RmsLevel, PeakLevel (read-only, "the last audio buffer", no Changed events); `GetSpectrum()` (RMS levels evenly spaced from 0 to 24,000 Hz; empty if SpectrumEnabled is false); WindowSize Medium |
