import type { ToolHelpEntry } from '../ui/ToolHoverHelpCard';

export type StoryHelpId =
  // Top Toolbar
  | 'undo'
  | 'redo'
  | 'selectTool'
  | 'moveTool'
  | 'rotateTool'
  | 'scaleTool'
  | 'viewFront'
  | 'viewBack'
  | 'viewTop'
  | 'viewLeft'
  | 'viewRight'
  | 'viewHead'
  | 'viewLock'
  | 'focusSelected'
  | 'addCamera'
  | 'cameraSwitcher'
  | 'worldBridge'
  | 'hideWorld'
  | 'characterBridge'
  | 'toggleGrid'
  | 'toggleCameraIcons'
  | 'toggleLightIcons'
  | 'zoomIn'
  | 'zoomOut'
  | 'panMode'
  | 'aiDirector'
  | 'renderPanel'
  | 'playShow'
  | 'showTips'
  // Left Dock Tabs
  | 'tabScene'
  | 'tabAssets'
  | 'tabAnimate'
  | 'tabLayers'
  | 'tabLook'
  | 'tabBoard'
  // Timeline Controls
  | 'tlTimelineTab'
  | 'tlCurvesTab'
  | 'tlPlay'
  | 'tlStop'
  | 'tlLoop'
  | 'tlPrevKey'
  | 'tlStepBack'
  | 'tlStepFwd'
  | 'tlNextKey'
  | 'tlUndo'
  | 'tlRedo'
  | 'tlAutoKey'
  | 'tlAddKey'
  | 'tlRecordMove'
  | 'tlCountdown'
  | 'tlSmooth'
  | 'tlTrackAll'
  | 'tlTrackFilter'
  | 'tlHideEmpty'
  | 'tlStretchSpeed'
  | 'tlStretchLoop'
  | 'tlStretchSize'
  | 'tlCut'
  | 'tlCopy'
  | 'tlPaste'
  | 'tlHoldPose'
  | 'tlLoopClip'
  | 'tlSplitClip'
  | 'tlDuplicateClip'
  | 'tlDeleteClip'
  | 'tlAddBeat'
  | 'tlFps'
  | 'tlDuration'
  | 'tlZoom'
  | 'tlFit'
  | 'tlCameraSelect'
  | 'tlCameraKey'
  | 'tlLookCue';

