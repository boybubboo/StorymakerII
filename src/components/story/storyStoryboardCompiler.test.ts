import assert from 'node:assert/strict';
import test from 'node:test';
import type { StorySceneState, StoryStoryboardShot } from '../../types/maker';
import { evaluateItemTransformAtTime } from './storyHelpers';
import {
  bakeSingleStoryboardShotToScene,
  compileStoryboardStateMachine,
} from './storyStoryboardCompiler';
import { buildHeuristicStoryboard } from './storyStoryboarder';
import type { TargetPropBounds } from './storyPinPathPlanner';

function makeTestScene(): { scene: StorySceneState; logBounds: TargetPropBounds } {
  // Nigel starts ~3m (10ft) behind the log, which is in front-right at [1.5, 0, 1.5]
  const logBounds: TargetPropBounds = {
    min: [0.3, 0, 1.15],
    max: [2.7, 0.48, 1.85],
    center: [1.5, 0.24, 1.5],
    size: [2.4, 0.48, 0.7],
  };

  const scene: StorySceneState = {
    version: 1,
    duration: 12,
    activeCameraId: 'cam_main',
    cameras: [
      {
        id: 'cam_main',
        name: 'Main Camera',
        position: [4, 2.5, 5],
        target: [0, 1, 0],
        fov: 45,
      },
    ],
    cameraCues: [],
    lights: [],
    items: [
      {
        id: 'char_nigel',
        name: 'Nigel',
        kind: 'character',
        visible: true,
        position: [0.5, 0, -1.6],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        animSlot: 'idle',
        animSpeed: 1,
        keyframes: [],
        motionChain: [],
      },
      {
        id: 'prop_log',
        name: 'Fallen Log',
        kind: 'object',
        visible: true,
        position: [1.5, 0, 1.5],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        animSlot: 'idle',
        animSpeed: 1,
        keyframes: [],
      },
    ],
  } as unknown as StorySceneState;

  return { scene, logBounds };
}

