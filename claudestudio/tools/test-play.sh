#!/usr/bin/env bash
# Every player scenario, in order. Exits non-zero if any scenario fails or any
# golden mismatches. Pass --update to re-save goldens (look at them first).
set -u
# The suite runs on a snapshot of the tree, so files edited while it runs (it takes about an hour)
# can't reach it. Goldens re-saved with --update (or within GOLDEN_ACCEPT_REGION) are copied back; shots and diffs stay in the
# snapshot's build/play (its path is printed first).
if [ -z "${SUITE_SNAPSHOT:-}" ]; then
  SRC="$(cd "$(dirname "$0")/.." && pwd)"
  rm -rf /tmp/cs-suite-* 2>/dev/null
  SNAP="$(mktemp -d /tmp/cs-suite-XXXX)"
  mkdir -p "$SNAP/claudestudio"
  (cd "$SRC" && tar cf - --exclude=./node_modules --exclude=./build --exclude=./.cache .) | (cd "$SNAP/claudestudio" && tar xf -)
  ln -s "$SRC/node_modules" "$SNAP/claudestudio/node_modules"
  ln -s "$(cd "$SRC/.." && pwd)/node_modules" "$SNAP/node_modules"
  [ -d "$SRC/.cache" ] && ln -s "$SRC/.cache" "$SNAP/claudestudio/.cache"
  echo "suite snapshot: $SNAP/claudestudio"
  SUITE_SNAPSHOT=1 bash "$SNAP/claudestudio/tools/test-play.sh" "$@"; code=$?
  # (also with GOLDEN_ACCEPT_REGION: without --update, the only goldens a run writes are new ones and ones changed only
  # inside that box, tools/golden.mjs)
  { [ "${1:-}" = "--update" ] || [ -n "${GOLDEN_ACCEPT_REGION:-}" ]; } && cp -r "$SNAP/claudestudio/goldens/." "$SRC/goldens/"
  exit $code