export const STORY_TOOL_HELP: Record<StoryHelpId, ToolHelpEntry> = {
  // Top Toolbar
  undo: {
    title: 'Undo',
    tag: 'History',
    shortcut: 'Ctrl+Z',
    summary: 'Reverses your last scene, pose, camera, lighting, or timeline change.',
    tip: 'Made a few edits? Tap Undo repeatedly to step cleanly back to an earlier take.',
    accent: 'sky',
  },
  redo: {
    title: 'Redo',
    tag: 'History',
    shortcut: 'Ctrl+Y',
    summary: 'Re-applies an edit you just undid so you can compare before and after.',
    tip: 'You can also press Ctrl+Shift+Z on your keyboard.',
    accent: 'sky',
  },
  selectTool: {
    title: 'Select Tool',
    tag: 'Stage Tool',
    summary:
      'Click any character, prop, light, or camera directly inside the 3D scene to inspect and edit it in the Modify panel.',
    tip: 'While Select is active, you can click cleanly without accidentally nudging objects out of place.',
    accent: 'gold',
  },
  moveTool: {
    title: 'Move Tool',
    tag: 'Stage Tool',
    summary:
      'Shows drag arrows on the selected item so you can slide characters, props, lights, or cameras smoothly around your set.',
    tip: 'Turn on Auto-Key in the timeline first if you want each move recorded as animation.',
    accent: 'gold',
  },
  rotateTool: {
    title: 'Rotate Tool',
    tag: 'Stage Tool',
    summary:
      'Shows rotation rings to turn characters, props, or lights to face exactly where the action happens.',
    tip: 'Great for aiming spotlights or turning a speaker toward the camera.',
    accent: 'gold',
  },
  scaleTool: {
    title: 'Scale Tool',
    tag: 'Stage Tool',
    summary:
      'Resizes the selected prop or character evenly (or along an axis) to fit your composition and framing.',
    tip: 'Use subtle scale tweaks on background props to add dramatic depth.',
    accent: 'gold',
  },
  viewFront: {
    title: 'Front View',
    tag: 'Camera Snap',
    shortcut: 'F',
    summary:
      'Snaps the viewport straight onto the front of your subject—ideal for checking posture, staging, and symmetrical poses.',
    tip: 'Pair with Lock View to prevent accidental spinning while clicking body parts.',
    accent: 'sky',
  },
  viewBack: {
    title: 'Back View',
    tag: 'Camera Snap',
    shortcut: 'B',
    summary:
      'Swings straight behind your subject so you can check back silhouettes, props, capes, or trailing hair chains.',
    tip: 'Helpful when positioning rim lights or checking how characters exit the frame.',
    accent: 'sky',
  },
  viewTop: {
    title: 'Top View',
    tag: 'Camera Snap',
    shortcut: 'T',
    summary:
      'Looks straight down over the stage like a floor plan so you can arrange spacing, blocking, and walk paths cleanly.',
    tip: 'Top View makes placing Red/Green Pin Path markers effortless.',
    accent: 'sky',
  },
  viewLeft: {
    title: 'Left Side View',
    tag: 'Camera Snap',
    shortcut: 'L',
    summary: 'Frames the left profile of your subject to verify stance balance, foot placement, and eye-line height.',
    tip: 'Use side views to confirm characters are planted firmly on seats or ground.',
    accent: 'sky',
  },
  viewRight: {
    title: 'Right Side View',
    tag: 'Camera Snap',
    shortcut: 'R',
    summary: 'Frames the right profile of your subject for clear side-angle posing and camera blocking.',
    tip: 'Compare Left and Right quickly to check dramatic silhouettes.',
    accent: 'sky',
  },
  viewHead: {
    title: 'Head Close-Up View',
    tag: 'Camera Snap',
    shortcut: 'H',
    summary:
      'Zooms neatly onto the active character’s face so you can sculpt expressions, calibrate lip-sync, and check blinks.',
    tip: 'Jumping to the Face tab automatically frames this close-up for you.',
    accent: 'sky',
  },
  viewLock: {
    title: 'Lock Viewport Camera',
    tag: 'Navigation',
    summary:
      'Freezes orbit, zoom, and pan so you can click limbs, drag gizmos, or tweak expressions without bumping the camera.',
    tip: 'Click again anytime to unlock smooth free orbiting.',
    accent: 'amber',
  },
  focusSelected: {
    title: 'Focus Selected',
    tag: 'Navigation',
    summary:
      'Re-centers the camera smoothly on whatever character, prop, or light you have selected (or stage center if nothing is selected).',
    tip: 'Handy whenever you lose track of a prop after zooming out.',
    accent: 'sky',
  },
  addCamera: {
    title: 'Add Story Camera',
    tag: 'Cinematography',
    summary:
      'Drops a brand-new camera at your current viewpoint so you can lock in a cinematic angle and cut between cameras on the timeline.',
    tip: 'Frame your shot in Studio Orbit first, then click Add Camera to save that exact shot.',
    accent: 'emerald',
  },
  cameraSwitcher: {
    title: 'Camera Switcher',
    tag: 'Cinematography',
    summary:
      'Switches the viewport between free Studio Orbit (for building) and any saved Story Camera (to preview the exact final lens).',
    tip: 'Always check Play Show through your favorite Story Camera before exporting.',
    accent: 'emerald',
  },
  worldBridge: {
    title: 'Shape Your Land (World Set)',
    tag: 'World Bridge',
    summary:
      'Opens your terrain world builder with your current Story cast and camera framing carried over so you can sculpt mountains, trees, and backdrops right around the scene.',
    tip: 'When you return to Story Mode, your updated landscape stays synced automatically.',
    accent: 'emerald',
  },
  hideWorld: {
    title: 'Hide World Stage',
    tag: 'Viewport Display',
    summary:
      'Temporarily hides the imported landscape so you can work on a clean studio backdrop while keeping your world safely saved.',
    tip: 'Click the green globe icon anytime to bring your world set right back.',
    accent: 'sky',
  },
  characterBridge: {
    title: 'Edit in Character Maker',
    tag: 'Character Link',
    summary:
      'Sends the selected Story character straight into Character Maker so you can sculpt body, face, hair, coat, or paint — then sync it right back.',
    tip: 'Your character stays linked, keeping Story position, keyframes, and animation clips intact whenever you save or sync back.',
    accent: 'gold',
  },
  toggleGrid: {
    title: 'Toggle Floor Grid',
    tag: 'Viewport Display',
    summary: 'Shows or hides the reference floor grid to help align props, distances, and walk directions.',
    tip: 'Hide it for a cleaner look when framing beauty shots or lighting tests.',
    accent: 'sky',
  },
  toggleCameraIcons: {
    title: 'Toggle Camera Icons',
    tag: 'Viewport Display',
    summary: 'Shows the 3D camera marker for your selected camera only (off by default) without affecting any camera views.',
    tip: 'Select a camera in the Scene tab when toggled on to reposition its 3D gizmo directly.',
    accent: 'sky',
  },
  toggleLightIcons: {
    title: 'Toggle Light Icons',
    tag: 'Viewport Display',
    summary: 'Hides floating light-bulb gizmos while keeping every light fully active and casting real illumination.',
    tip: 'Toggle off when judging shadows, mood, and final film look.',
    accent: 'sky',
  },
  zoomIn: {
    title: 'Zoom In',
    tag: 'Navigation',
    summary: 'Moves the camera closer to the center of your framing for finer staging and pose adjustments.',
    tip: 'You can also scroll your mouse wheel or trackpad anytime.',
    accent: 'sky',
  },
  zoomOut: {
    title: 'Zoom Out',
    tag: 'Navigation',
    summary: 'Pulls the camera farther back to see the full stage, cast spacing, and background elements.',
    tip: 'Combine with Top View (T) to survey wide outdoor sets.',
    accent: 'sky',
  },
  panMode: {
    title: 'Pan Camera',
    tag: 'Navigation',
    shortcut: 'Ctrl+Drag',
    summary: 'Lets left-click dragging slide the camera sideways or up/down instead of orbiting around the subject.',
    tip: 'Turn Pan off when you want left-click to rotate around the stage again.',
    accent: 'sky',
  },
  aiDirector: {
    title: 'Story Director AI',
    tag: 'Smart Assistant',
    summary:
      'Turns a short script, scene prompt, or stage direction into blocked character movement, expressions, dialogue timing, and camera cuts.',
    tip: 'Review and fine-tune every generated clip right on the timeline afterward.',
    accent: 'gold',
  },
  renderPanel: {
    title: 'Cinema Render Settings',
    tag: 'Final Look',
    summary:
      'Opens lighting polish, Ambient Occlusion, contact shadows, color grading, LUTs, still previews, and video/frame-sequence export.',
    tip: 'Keep heavy post effects off while animating for speed, then turn them on for final stills and renders.',
    accent: 'gold',
  },
  playShow: {
    title: 'Play Show (Fullscreen)',
    tag: 'Preview',
    shortcut: 'Esc exits',
    summary:
      'Hides every editor panel and plays your scene fullscreen so you can watch the timing, cameras, and performance like a finished film.',
    tip: 'Press Esc at any time to hop straight back into editing.',
    accent: 'emerald',
  },
  showTips: {
    title: 'Show / Hide Hover Tips',
    tag: 'Help Preference',
    summary:
      'Turns these large beginner-friendly hover cards on or off. Turn them off once you know the tools for a completely distraction-free viewport.',
    tip: 'Your preference is remembered automatically the next time you open Story Mode.',
    accent: 'gold',
  },

  // Left Dock Tabs
  tabScene: {
    title: 'Scene Outliner',
    tag: 'Left Panel',
    summary:
      'Lists everything on your stage—characters, props, lights, light shafts, cameras, saved sets, and story beats—with eye/lock toggles.',
    tip: 'Click any item name here to select it and open its full controls in the right Modify panel.',
    accent: 'sky',
  },
  tabAssets: {
    title: 'Assets Library',
    tag: 'Left Panel',
    summary:
      'Browse and drop characters, props, animations, backdrops, and sound clips into your scene. You can also import .glb, .character.zip, or audio files here.',
    tip: 'Drag or double-click an asset to place it on stage, or click it to preview first.',
    accent: 'emerald',
  },
  tabAnimate: {
    title: 'Animate Studio',
    tag: 'Left Panel',
    summary:
      'Your hub for body posing, facial expressions, voice & lip-sync studio, walk-path pinning, and spring-bone hair/tail physics.',
    tip: 'Start with a pose or motion clip, then layer facial acting and voice right on top.',
    accent: 'gold',
  },
  tabLayers: {
    title: 'Animation Layers',
    tag: 'Left Panel',
    summary:
      'Stack non-destructive animation edits like transparent sheets—add hand gestures, head nods, or breathing on a separate layer without erasing your base clip.',
    tip: 'Mute or dial down a layer’s weight anytime, or Merge Down when you love the blend.',
    accent: 'gold',
  },
  tabLook: {
    title: 'Look & Lighting',
    tag: 'Left Panel',
    summary:
      'Pick one-click mood presets, tweak sun angle and sky backdrop, adjust field of view (lens width), and frame shots fast.',
    tip: 'Try switching presets to discover dramatic golden-hour, overcast, or stage moods in one click.',
    accent: 'amber',
  },
  tabBoard: {
    title: 'Storyboard Mode',
    tag: 'Left Panel',
    summary:
      'Plan your scene shot by shot with script notes, character actions, and camera framing—then compile the whole sequence onto the timeline with And Action!',
    tip: 'Preview any single shot first to confirm blocking before baking it onto the timeline.',
    accent: 'emerald',
  },

  // Timeline & Transport
  tlTimelineTab: {
    title: 'Timeline View',
    tag: 'Bottom Dock',
    summary:
      'Shows all your clips, keyframes, audio waveforms, phoneme lip-sync chips, camera cuts, and story beats lined up over time.',
    tip: 'Drag clip edges to retime, or click and drag empty space to marquee-select multiple items.',
    accent: 'sky',
  },
  tlCurvesTab: {
    title: 'Curve Editor',
    tag: 'Bottom Dock',
    summary:
      'Displays smooth motion curves for your selected keyframes so you can inspect easing, remove robotic snaps, and polish timing.',
    tip: 'Drag the horizontal grip at the top of the dock upward to give curves extra breathing room.',
    accent: 'sky',
  },
  tlPlay: {
    title: 'Play / Pause Timeline',
    tag: 'Playback',
    summary: 'Plays your animation, audio, lip-sync, and camera cuts live from the current playhead position.',
    tip: 'Drag the playhead bar directly to scrub backward and forward by eye (and ear!).',
    accent: 'emerald',
  },
  tlStop: {
    title: 'Stop & Rewind',
    tag: 'Playback',
    summary: 'Stops playback (or live recording) and snaps the playhead straight back to frame 0.',
    tip: 'Great for quickly restarting a scene take from the very beginning.',
    accent: 'sky',
  },
  tlLoop: {
    title: 'Loop Playback',
    tag: 'Playback',
    summary: 'Repeats the scene continuously once the playhead reaches the end—ideal for polishing walk cycles, loops, and acting beats.',
    tip: 'Turn Loop off when rehearsing a single story beat from start to finish.',
    accent: 'emerald',
  },
  tlPrevKey: {
    title: 'Jump to Previous Keyframe',
    tag: 'Navigation',
    summary: 'Snaps the playhead cleanly back to the previous keyframe on your selected character or prop.',
    tip: 'Stepping between keys lets you spot pops or spacing errors immediately.',
    accent: 'sky',
  },
  tlStepBack: {
    title: 'Step Back 1 Frame',
    tag: 'Navigation',
    summary: 'Nudges the playhead backward by exactly one frame for precision timing checks.',
    tip: 'Essential when lining up lip-sync mouth shapes with crisp consonant sounds.',
    accent: 'sky',
  },
  tlStepFwd: {
    title: 'Step Forward 1 Frame',
    tag: 'Navigation',
    summary: 'Nudges the playhead forward by exactly one frame so you can inspect motion frame by frame.',
    tip: 'Helpful for verifying foot contact during walks or turns.',
    accent: 'sky',
  },
  tlNextKey: {
    title: 'Jump to Next Keyframe',
    tag: 'Navigation',
    summary: 'Snaps the playhead straight forward to the next keyframe on your active track.',
    tip: 'Pair with + Key to refine holds between key poses.',
    accent: 'sky',
  },
  tlUndo: {
    title: 'Undo',
    tag: 'History',
    shortcut: 'Ctrl+Z',
    summary: 'Reverses your last timeline or scene edit.',
    tip: 'Works across keyframe drags, clip cuts, deletes, and recording takes.',
    accent: 'sky',
  },
  tlRedo: {
    title: 'Redo',
    tag: 'History',
    shortcut: 'Ctrl+Y',
    summary: 'Re-applies the last undone change.',
    tip: 'Press Ctrl+Shift+Z as an alternate shortcut.',
    accent: 'sky',
  },
  tlAutoKey: {
    title: 'Auto-Key Recording',
    tag: 'Animation',
    summary:
      'Whenever Auto-Key is glowing yellow, moving a character, turning a joint, or changing an expression automatically drops a keyframe at the playhead.',
    tip: 'Turn Auto-Key off when adjusting a character’s resting position across the whole shot.',
    accent: 'gold',
  },
  tlAddKey: {
    title: 'Add Keyframe (+ Key)',
    tag: 'Animation',
    summary: 'Pins a snapshot keyframe of the selected character or prop’s current position, pose, and rotation right at the playhead.',
    tip: 'Use + Key at the start and end of a pause to hold a pose rock-steady.',
    accent: 'gold',
  },
  tlRecordMove: {
    title: 'Record Move (Live Puppet)',
    tag: 'Performance Capture',
    summary:
      'Plays the timeline while recording your live mouse drags into real motion keyframes—like puppeting a toy right on stage.',
    tip: 'Click Smooth afterward to soften any natural hand jitter.',
    accent: 'amber',
  },
  tlCountdown: {
    title: '3-2-1 Countdown',
    tag: 'Performance Capture',
    summary: 'Gives you a short three-second countdown before Record Move begins so you have time to grab your character.',
    tip: 'Turn it off when doing rapid back-to-back retakes.',
    accent: 'amber',
  },
  tlSmooth: {
    title: 'Smooth Recorded Path',
    tag: 'Cleanup',
    summary: 'Gently averages jittery recorded keyframes into fluid, natural motion curves without erasing your overall path.',
    tip: 'Requires at least 3 keyframes on the selected track to activate.',
    accent: 'gold',
  },
  tlTrackAll: {
    title: 'Show All Tracks',
    tag: 'Track Filter',
    summary: 'Reveals every row in the timeline again so nothing stays hidden.',
    tip: 'Use Hide Empty when your scene only uses a couple of track types.',
    accent: 'emerald',
  },
  tlTrackFilter: {
    title: 'Filter Timeline Track',
    tag: 'Track Filter',
    shortcut: 'Alt+Click solos',
    summary: 'Shows or hides that category of timeline rows (Cameras, Audio/Speech, Characters, or Props) to keep busy scenes readable.',
    tip: 'Hold Alt while clicking a track tab to solo just that one category.',
    accent: 'sky',
  },
  tlHideEmpty: {
    title: 'Hide Empty Tracks',
    tag: 'Track Filter',
    summary: 'Tucks away any timeline row that currently has zero clips or keyframes so your timeline stays compact and focused.',
    tip: 'Click All anytime to bring hidden rows back.',
    accent: 'sky',
  },
  tlStretchSpeed: {
    title: 'Edge Drag: Speed Mode',
    tag: 'Clip Retiming',
    summary:
      'Dragging a motion clip’s edge speeds up or slows down the animation to fit the new span—perfect for turning a walk into a brisk march or slow-mo drift.',
    tip: 'Switch to Loop or Size anytime before dragging an edge.',
    accent: 'gold',
  },
  tlStretchLoop: {
    title: 'Edge Drag: Loop Mode',
    tag: 'Clip Retiming',
    summary: 'Dragging a motion clip’s edge repeats the clip seamlessly as many times as needed at normal speed.',
    tip: 'Ideal for idle breathing, waves, or long walking shots.',
    accent: 'emerald',
  },
  tlStretchSize: {
    title: 'Edge Drag: Size / Trim Mode',
    tag: 'Clip Retiming',
    summary: 'Crops or reveals more of a motion clip at normal playback speed without speeding it up or looping.',
    tip: 'Great when you only want the first half of a longer gesture or dance.',
    accent: 'sky',
  },
  tlCut: {
    title: 'Cut Selected',
    tag: 'Clipboard',
    shortcut: 'Ctrl+X',
    summary: 'Removes the selected clips or keyframes and puts them on the clipboard so you can paste them elsewhere on the timeline.',
    tip: 'Move the playhead to the new moment, then press Ctrl+V to drop them in.',
    accent: 'sky',
  },
  tlCopy: {
    title: 'Copy Selected',
    tag: 'Clipboard',
    shortcut: 'Ctrl+C',
    summary: 'Copies selected clips, keyframes, audio, or speech chips without removing the originals.',
    tip: 'Drag-select a whole cluster first to copy a repeating beat in one move.',
    accent: 'sky',
  },
  tlPaste: {
    title: 'Paste at Playhead',
    tag: 'Clipboard',
    shortcut: 'Ctrl+V',
    summary: 'Pastes your copied timeline items starting right at the playhead position.',
    tip: 'Scrub cleanly to the exact frame you want before pasting.',
    accent: 'emerald',
  },
  tlHoldPose: {
    title: 'Hold Pose',
    tag: 'Clip Action',
    summary: 'Freezes the pose across the selected keyframe or clip span so there is zero unintended drift or wobble.',
    tip: 'Classic animation trick for crisp comedic beats and dramatic pauses.',
    accent: 'gold',
  },
  tlLoopClip: {
    title: 'Loop Selected Clip',
    tag: 'Clip Action',
    summary: 'Toggles seamless repeating playback on the selected motion or audio clip.',
    tip: 'Perfect for background ambience beds or repeating idle actions.',
    accent: 'emerald',
  },
  tlSplitClip: {
    title: 'Split Clip at Playhead',
    tag: 'Clip Action',
    summary: 'Slices the selected motion clip cleanly in two right where the playhead sits so you can delete, move, or retime each half.',
    tip: 'Use Step Back / Forward arrows to park the playhead on the exact split frame.',
    accent: 'gold',
  },
  tlDuplicateClip: {
    title: 'Duplicate Selected',
    tag: 'Clip Action',
    summary: 'Creates a quick copy of the selected clip or keyframe right on the timeline.',
    tip: 'Fastest way to repeat sound effects or quick gestures.',
    accent: 'sky',
  },
  tlDeleteClip: {
    title: 'Delete Selected',
    tag: 'Clip Action',
    shortcut: 'Delete',
    summary: 'Deletes all currently selected clips, keyframes, audio elements, or speech chips from the timeline.',
    tip: 'You can marquee-drag a box over multiple audio clips and press Delete to clear them all at once.',
    accent: 'amber',
  },
  tlAddBeat: {
    title: 'Add Story Beat Marker',
    tag: 'Directing',
    summary: 'Places a labeled bookmark flag right at the playhead to mark key story moments like “Door Opens” or “Punchline.”',
    tip: 'Click any beat flag later to jump straight to that moment in the scene.',
    accent: 'emerald',
  },
  tlFps: {
    title: 'Frames Per Second (FPS)',
    tag: 'Timing',
    summary: 'Sets the scene’s playback rhythm: 24 FPS for classic cinema feel, 30 FPS for crisp video, or 60 FPS for ultra-smooth motion.',
    tip: 'Choose your FPS early before fine-tuning lip-sync timing.',
    accent: 'sky',
  },
  tlDuration: {
    title: 'Scene Duration (Seconds)',
    tag: 'Timing',
    summary: 'Sets the total length of the timeline in seconds (up to 60s). Extend it anytime if your dialogue or action needs more breathing room.',
    tip: 'Click Fit right beside the zoom slider after lengthening your scene.',
    accent: 'sky',
  },
  tlZoom: {
    title: 'Timeline Zoom',
    tag: 'View',
    summary: 'Zooms horizontally into the timeline so you can grab tiny keyframes and lip-sync phoneme chips with surgical precision.',
    tip: 'Slide left or hit Fit to see the whole scene at a glance again.',
    accent: 'sky',
  },
  tlFit: {
    title: 'Fit Timeline to View',
    tag: 'View',
    summary: 'Resets timeline zoom back to 100% and scrolls to the beginning so you can see the entire scene end to end.',
    tip: 'Useful after zooming deep into a tricky lip-sync line.',
    accent: 'sky',
  },
  tlCameraSelect: {
    title: 'Active Camera Selector',
    tag: 'Live Camera',
    summary:
      'Pick any preset camera to immediately go Live through its lens in the 3D viewport—synced directly with the Live button in the Scene tab.',
    tip: 'Frame your starting view, press the blue Camera icon to drop Key 1, move the playhead, zoom/orbit, then press it again for a smooth moving shot.',
    accent: 'sky',
  },
  tlCameraKey: {
    title: 'Key Camera View at Playhead',
    tag: 'Camera Keyframe',
    summary:
      'Saves the active camera’s exact live position, aim, and zoom (FOV) right at the playhead. Two keys on the same camera automatically connect into a smooth Moving shot!',
    tip: 'When this button glows amber, you have zoomed or moved the camera since your last key—click it to stamp the new shot.',
    accent: 'emerald',
  },
  tlLookCue: {
    title: 'Add Look / Mood Cue',
    tag: 'Lighting Cue',
    summary:
      'Drops a lighting mood marker at the playhead so your scene can shift look presets (like Daylight to Golden Hour) right on cue during playback.',
    tip: 'Click any yellow Sun marker on the timeline to change which Look preset it triggers.',
    accent: 'gold',
  },
};