test('compiles sit -> stay seated -> stand up & walk behind -> crouch -> walk back & sit with zero sliding and obstacle detours', () => {
  const { scene, logBounds } = makeTestScene();

  const shots: StoryStoryboardShot[] = [
    {
      id: 's1',
      title: 'Shot 1 · Sit on log',
      beatSummary: 'Nigel walks to the fallen log and sits down on it.',
      durationSec: 4.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'onTop',
      propOffset: [0, 0, 0],
      motionPresetId: 'mot_sit',
      motionSpeed: 1.0,
      expressionId: 'neutral',
      cameraFraming: 'medium',
      cameraSide: 'threeQuarter',
      cameraFollow: false,
    },
    {
      id: 's2',
      title: 'Shot 2 · Seated idle',
      beatSummary: 'He stays seated on the log looking around calmly.',
      durationSec: 3.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'onTop',
      propOffset: [0, 0, 0],
      motionPresetId: 'mot_sit',
      motionSpeed: 1.0,
      expressionId: 'confused',
      cameraFraming: 'medium',
      cameraSide: 'threeQuarter',
      cameraFollow: false,
    },
    {
      id: 's3',
      title: 'Shot 3 · Get up and walk behind log',
      beatSummary: 'Nigel gets up and walks around to the back of the log.',
      durationSec: 4.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'behind',
      propOffset: [0, 0, 0],
      motionPresetId: 'mot_walk',
      motionSpeed: 1.0,
      expressionId: 'neutral',
      cameraFraming: 'wide',
      cameraSide: 'threeQuarter',
      cameraFollow: false,
    },
    {
      id: 's4',
      title: 'Shot 4 · Crouch behind log',
      beatSummary: 'He crouches down behind the log to inspect it closely.',
      durationSec: 3.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'behind',
      propOffset: [0, 0, 0],
      motionPresetId: 'mot_idle',
      motionSpeed: 1.0,
      expressionId: 'confused',
      cameraFraming: 'closeup',
      cameraSide: 'threeQuarter',
      cameraFollow: false,
    },
    {
      id: 's5',
      title: 'Shot 5 · Walk back and sit down',
      beatSummary: 'He gets back up, walks back to the front of the log, and sits down.',
      durationSec: 4.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'onTop',
      propOffset: [0, 0, 0],
      motionPresetId: 'mot_sit',
      motionSpeed: 1.0,
      expressionId: 'happy',
      cameraFraming: 'medium',
      cameraSide: 'threeQuarter',
      cameraFollow: false,
    },
  ];

  const { nextScene } = compileStoryboardStateMachine(shots, scene, {
    measureItemBounds: (id) => (id === 'prop_log' ? logBounds : null),
    sampleGroundY: () => 0,
  });

  const nigel = nextScene.items.find((i) => i.id === 'char_nigel')!;
  assert.ok(nigel, 'Nigel should exist');
  assert.equal(nextScene.duration, 18);

  const chain = nigel.motionChain ?? [];
  assert.ok(chain.length >= 5, 'Should emit explicit transition steps (sit, sit, stand-off, walk, crouch/idle, walk, sit)');

  // Shot 1 Starting-Stage Rule: Nigel begins ALREADY seated on the log at t=0 (no floating or walk-in!)
  const s1Start = evaluateItemTransformAtTime(nigel, 0);
  assert.ok(s1Start.position[1] > 0.3, `Shot 1 must start already seated on log at t=0, got y=${s1Start.position[1]}`);
  assert.ok(
    Math.hypot(s1Start.position[0] - logBounds.center[0], s1Start.position[2] - logBounds.center[2]) < 0.25,
    'Shot 1 must start already centered on the log at t=0'
  );

  // All locomotion steps must have autoTravel: false so spline keyframes control XZ without sliding
  for (const step of chain) {
    if (step.slot === 'walk' || step.slot === 'run') {
      assert.equal(step.autoTravel, false, `Locomotion step ${step.id} must have autoTravel: false`);
    }
  }

  // Shot 2 (t = 4s..7s => norm 4/18..7/18) is seated idle: position must be locked on top of the log with zero sliding!
  const s2Start = evaluateItemTransformAtTime(nigel, 4.2 / 18);
  const s2Mid = evaluateItemTransformAtTime(nigel, 5.5 / 18);
  const s2End = evaluateItemTransformAtTime(nigel, 6.8 / 18);
  assert.ok(s2Mid.position[1] > 0.3, `Expected seated Y on top of log (> 0.3), got ${s2Mid.position[1]}`);
  assert.ok(
    Math.hypot(s2End.position[0] - s2Start.position[0], s2End.position[2] - s2Start.position[2]) < 0.01,
    'Character must NOT slide while seated in Shot 2'
  );

  // Shot 3 (t = 7s..11s): must include a step-off idle transition AND a walk step to behind the log
  const s3StartPos = evaluateItemTransformAtTime(nigel, 7.05 / 18).position;
  const s3EndPos = evaluateItemTransformAtTime(nigel, 10.95 / 18).position;
  assert.ok(s3StartPos[1] > 0.3, 'Starts Shot 3 seated on log');
  assert.ok(s3EndPos[1] < 0.05, `Ends Shot 3 standing on ground behind log, got y=${s3EndPos[1]}`);
  assert.ok(s3EndPos[2] < logBounds.min[2], `Ends Shot 3 behind the log (z < ${logBounds.min[2]}), got z=${s3EndPos[2]}`);

  // Shot 4 (t = 11s..14s): emits crouch puppetPose keyframe
  const hasCrouchPose = (nigel.keyframes ?? []).some(
    (k) => k.kind === 'pose' && (k.puppetPose?.hips?.offsetY ?? 0) < -0.15
  );
  assert.ok(hasCrouchPose, 'Shot 4 should emit a crouch puppet pose keyframe');

  // Shot 5 (t = 14s..18s): returns to sit on top of the log at exact seat contact
  const s5End = evaluateItemTransformAtTime(nigel, 17.9 / 18);
  assert.ok(s5End.position[1] > 0.3, `Expected final seated Y on log (> 0.3), got ${s5End.position[1]}`);
  assert.ok(
    Math.hypot(s5End.position[0] - logBounds.center[0], s5End.position[2] - logBounds.center[2]) < 0.25,
    'Final seated position must be centered on the log'
  );

  // Stage-space cameras: steady tripod (followItemId: null) and deduplicated when framing/side match
  const sbCams = nextScene.cameras.filter((c) => c.id.startsWith('cam_sb_'));
  assert.equal(sbCams.length, 3, 'Should deduplicate identical (medium/threeQuarter) cameras into 3 unique stage cameras');
  for (const c of sbCams) {
    assert.equal(c.followItemId, null, 'Stage cameras should not spin with body-yaw follow');
    assert.equal(c.lookAtItemId, 'char_nigel', 'Stage cameras should stay focused on Nigel');
  }
});

