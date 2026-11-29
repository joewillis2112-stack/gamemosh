# Roblox Sound (2026-11-29) [Studio]

Sources: creator-docs reference YAML (clone at `/tmp/claude-0/apisrc/cdocs`): classes/Sound.yaml, SoundService.yaml,
SoundGroup.yaml, enums/RollOffMode.yaml; Full-API-Dump.json v0.719 (defaults, event parameters: Played, Paused, Resumed,
Stopped, Ended, Loaded take soundId; DidLoop(soundId, numOfTimesLooped)). Quotes exact.

## Stated
- Play "sets TimePosition to the last value set by a script (or 0 if it has not been set), then sets Playing to true".
  Pause keeps TimePosition; Resume "Does not alter TimePosition"; Stop "sets TimePosition to 0".
- TimePosition "increases at a rate of PlaybackSpeed per second. Once TimePosition reaches TimeLength, the sound will
  stop unless it is Looped." Ended "will not fire for sounds with Looped set to true" nor when stopped early.
- Playing set false: "TimePosition ... will not reset", so true again goes on from there.
- Played "will not fire if the Sound is played due to PlayOnRemove"; Stopped: "Destroying a sound while it is playing
  will not cause this event to fire". PlayOnRemove plays on Destroy, Parent = nil, or an ancestor's Parent = nil.
- Volume 0 to 10, default 0.5; a SoundGroup's Volume influences playback, not the property.
- IsLoaded: "true when the Sound has loaded"; TimeLength 0 until then.
- RollOffMode: Inverse "RollOffMinDistance/distance"; Linear "(RollOffMaxDistance/distance)/(RollOffMaxDistance-
  RollOffMinDistance)" (as printed); LinearSquare "squaring Linear"; InverseTapered "the lesser of Inverse and
  LinearSquare". RollOffMaxDistance: "The maximum distance ... a client's listener can be from the sound's origin and
  still hear it." Only for sounds under a BasePart or an Attachment. The listener defaults to the current camera.
- PlaybackRegion / LoopRegion: start and stop inside TimeLength, clamped to it.
- PlayLocalSound "Plays a copy of a Sound locally" with its Volume, TimePosition and PlaybackSpeed.

## Ours (marked OURS in the code)
- Linear as (max - d) / (max - min): the printed formula isn't 1 at the min distance.
- Inverse with SoundService.RolloffScale as min / (min + scale (d - min)) (FMOD's inverse roll-off).
- Gain = Volume x group volume x roll-off; panning a plain stereo balance from the listener's right vector; no Doppler,
  reverb or occlusion. PlaybackLoudness = RMS x 1000.
- After Ended, TimePosition back to 0. LoopRegion only applies with PlaybackRegionsEnabled. Setting Playing fires no
  events. A sound plays only while in the DataModel.
- SoundId: a file or URL is fetched; rbxassetid ids never (asset gate), so they never load; a few rbxasset://sounds
  built-ins map to our CC0 stand-ins.