fi
cd "$(dirname "$0")/.."
# The build's warnings (esbuild's: a duplicate key in an object literal hides one of its values) fail the suite.
bw=$(node tools/build.mjs 2>&1 >/dev/null) || { echo "$bw"; exit 1; }
if echo "$bw" | grep -q 'WARNING'; then echo "$bw"; echo "FAILED: the build has warnings"; fail_build=1; fi
U="${1:-}"
fail=${fail_build:-0}
# SUITE_FROM=N skips the first N scenario runs: to finish a suite a restart cut short, on the same commit (the runs it
# had passed stay passed; the Node tests at the end always run).
nrun=0
run() { nrun=$((nrun + 1)); if [ "$nrun" -le "${SUITE_FROM:-0}" ]; then echo "== (skipped: run $nrun) $*"; return; fi; echo "== $*"; out=$(timeout 1800 node tools/play.mjs $U "$@" 2>&1); code=$?; echo "$out" | grep -v '^\s*- \|^\s*\[\|^shot '; [ $code -ne 0 ] && { echo "FAILED ($code): $*"; fail=1; }; }
run --scenario test/scenarios/move.mjs
run --noshots --scenario test/scenarios/feet.mjs
run --noshots --scenario test/scenarios/rig.mjs
run --noshots --scenario test/scenarios/desktop.mjs
run --phone --scenario test/scenarios/touch.mjs
run --noshots --place places/movement-lab.luau --scenario test/scenarios/slopes.mjs
run --noshots --place places/movement-lab.luau --scenario test/scenarios/autojump.mjs
run --place places/players-lab.luau --scenario test/scenarios/players.mjs
run --noshots --place places/parts-lab.luau --scenario test/scenarios/meshes.mjs
run --place places/parts-lab.luau --scenario test/scenarios/parts.mjs
run --noshots --place places/touch-lab.luau --scenario test/scenarios/touch-shapes.mjs
run --noshots --place places/touch-lab.luau --scenario test/scenarios/death-clear.mjs
run --noshots --scenario test/scenarios/humanoid-events.mjs
run --noshots --scenario test/scenarios/cframe.mjs
run --noshots --scenario test/scenarios/runservice.mjs
run --noshots --scenario test/scenarios/platforms.mjs
run --noshots --scenario test/scenarios/physics.mjs
run --noshots --scenario test/scenarios/joints.mjs
run --noshots --scenario test/scenarios/charbody.mjs
run --noshots --character assets/characters/r15/studio.glb --scenario test/scenarios/charbody-r15.mjs
run --noshots --body chibi --quality low --scenario test/scenarios/charbody-r15.mjs
run --place places/bodies-lab.luau --scenario test/scenarios/bodies.mjs
run --noshots --place places/bodies-lab.luau --quality low --scenario test/scenarios/bodies.mjs
run --place places/ik-lab.luau --scenario test/scenarios/ik.mjs
run --noshots --place places/ik-lab.luau --quality low --scenario test/scenarios/ik.mjs
run --place places/npc-lab.luau --scenario test/scenarios/npcs.mjs
run --noshots --place places/npc-lab.luau --quality low --scenario test/scenarios/npcs.mjs
run --place places/path-lab.luau --scenario test/scenarios/pathfinding.mjs
run --place places/billboard-lab.luau --scenario test/scenarios/billboards.mjs
run --noshots --phone --place places/billboard-lab.luau --scenario test/scenarios/billboards.mjs
run --place places/surfacegui-lab.luau --scenario test/scenarios/surfaceguis.mjs
run --noshots --phone --place places/surfacegui-lab.luau --scenario test/scenarios/surfaceguis.mjs
run --place places/constraints-lab.luau --scenario test/scenarios/constraints.mjs
run --noshots --scenario test/scenarios/lineforce.mjs
run --noshots --scenario test/scenarios/alignorientation.mjs
run --noshots --scenario test/scenarios/gravity.mjs
run --noshots --scenario test/scenarios/neck.mjs
run --noshots --place places/npc-lab.luau --scenario test/scenarios/charforces.mjs
run --noshots --scenario test/scenarios/doppler.mjs
run --scenario test/scenarios/decalpbr.mjs
run --noshots --place places/npc-lab.luau --scenario test/scenarios/touches.mjs
run --noshots --scenario test/scenarios/collisionsummaries.mjs
run --noshots --scenario test/scenarios/gamepads.mjs
run --noshots --scenario test/scenarios/guinav.mjs
run --scenario test/scenarios/adornments.mjs
run --place places/truss-lab.luau --scenario test/scenarios/truss.mjs
run --noshots --phone --place places/truss-lab.luau --scenario test/scenarios/truss.mjs
run --place places/tools-lab.luau --scenario test/scenarios/tools.mjs
run --noshots --phone --place places/tools-lab.luau --scenario test/scenarios/tools.mjs
run --noshots --place places/tools-lab.luau --scenario test/scenarios/clickdetectors.mjs
run --noshots --phone --place places/tools-lab.luau --scenario test/scenarios/clickdetectors.mjs
run --noshots --scenario test/scenarios/dragdetectors.mjs
run --noshots --phone --scenario test/scenarios/dragdetectors.mjs
run --noshots --scenario test/scenarios/input.mjs
run --noshots --phone --scenario test/scenarios/input.mjs
run --noshots --scenario test/scenarios/sounds.mjs
run --noshots --scenario test/scenarios/audioapi.mjs
run --noshots --scenario test/scenarios/renderstep.mjs
run --noshots --scenario test/scenarios/humstates.mjs
run --noshots --scenario test/scenarios/impulses.mjs
run --noshots --scenario test/scenarios/explosions.mjs
run --noshots --scenario test/scenarios/specialmeshes.mjs
run --noshots --scenario test/scenarios/ribbons.mjs
run --noshots --scenario test/scenarios/bodymovers.mjs
run --noshots --spawnff --scenario test/scenarios/legacyeffects.mjs
run --noshots --scenario test/scenarios/contextactions.mjs
run --noshots --phone --scenario test/scenarios/contextactions.mjs
run --noshots --scenario test/scenarios/seats.mjs
run --noshots --scenario test/scenarios/autosize.mjs
run --noshots --scenario test/scenarios/prompts.mjs
run --scenario test/scenarios/dialogs.mjs
run --scenario test/scenarios/overhead.mjs
run --noshots --scenario test/scenarios/gui-extras.mjs
run --noshots --scenario test/scenarios/gui-flex.mjs
run --noshots --scenario test/scenarios/gui-slice.mjs
run --noshots --scenario test/scenarios/coregaps.mjs
run --noshots --scenario test/scenarios/accessories.mjs
run --scenario test/scenarios/notifications.mjs
run --scenario test/scenarios/purchases.mjs
run --phone --scenario test/scenarios/purchases.mjs
run --scenario test/scenarios/captures.mjs
run --scenario test/scenarios/videoframe.mjs
run --scenario test/scenarios/session.mjs
run --page editor --scenario test/scenarios/editor-store.mjs
run --page editor --phone --scenario test/scenarios/editor-store.mjs
run --scenario test/scenarios/chat.mjs
run --phone --scenario test/scenarios/chat.mjs
run --scenario test/scenarios/materialvariant.mjs
run --scenario test/scenarios/decaluv.mjs
run --place places/swim-lab.luau --scenario test/scenarios/swimming.mjs
run --noshots --phone --place places/swim-lab.luau --scenario test/scenarios/swimming.mjs
run --noshots --place places/scripts-lab.luau --scenario test/scenarios/scripts.mjs
run --place places/materials-lab.luau --scenario test/scenarios/materials.mjs
run --place places/materials2-lab.luau --scenario test/scenarios/materials2.mjs
run --scenario test/scenarios/glass.mjs
run --noshots --scenario test/scenarios/defaults.mjs
run --noshots --phone --scenario test/scenarios/defaults.mjs
run --noshots --place places/obby.luau --scenario test/scenarios/obby.mjs
run --place places/obby.luau --scenario test/scenarios/obby-look.mjs
run --place places/gui-lab.luau --scenario test/scenarios/gui.mjs
run --scenario test/scenarios/canvasgroup.mjs
run --scenario test/scenarios/viewportframe.mjs
run --scenario test/scenarios/classes30.mjs
run --scenario test/scenarios/classic.mjs
run --scenario test/scenarios/particles2d.mjs
run --scenario test/scenarios/chatwindow.mjs
run --scenario test/scenarios/animatedimage.mjs
run --scenario test/scenarios/videoplayer.mjs
run --scenario test/scenarios/ownbody.mjs
run --place places/startercharacter-lab.luau --scenario test/scenarios/startercharacter.mjs
run --scenario test/scenarios/uitable.mjs
run --scenario test/scenarios/plane2d.mjs
run --scenario test/scenarios/charlinks.mjs
run --noshots --scenario test/scenarios/pagelayout.mjs
run --phone --place places/gui-lab.luau --scenario test/scenarios/gui.mjs
run --place places/scroll-lab.luau --scenario test/scenarios/gui-scroll.mjs
run --phone --place places/scroll-lab.luau --scenario test/scenarios/gui-scroll.mjs
run --place places/grid-lab.luau --scenario test/scenarios/gui-grid.mjs
run --phone --place places/grid-lab.luau --scenario test/scenarios/gui-grid.mjs
run --place places/textbox-lab.luau --scenario test/scenarios/gui-textbox.mjs
run --phone --place places/textbox-lab.luau --scenario test/scenarios/gui-textbox.mjs
run --place places/gradient-lab.luau --scenario test/scenarios/gui-gradient.mjs
run --phone --place places/gradient-lab.luau --scenario test/scenarios/gui-gradient.mjs
run --place places/uistyles-lab.luau --scenario test/scenarios/gui-uistyles.mjs
run --phone --place places/uistyles-lab.luau --scenario test/scenarios/gui-uistyles.mjs
run --scenario test/scenarios/gui-shadow.mjs
run --scenario test/scenarios/gui-uidrag.mjs
run --scenario test/scenarios/handles.mjs
run --scenario test/scenarios/editableimage.mjs
run --phone --scenario test/scenarios/editableimage.mjs
run --scenario test/scenarios/editablemesh.mjs
run --scenario test/scenarios/virtualinput.mjs
run --scenario test/scenarios/inputactions.mjs
run --scenario test/scenarios/gradienttypes.mjs
run --place places/scale-lab.luau --scenario test/scenarios/gui-scale.mjs
run --phone --place places/scale-lab.luau --scenario test/scenarios/gui-scale.mjs
run --scenario test/scenarios/gui-fontface.mjs
run --phone --scenario test/scenarios/gui-fontface.mjs
run --place places/mesh-lab.luau --scenario test/scenarios/meshes-gltf.mjs
run --scenario test/scenarios/bones.mjs
run --scenario test/scenarios/surfaceappearance.mjs
run --place places/leaderstats-lab.luau --scenario test/scenarios/leaderstats.mjs
run --phone --place places/leaderstats-lab.luau --scenario test/scenarios/leaderstats.mjs
run --place places/lighting-lab.luau --scenario test/scenarios/lighting.mjs
run --phone --place places/lighting-lab.luau --scenario test/scenarios/lighting.mjs
run --scenario test/scenarios/skybox.mjs
run --scenario test/scenarios/colorshift.mjs
run --scenario test/scenarios/charmaker.mjs
run --scenario test/scenarios/charmaker2.mjs
run --phone --scenario test/scenarios/charmaker2.mjs
node tools/rigmesh.mjs test/fixtures/stage2/male-adventurer-tripo.glb build/stage2/male-rigged.glb --reference test/fixtures/characters/male-adventurer.png >/dev/null && run --noshots --character build/stage2/male-rigged.glb --scenario test/scenarios/feet.mjs
run --place places/lights-lab.luau --scenario test/scenarios/lights.mjs
run --phone --place places/lights-lab.luau --scenario test/scenarios/lights.mjs
run --place places/particles-lab.luau --scenario test/scenarios/particles.mjs
run --phone --place places/particles-lab.luau --scenario test/scenarios/particles.mjs
run --quality low --place places/particles-lab.luau --scenario test/scenarios/particles.mjs
run --quality ultra --place places/particles-lab.luau --scenario test/scenarios/particles.mjs
run --scenario test/scenarios/highlights.mjs
run --phone --scenario test/scenarios/highlights.mjs
run --place places/styles-lab.luau --scenario test/scenarios/styles.mjs
run --phone --place places/styles-lab.luau --scenario test/scenarios/styles.mjs
run --quality low --place places/styles-lab.luau --scenario test/scenarios/styles.mjs
run --place places/atmosphere-lab.luau --scenario test/scenarios/atmosphere.mjs
run --quality low --place places/atmosphere-lab.luau --scenario test/scenarios/atmosphere.mjs
run --scenario test/scenarios/unions.mjs
run --scenario test/scenarios/geometry.mjs
run --scenario test/scenarios/clouds.mjs
run --scenario test/scenarios/controllers.mjs
run --scenario test/scenarios/micinput.mjs
run --noshots --scenario test/scenarios/animconstraint.mjs
run --scenario test/scenarios/cornerwedge.mjs
run --noshots --body studio --scenario test/scenarios/avatarrules.mjs
run --noshots --scenario test/scenarios/shiftlock.mjs
run --noshots --scenario test/scenarios/quicktaps.mjs
run --noshots --phone --scenario test/scenarios/quicktaps.mjs
run --scenario test/scenarios/legacy.mjs
run --phone --scenario test/scenarios/legacy.mjs
run --noshots --scenario test/scenarios/stress.mjs
run --scenario test/scenarios/fonts.mjs
run --quality auto --place places/lighting-lab.luau --scenario test/scenarios/graphics.mjs
run --phone --quality auto --place places/lighting-lab.luau --scenario test/scenarios/graphics.mjs
run --place places/lighting-lab.luau --scenario test/scenarios/posteffects.mjs
run --phone --place places/lighting-lab.luau --scenario test/scenarios/posteffects.mjs
run --scenario test/scenarios/camera.mjs
run --phone --scenario test/scenarios/camera.mjs
run --scenario test/scenarios/orthographic.mjs
run --scenario test/scenarios/animation.mjs
run --scenario test/scenarios/terrain.mjs
run --page editor --scenario test/scenarios/editor.mjs
run --page editor --phone --scenario test/scenarios/editor.mjs
run --page editor --scenario test/scenarios/editor-modal.mjs
run --page editor --scenario test/scenarios/editor-play.mjs
run --page editor --scenario test/scenarios/editor-mesh.mjs
run --page editor --phone --scenario test/scenarios/editor-mesh.mjs
run --page editor --scenario test/scenarios/editor-animate.mjs
run --page editor --phone --scenario test/scenarios/editor-animate.mjs
run --page editor --scenario test/scenarios/editor-bodies.mjs
run --page editor --phone --scenario test/scenarios/editor-bodies.mjs
run --page editor --scenario test/scenarios/editor-animate-r15.mjs
run --page editor --phone --scenario test/scenarios/editor-animate-r15.mjs
run --page editor --scenario test/scenarios/editor-terrain.mjs
run --page editor --phone --scenario test/scenarios/editor-terrain.mjs
run --page editor --scenario test/scenarios/editor-paint.mjs
run --page editor --phone --scenario test/scenarios/editor-paint.mjs
run --page editor --scenario test/scenarios/editor-paint-more.mjs
run --page editor --phone --scenario test/scenarios/editor-paint-more.mjs
run --page editor --scenario test/scenarios/editor-image.mjs
run --page editor --phone --scenario test/scenarios/editor-image.mjs
run --page editor --scenario test/scenarios/editor-vector.mjs
run --page editor --phone --scenario test/scenarios/editor-vector.mjs
run --page editor --scenario test/scenarios/editor-adjust.mjs
run --page editor --phone --scenario test/scenarios/editor-adjust.mjs
run --page editor --scenario test/scenarios/editor-script.mjs
run --page editor --phone --scenario test/scenarios/editor-script.mjs
run --page editor --scenario test/scenarios/editor-toolbox.mjs
run --page editor --phone --scenario test/scenarios/editor-toolbox.mjs
run --page editor --scenario test/scenarios/editor-props.mjs
run --page editor --phone --scenario test/scenarios/editor-props.mjs
if [ -d .cache/fidelity/assets ]; then
  node tools/build.mjs web/fidelity.js >/dev/null
  node tools/fidelity.mjs --check test/fidelity-baseline.json 2>&1 | grep "FAIL\|^fidelity:" ; [ ${PIPESTATUS[0]} -ne 0 ] && { echo "FAILED: glTF fidelity"; fail=1; }