test('supports backward walk, custom walkGait + step-over boost, Stand-Sit blend, and per-shot micro-keys', () => {
  const { scene, logBounds } = makeTestScene();
  const shots: StoryStoryboardShot[] = [
    {
      id: 's_micro',
      title: 'Shot 1 · Back up with over-shoulder glance',
      beatSummary: 'Nigel walks backward toward the log while glancing over his right shoulder.',
      durationSec: 4.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'front',
      propOffset: [0, 0, 0],
      motionPresetId: 'mot_walk',
      walkDirection: 'backward',
      walkGait: { stepLength: 0.85, bob: 0.6, posture: -0.4, kneeLift: 1.2 },
      stepOverLeft: 0.5,
      stepOverRight: 0,
      autoSyncWalkPace: true,
      sitBlendStart: 0,
      sitBlendEnd: 0.6,
      shotKeys: [
        { id: 'k1', t: 0.25, headTurnLRDeg: 45, sitBlend: 0 },
        { id: 'k2', t: 0.85, headTurnLRDeg: 0, sitBlend: 0.6 },
      ],
      motionSpeed: 1.0,
      expressionId: 'neutral',
      cameraFraming: 'medium',
      cameraSide: 'threeQuarter',
      cameraFollow: false,
    },
  ];

  const { nextScene } = compileStoryboardStateMachine(shots, scene, {
    measureItemBounds: (id) => (id === 'prop_log' ? logBounds : null),
    sampleGroundY: () => 0,
  });

  const nigel = nextScene.items.find((i) => i.id === 'char_nigel')!;
  const walkStep = (nigel.motionChain ?? []).find((s) => s.slot === 'walk');
  assert.ok(walkStep, 'Should emit walk step');
  assert.equal(walkStep.autoTravel, false);
  assert.ok((walkStep.walkGait?.kneeLift ?? 0) > 1.4, 'Step-over lift should boost kneeLift');
  assert.equal(walkStep.walkGait?.posture, -0.4, 'Custom slump posture should be preserved');

  const headLayer = (nigel.animationLayers ?? []).find((l) => l.id === 'layer_head_puppet');
  assert.ok(headLayer && headLayer.keyframes.length >= 2, 'Per-shot micro-keys should emit head keyframes');
  assert.equal(headLayer.keyframes[0].faceHeadPose?.turnLRDeg, 45);
});

test('compiles multi-capsule wide shot (walk forward -> walk backward + glance -> sit) and non-destructive single-shot bake', () => {
  const { scene, logBounds } = makeTestScene();
  const shots: StoryStoryboardShot[] = [
    {
      id: 'shot_wide',
      title: 'Shot 1 · Wide Continuous',
      beatSummary: 'Walks to log, backs up looking over shoulder, sits down',
      durationSec: 6.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'front',
      motionPresetId: 'mot_walk',
      motionSpeed: 1.0,
      expressionId: 'neutral',
      cameraId: 'cam_main',
      cameraMode: 'autoFollow',
      cameraFraming: 'wide',
      cameraSide: 'threeQuarter',
      cameraFollow: true,
      actions: [
        {
          id: 'cap_1',
          motionPresetId: 'mot_walk',
          durationSec: 2.5,
          speed: 1.0,
          walkDirection: 'forward',
          autoSyncWalkPace: true,
        },
        {
          id: 'cap_2',
          motionPresetId: 'mot_walk',
          durationSec: 1.5,
          speed: 0.85,
          walkDirection: 'backward',
          headTurnLRDeg: 42,
          autoSyncWalkPace: true,
        },
        {
          id: 'cap_3',
          motionPresetId: 'mot_sit',
          durationSec: 2.0,
          speed: 1.0,
          sitBlendStart: 0,
          sitBlendEnd: 1,
        },
      ],
    },
    {
      id: 'shot_2',
      title: 'Shot 2 · Hold',
      beatSummary: 'Stays seated',
      durationSec: 2.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'onTop',
      motionPresetId: 'mot_sit',
      motionSpeed: 1.0,
      expressionId: 'happy',
      cameraFraming: 'closeup',
      cameraSide: 'front',
      cameraFollow: false,
    },
  ];

  const { nextScene, shotStartNorm, shotEndNorm } = bakeSingleStoryboardShotToScene(
    'shot_wide',
    shots,
    scene,
    {
      measureItemBounds: (id) => (id === 'prop_log' ? logBounds : null),
      sampleGroundY: () => 0,
    }
  );

  assert.equal(shotStartNorm, 0);
  assert.equal(shotEndNorm, 0.75);
  const nigel = nextScene.items.find((i) => i.id === 'char_nigel')!;
  const chain = nigel.motionChain ?? [];
  assert.equal(chain.length, 3, 'Should splice exactly the 3 capsules of Shot 1');
  assert.equal(chain[0].slot, 'walk');
  assert.equal(chain[1].slot, 'walk');
  assert.equal(chain[2].slot, 'sit');

  // Assigned camera 'cam_main' should have autoFollow enabled in world space
  const mainCam = nextScene.cameras.find((c) => c.id === 'cam_main')!;
  assert.equal(mainCam.followItemId, 'char_nigel');
  assert.ok(Array.isArray(mainCam.followOffset), 'Auto-follow camera should have world-space followOffset');
});

test('script breakdown preserves seated continuity and distinguishes standing up in place from walking', () => {
  const { scene } = makeTestScene();
  const script = [
    'nigel is sitting on a log looking around when he hears something that grabs his attention.',
    'where is the sound coming from?',
    'he looks left and right and make a curious and confused face.',
    "then he gets up and as he's standing up he tries to pinpoint where the sound is coming from.",
    'he thinks he knows as he stick his pointed finger in the air.',
  ].join(' ');

  const shots = buildHeuristicStoryboard(script, scene);
  assert.equal(shots.length, 5);
  assert.equal(shots[0].motionPresetId, 'mot_sit', 'Shot 1: sitting on log');
  assert.equal(shots[1].motionPresetId, 'mot_sit', 'Shot 2: stays seated during "where is the sound coming from?"');
  assert.equal(shots[2].motionPresetId, 'mot_sit', 'Shot 3: stays seated while looking left and right');
  assert.equal(shots[3].motionPresetId, 'mot_idle', 'Shot 4: gets up / stands up in place -> Balanced Idle, NOT walk');
  assert.equal(shots[3].sitBlendStart, 1, 'Shot 4: smooth Stand-Up blend starts seated');
  assert.equal(shots[3].sitBlendEnd, 0, 'Shot 4: smooth Stand-Up blend ends standing');
  assert.equal(shots[4].motionPresetId, 'mot_idle', 'Shot 5: thinking while standing -> Balanced Idle, NOT walk');
});