else echo "glTF fidelity skipped (run tools/fetch-fidelity.sh first)"; fi
timeout 600 node test/text.test.mjs | tail -1 | grep -q PASS && echo "text outlines test PASS" || { echo "FAILED: text outlines test"; fail=1; }
timeout 600 node test/quality.test.mjs | tail -1 | grep -q PASS && echo "graphics quality test PASS" || { echo "FAILED: graphics quality test"; fail=1; }
timeout 600 node test/bodygen.test.mjs | tail -1 | grep -q PASS && echo "generated bodies test PASS" || { echo "FAILED: generated bodies test"; fail=1; }
timeout 600 node test/pathfinding.test.mjs | tail -1 | grep -q PASS && echo "pathfinding test PASS" || { echo "FAILED: pathfinding test"; fail=1; }
timeout 600 node test/gamepad.test.mjs | tail -1 | grep -q PASS && echo "gamepad test PASS" || { echo "FAILED: gamepad test"; fail=1; }
timeout 600 node test/constraintdraw.test.mjs | tail -1 | grep -q PASS && echo "drawn constraints test PASS" || { echo "FAILED: drawn constraints test"; fail=1; }
timeout 600 node test/events.test.mjs | tail -1 | grep -q PASS && echo "events and remotes test PASS" || { echo "FAILED: events and remotes test"; fail=1; }
timeout 600 node test/tags.test.mjs | tail -1 | grep -q PASS && echo "attributes, tags, Debris and Teams test PASS" || { echo "FAILED: attributes, tags, Debris and Teams test"; fail=1; }
timeout 600 node test/sound.test.mjs | tail -1 | grep -q PASS && echo "sound clock test PASS" || { echo "FAILED: sound clock test"; fail=1; }
timeout 600 node test/audioapi.test.mjs | tail -1 | grep -q PASS && echo "audio api test PASS" || { echo "FAILED: audio api test"; fail=1; }
timeout 600 node test/apibatch.test.mjs | tail -1 | grep -q PASS && echo "HttpService, values, BindToRenderStep, Model box test PASS" || { echo "FAILED: HttpService, values, BindToRenderStep, Model box test"; fail=1; }
timeout 600 node test/platform.test.mjs | tail -1 | grep -q PASS && echo "platform services test PASS" || { echo "FAILED: platform services test"; fail=1; }
timeout 600 node test/platform2.test.mjs | tail -1 | grep -q PASS && echo "platform services 2 test PASS" || { echo "FAILED: platform services 2 test"; fail=1; }
timeout 600 node test/bodyparts.test.mjs | tail -1 | grep -q PASS && echo "ReplaceBodyPartR15 test PASS" || { echo "FAILED: ReplaceBodyPartR15 test"; fail=1; }
timeout 600 node test/contentprovider.test.mjs | tail -1 | grep -q PASS && echo "ContentProvider test PASS" || { echo "FAILED: ContentProvider test"; fail=1; }
timeout 600 node test/guinotifications.test.mjs | tail -1 | grep -q PASS && echo "GuiService notifications test PASS" || { echo "FAILED: GuiService notifications test"; fail=1; }
timeout 600 node test/inputactions.test.mjs | tail -1 | grep -q PASS && echo "Input Action System test PASS" || { echo "FAILED: Input Action System test"; fail=1; }
timeout 600 node test/handles.test.mjs | tail -1 | grep -q PASS && echo "Axes, Faces and Handles test PASS" || { echo "FAILED: Axes, Faces and Handles test"; fail=1; }
timeout 600 node test/encoding.test.mjs | tail -1 | grep -q PASS && echo "EncodingService test PASS" || { echo "FAILED: EncodingService test"; fail=1; }
timeout 600 node test/curves.test.mjs | tail -1 | grep -q PASS && echo "animation curves test PASS" || { echo "FAILED: animation curves test"; fail=1; }
timeout 600 node test/haptics.test.mjs | tail -1 | grep -q PASS && echo "HapticEffect test PASS" || { echo "FAILED: HapticEffect test"; fail=1; }
timeout 600 node test/services20.test.mjs | tail -1 | grep -q PASS && echo "capture, notification and camera services test PASS" || { echo "FAILED: capture, notification and camera services test"; fail=1; }
timeout 600 node test/services22.test.mjs | tail -1 | grep -q PASS && echo "batch 22 services test PASS" || { echo "FAILED: batch 22 services test"; fail=1; }
timeout 600 node test/controllers.test.mjs | tail -1 | grep -q PASS && echo "controllers test PASS" || { echo "FAILED: controllers test"; fail=1; }
timeout 600 node test/services23.test.mjs | tail -1 | grep -q PASS && echo "batch 23 services test PASS" || { echo "FAILED: batch 23 services test"; fail=1; }
timeout 600 node test/animconstraint.test.mjs | tail -1 | grep -q PASS && echo "AnimationConstraint test PASS" || { echo "FAILED: AnimationConstraint test"; fail=1; }
timeout 600 node test/cornerwedge.test.mjs | tail -1 | grep -q PASS && echo "CornerWedgePart test PASS" || { echo "FAILED: CornerWedgePart test"; fail=1; }
timeout 600 node test/inputactionlabel.test.mjs | tail -1 | grep -q PASS && echo "InputActionLabel test PASS" || { echo "FAILED: InputActionLabel test"; fail=1; }
timeout 600 node test/avatarrules.test.mjs | tail -1 | grep -q PASS && echo "AvatarRules test PASS" || { echo "FAILED: AvatarRules test"; fail=1; }
timeout 600 node test/usergamesettings.test.mjs | tail -1 | grep -q PASS && echo "UserGameSettings test PASS" || { echo "FAILED: UserGameSettings test"; fail=1; }
timeout 600 node test/require.test.mjs | tail -1 | grep -q PASS && echo "require test PASS" || { echo "FAILED: require test"; fail=1; }
timeout 600 node test/yields.test.mjs | tail -1 | grep -q PASS && echo "Yields test PASS" || { echo "FAILED: Yields test"; fail=1; }
timeout 600 node test/schedule.test.mjs | tail -1 | grep -q PASS && echo "Schedule test PASS" || { echo "FAILED: Schedule test"; fail=1; }
timeout 600 node test/deprecated.test.mjs | tail -1 | grep -q PASS && echo "Deprecated test PASS" || { echo "FAILED: Deprecated test"; fail=1; }
timeout 600 node test/rojo.test.mjs | tail -1 | grep -q PASS && echo "Rojo loader test PASS" || { echo "FAILED: Rojo loader test"; fail=1; }
timeout 300 node test/bones.test.mjs | tail -1 | grep -q PASS && echo "Bone, TouchTransmitter and the rest test PASS" || { echo "FAILED: Bone, TouchTransmitter and the rest test"; fail=1; }
timeout 600 node test/services27.test.mjs | tail -1 | grep -q PASS && echo "batch 27 services test PASS" || { echo "FAILED: batch 27 services test"; fail=1; }
timeout 600 node test/datatypes.test.mjs | tail -1 | grep -q PASS && echo "Random and DateTime test PASS" || { echo "FAILED: Random and DateTime test"; fail=1; }
timeout 600 node test/coremembers.test.mjs | tail -1 | grep -q PASS && echo "DataModel, Player, ReplicatedFirst, TextService members test PASS" || { echo "FAILED: DataModel, Player, ReplicatedFirst, TextService members test"; fail=1; }
timeout 600 node test/store.test.mjs | tail -1 | grep -q PASS && echo "editor Store panel test PASS" || { echo "FAILED: editor Store panel test"; fail=1; }
timeout 600 node test/chat.test.mjs | tail -1 | grep -q PASS && echo "chat test PASS" || { echo "FAILED: chat test"; fail=1; }
timeout 300 node test/classic.test.mjs | tail -1 | grep -q PASS && echo "classic classes (Motor, HopperBin, Skin, ...) test PASS" || { echo "FAILED: classic classes (Motor, HopperBin, Skin, ...) test"; fail=1; }
timeout 300 node test/particles2d.test.mjs | tail -1 | grep -q PASS && echo "ParticleEmitter2D test PASS" || { echo "FAILED: ParticleEmitter2D test"; fail=1; }
timeout 300 node test/animatedimage.test.mjs | tail -1 | grep -q PASS && echo "AnimationPlayer and AnimatedImage test PASS" || { echo "FAILED: AnimationPlayer and AnimatedImage test"; fail=1; }
timeout 300 node test/video.test.mjs | tail -1 | grep -q PASS && echo "VideoPlayer and VideoDisplay test PASS" || { echo "FAILED: VideoPlayer and VideoDisplay test"; fail=1; }
timeout 300 node test/descriptions.test.mjs | tail -1 | grep -q PASS && echo "AccessoryDescription, BodyPartDescription, MakeupDescription test PASS" || { echo "FAILED: AccessoryDescription, BodyPartDescription, MakeupDescription test"; fail=1; }
timeout 300 node test/ownbody.test.mjs | tail -1 | grep -q PASS && echo "rigs with a body of their own test PASS" || { echo "FAILED: rigs with a body of their own test"; fail=1; }
timeout 300 node test/serialize.test.mjs | tail -1 | grep -q PASS && echo "SerializationService test PASS" || { echo "FAILED: SerializationService test"; fail=1; }
timeout 300 node test/testservice.test.mjs | tail -1 | grep -q PASS && echo "TestService test runner test PASS" || { echo "FAILED: TestService test runner test"; fail=1; }
timeout 300 node test/instancehandle.test.mjs | tail -1 | grep -q PASS && echo "InstanceHandle test PASS" || { echo "FAILED: InstanceHandle test"; fail=1; }
timeout 300 node test/usertype.test.mjs | tail -1 | grep -q PASS && echo "User and datatype aliases test PASS" || { echo "FAILED: User and datatype aliases test"; fail=1; }
timeout 600 node test/services.test.mjs | tail -1 | grep -q PASS && echo "services (MemoryStore, ScriptContext, ...) test PASS" || { echo "FAILED: services test"; fail=1; }
timeout 600 node test/materialvariant.test.mjs | tail -1 | grep -q PASS && echo "MaterialVariant test PASS" || { echo "FAILED: MaterialVariant test"; fail=1; }
timeout 600 node test/scriptlife.test.mjs | tail -1 | grep -q PASS && echo "script lifecycle (Disabled, RunContext, stopping) test PASS" || { echo "FAILED: script lifecycle test"; fail=1; }
timeout 600 node test/newclasses.test.mjs | tail -1 | grep -q PASS && echo "missing classes (AnimationController, RigidConstraint, options) test PASS" || { echo "FAILED: missing classes test"; fail=1; }
timeout 600 node test/overlap.test.mjs | tail -1 | grep -q PASS && echo "overlap geometry test PASS" || { echo "FAILED: overlap geometry test"; fail=1; }
timeout 600 node test/queries.test.mjs | tail -1 | grep -q PASS && echo "spatial queries test PASS" || { echo "FAILED: spatial queries test"; fail=1; }
timeout 600 node test/datastore.test.mjs | tail -1 | grep -q PASS && echo "data stores test PASS" || { echo "FAILED: data stores test"; fail=1; }
timeout 600 node test/selector.test.mjs | tail -1 | grep -q PASS && echo "selector test PASS" || { echo "FAILED: selector test"; fail=1; }
timeout 600 node test/collections.test.mjs | tail -1 | grep -q PASS && echo "collections test PASS" || { echo "FAILED: collections test"; fail=1; }
timeout 600 node test/uistyles.test.mjs | tail -1 | grep -q PASS && echo "UI styling test PASS" || { echo "FAILED: UI styling test"; fail=1; }
timeout 600 node test/editable.test.mjs | tail -1 | grep -q PASS && echo "editable test PASS" || { echo "FAILED: editable test"; fail=1; }
timeout 600 node test/explosion.test.mjs | tail -1 | grep -q PASS && echo "explosion test PASS" || { echo "FAILED: explosion test"; fail=1; }
timeout 600 node test/assembly.test.mjs | tail -1 | grep -q PASS && echo "joints and assemblies test PASS" || { echo "FAILED: joints and assemblies test"; fail=1; }
timeout 600 node test/library.test.mjs | tail -1 | grep -q PASS && echo "toolbox catalog test PASS" || { echo "FAILED: toolbox catalog test"; fail=1; }
timeout 600 node test/luau.test.mjs | tail -1 | grep -q PASS && echo "luau test PASS" || { echo "FAILED: luau test"; fail=1; }
timeout 600 node test/tween.test.mjs | tail -1 | grep -q PASS && echo "tween test PASS" || { echo "FAILED: tween test"; fail=1; }
timeout 600 node test/raycast.test.mjs | tail -1 | grep -q PASS && echo "raycast test PASS" || { echo "FAILED: raycast test"; fail=1; }
timeout 600 node test/camera.test.mjs | tail -1 | grep -q PASS && echo "camera test PASS" || { echo "FAILED: camera test"; fail=1; }
timeout 600 node test/editor-commands.test.mjs | tail -1 | grep -q PASS && echo "editor commands test PASS" || { echo "FAILED: editor commands test"; fail=1; }
timeout 600 node test/animation.test.mjs | tail -1 | grep -q PASS && echo "animation test PASS" || { echo "FAILED: animation test"; fail=1; }
timeout 600 node test/terrain.test.mjs | tail -1 | grep -q PASS && echo "terrain test PASS" || { echo "FAILED: terrain test"; fail=1; }
timeout 600 node test/terrainvoxels.test.mjs | tail -1 | grep -q PASSED && echo "terrain voxels test PASS" || { echo "FAILED: terrain voxels test"; fail=1; }
timeout 600 node test/placefile.test.mjs | tail -1 | grep -q PASS && echo "place file test PASS" || { echo "FAILED: place file test"; fail=1; }
vt=$(timeout 900 npx vitest run web/modeling/kernel test/modeling.test.mjs test/csg.test.mjs test/geometry.test.mjs 2>&1); echo "$vt" | grep -q "Tests .*passed" && ! echo "$vt" | grep -q "failed" && echo "modeling tests PASS ($(echo "$vt" | grep -o "Tests .*passed[^)]*"))" || { echo "FAILED: modeling tests"; fail=1; }
timeout 600 node test/paint.test.mjs | tail -1 | grep -q PASS && echo "brush engine test PASS" || { echo "FAILED: brush engine test"; fail=1; }
timeout 600 node test/vector.test.mjs | tail -1 | grep -q PASS && echo "vector geometry test PASS" || { echo "FAILED: vector geometry test"; fail=1; }
timeout 600 node test/vector-ops.test.mjs | tail -1 | grep -q PASS && echo "vector booleans/gradients/trace test PASS" || { echo "FAILED: vector booleans/gradients/trace test"; fail=1; }
timeout 600 node test/resample.test.mjs | tail -1 | grep -q PASS && echo "resample test PASS" || { echo "FAILED: resample test"; fail=1; }
timeout 600 node test/selection.test.mjs | tail -1 | grep -q PASS && echo "selection test PASS" || { echo "FAILED: selection test"; fail=1; }
timeout 600 node test/layerfile.test.mjs | tail -1 | grep -q PASS && echo "layer file test PASS" || { echo "FAILED: layer file test"; fail=1; }
timeout 600 node test/develop.test.mjs | tail -1 | grep -q PASS && echo "develop test PASS" || { echo "FAILED: develop test"; fail=1; }
timeout 600 node test/sequences.test.mjs | tail -1 | grep -q PASS && echo "particle datatypes test PASS" || { echo "FAILED: particle datatypes test"; fail=1; }
timeout 600 node test/completions.test.mjs | tail -1 | grep -q PASS && echo "completions test PASS" || { echo "FAILED: completions test"; fail=1; }
timeout 600 node test/luaucheck.test.mjs | tail -1 | grep -q PASS && echo "script checker test PASS" || { echo "FAILED: script checker test"; fail=1; }
timeout 600 node test/charmaker.test.mjs | tail -1 | grep -q PASS && echo "character maker test PASS" || { echo "FAILED: character maker test"; fail=1; }
timeout 600 node test/rigmesh.test.mjs | tail -1 | grep -q PASS && echo "rigmesh test PASS" || { echo "FAILED: rigmesh test"; fail=1; }
timeout 600 node test/maker.test.mjs | tail -1 | grep -q PASS && echo "character maker page test PASS" || { echo "FAILED: character maker page test"; fail=1; }
[ $fail -eq 0 ] && echo "ALL PASSED" || echo "SOME FAILED"
exit $fail