test('directs natural 4-shot script: distance walk -> MCU wave -> medium follow sit on log -> closeup turn-to-camera smile', () => {
  const { scene, logBounds } = makeTestScene();
  const script =
    'a character is in the distance and walks towards the camera about 20 steps and we stay on him wide. ' +
    'we cut to a head and shoulders as he stops and waves to us for a few seconds. ' +
    'then he sits down on a log nearby as we follow him with a medium shot. ' +
    'finally we get a last close up as he turns to camera and smiles.';

  const shots = buildHeuristicStoryboard(script, scene);
  assert.equal(shots.length, 4);

  // Shot 1: distant start, walks toward camera ~20 steps, stays wide
  assert.equal(shots[0].motionPresetId, 'mot_walk');
  assert.equal(shots[0].cameraFraming, 'wide');
  assert.equal(shots[0].startInDistance, true);
  assert.equal(shots[0].travelMode, 'towardCamera');
  assert.equal(shots[0].distanceSteps, 20);

  // Shot 2: explicit MCU (head and shoulders), stop & wave, a few seconds
  assert.equal(shots[1].motionPresetId, 'mot_wave');
  assert.equal(shots[1].cameraFraming, 'mcu');
  assert.equal(shots[1].durationSec, 3.0);

  // Shot 3: sits on log with medium FOLLOW camera (not wiped to false!)
  assert.equal(shots[2].motionPresetId, 'mot_sit');
  assert.equal(shots[2].targetPropId, 'prop_log');
  assert.equal(shots[2].cameraFraming, 'medium');
  assert.equal(shots[2].cameraMove, 'follow');
  assert.equal(shots[2].cameraFollow, true);

  // Shot 4: explicit closeup, stays seated, turns to camera and smiles
  assert.equal(shots[3].motionPresetId, 'mot_sit');
  assert.equal(shots[3].cameraFraming, 'closeup');
  assert.equal(shots[3].expressionId, 'happy');
  assert.equal(shots[3].turnToLook, true);

  // Compile and verify real travel distance, follow camera, and keyframed Cam & Look cues
  const { nextScene } = compileStoryboardStateMachine(shots, scene, {
    measureItemBounds: (id) => (id === 'prop_log' ? logBounds : null),
    sampleGroundY: () => 0,
  });

  const nigel = nextScene.items.find((i) => i.id === 'char_nigel')!;
  const p0 = evaluateItemTransformAtTime(nigel, 0).position;
  const p1 = evaluateItemTransformAtTime(nigel, (shots[0].durationSec - 0.1) / nextScene.duration).position;
  const walkedDist = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
  assert.ok(walkedDist > 4.0, `Shot 1 should physically walk several meters toward camera, got ${walkedDist.toFixed(2)}m`);

  const followCam = nextScene.cameras.find((c) => c.followItemId === 'char_nigel');
  assert.ok(followCam, 'Shot 3 should compile a camera with followItemId enabled');

  const cues = nextScene.cameraLookCues ?? [];
  assert.ok(cues.length >= 4, 'Should emit camera cues for each shot cut');
  assert.ok(
    cues.every((c) => Array.isArray(c.position) && Array.isArray(c.target) && typeof c.fov === 'number'),
    'Compiled camera cues should carry keyframed position/target/fov data'
  );
  const headLayer = (nigel.animationLayers ?? []).find((l) => l.id === 'layer_head_puppet');
  assert.ok(headLayer && headLayer.keyframes.length >= 1, 'Shot 4 turn-to-camera should emit head-turn keyframe');
});

test('selects and compiles distinct extra Mixamo walk variants (Happy Walk vs Sad Walk) onto motionChain', () => {
  const { scene, logBounds } = makeTestScene();
  const extraLibrary = [
    {
      id: 'mixamo_happy_walk',
      name: 'Happy Walk',
      slot: 'walk' as const,
      duration: 1.15,
      loop: true,
      easing: 'linear' as const,
      keyframes: [{ id: 'hw_kf0', time: 0, bones: {} }],
      updatedAt: '2026-01-01T00:00:00.000Z',
      sourceType: 'mixamo' as const,
    },
    {
      id: 'mixamo_sad_walk',
      name: 'Sad Walk',
      slot: 'walk' as const,
      duration: 1.55,
      loop: true,
      easing: 'linear' as const,
      keyframes: [{ id: 'sw_kf0', time: 0, bones: {} }],
      updatedAt: '2026-01-01T00:00:00.000Z',
      sourceType: 'mixamo' as const,
    },
  ];

  const script = [
    'Nigel walks happily forward towards camera 8 steps.',
    'Nigel walks away slowly looking sad and defeated 8 steps.',
  ].join('\n');

  const shots = buildHeuristicStoryboard(script, scene, {}, extraLibrary);
  assert.equal(shots.length, 2);
  assert.equal(shots[0].customMotionPresetId, 'mixamo_happy_walk');
  assert.equal(shots[1].customMotionPresetId, 'mixamo_sad_walk');

  const { nextScene } = compileStoryboardStateMachine(shots, scene, {
    measureItemBounds: (id) => (id === 'prop_log' ? logBounds : null),
    sampleGroundY: () => 0,
    customMotionLibrary: extraLibrary,
  });

  const nigel = nextScene.items.find((i) => i.id === 'char_nigel')!;
  const walkSteps = (nigel.motionChain ?? []).filter((s) => s.slot === 'walk');
  assert.ok(walkSteps.some((s) => s.presetId === 'mixamo_happy_walk' && s.label === 'Happy Walk'));
  assert.ok(walkSteps.some((s) => s.presetId === 'mixamo_sad_walk' && s.label === 'Sad Walk'));
});

test('storyboarder skips archived clips and prefers starred go-to takes on equal matches', () => {
  const { scene } = makeTestScene();
  const extraLibrary = [
    {
      id: 'mixamo_sad_archived',
      name: 'Sad Walk',
      slot: 'walk' as const,
      duration: 1.5,
      loop: true,
      easing: 'linear' as const,
      keyframes: [{ id: 'sa_kf0', time: 0, bones: {} }],
      updatedAt: '2026-01-01T00:00:00.000Z',
      sourceType: 'mixamo' as const,
      isArchived: true,
    },
    {
      id: 'mixamo_happy_plain',
      name: 'Happy Walk',
      slot: 'walk' as const,
      duration: 1.2,
      loop: true,
      easing: 'linear' as const,
      keyframes: [{ id: 'hp_kf0', time: 0, bones: {} }],
      updatedAt: '2026-01-01T00:00:00.000Z',
      sourceType: 'mixamo' as const,
    },
    {
      id: 'mixamo_happy_star',
      name: 'Happy Walk',
      slot: 'walk' as const,
      duration: 1.2,
      loop: true,
      easing: 'linear' as const,
      keyframes: [{ id: 'hs_kf0', time: 0, bones: {} }],
      updatedAt: '2026-01-01T00:00:00.000Z',
      sourceType: 'mixamo' as const,
      isFavorite: true,
    },
  ];

  const script = [
    'Nigel walks happily forward towards camera 6 steps.',
    'Nigel walks away slowly looking sad and defeated 6 steps.',
  ].join('\n');

  const shots = buildHeuristicStoryboard(script, scene, {}, extraLibrary);
  assert.equal(shots.length, 2);
  assert.equal(shots[0].customMotionPresetId, 'mixamo_happy_star');
  assert.notEqual(shots[1].customMotionPresetId, 'mixamo_sad_archived');
});


