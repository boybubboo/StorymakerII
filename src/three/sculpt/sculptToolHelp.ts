export type SculptHelpId =
  | 'grab'
  | 'pushPull'
  | 'inflate'
  | 'smooth'
  | 'pinch'
  | 'crease'
  | 'extrude'
  | 'extrudeLocked'
  | 'vertices'
  | 'marquee'
  | 'lasso'
  | 'mirrorSel'
  | 'invertSel'
  | 'clearSel'
  | 'softFalloff'
  | 'mirrorX'
  | 'invertBrush'
  | 'layerVisible'
  | 'layerStrength'
  | 'brushSize'
  | 'brushStrength'
  | 'extrudeDepth'
  | 'silhouetteMode'
  | 'detailMode'
  | 'shadingMode'
  | 'clayPreview'
  | 'importStory'
  | 'syncStory'
  | 'exportGlb'
  | 'undo'
  | 'redo'
  | 'reset'
  | 'hideUi'
  | 'viewLock'
  | 'showTips';

export interface SculptToolHelpEntry {
  title: string;
  tag: string;
  shortcut?: string;
  summary: string;
  tip: string;
  accent?: 'sky' | 'gold' | 'emerald' | 'amber';
}

export const SCULPT_TOOL_HELP: Record<SculptHelpId, SculptToolHelpEntry> = {
  grab: {
    title: 'Grab Brush',
    tag: 'Sculpt · Safe',
    shortcut: 'G',
    summary:
      'Pulls and reshapes large sections of the model like soft clay. Perfect for adjusting jawlines, shoulders, noses, ears, or tree silhouettes without adding extra geometry.',
    tip: 'If you have vertices selected with Marquee or Lasso, Grab moves that whole soft-selected region together.',
    accent: 'sky',
  },
  pushPull: {
    title: 'Push / Pull Brush',
    tag: 'Sculpt · Safe',
    shortcut: 'Alt inverts',
    summary:
      'Raises the surface straight outward where you brush—great for building up cheekbones, brow ridges, muscles, or rock bumps smoothly.',
    tip: 'Hold Alt (or toggle Invert) to carve inward instead of pushing outward.',
    accent: 'sky',
  },
  inflate: {
    title: 'Inflate Brush',
    tag: 'Sculpt · Safe',
    shortcut: 'Alt deflates',
    summary:
      'Fattens or swells an area evenly in every direction, like gently pumping air underneath the surface. Ideal for fuller cheeks, thicker limbs, or rounder foliage.',
    tip: 'Hold Alt to slim and deflate an area evenly without squashing its silhouette.',
    accent: 'sky',
  },
  smooth: {
    title: 'Smooth Brush',
    tag: 'Sculpt · Safe',
    summary:
      'Relaxes rough bumps, uneven strokes, and harsh edges by averaging neighboring vertices together. Use this constantly between strokes to keep forms organic and clean.',
    tip: 'Lower Strength to around 30–40% for gentle, natural polishing around faces.',
    accent: 'sky',
  },
  pinch: {
    title: 'Pinch Brush',
    tag: 'Sculpt · Safe',
    summary:
      'Pulls nearby vertices tightly together toward the center of your brush. Use it to sharpen nose bridges, armor edges, lips, cheekbones, or rocky ridges.',
    tip: 'Use small strokes along an existing ridge to give stylized characters crisp planes.',
    accent: 'sky',
  },
  crease: {
    title: 'Crease Brush',
    tag: 'Sculpt · Safe',
    shortcut: 'Alt raises',
    summary:
      'Carves sharp, clean folds and grooves into the surface—perfect for eyelids, smile lines, fabric wrinkles, claw marks, or deep oak tree bark lines.',
    tip: 'For razor-sharp wrinkles on a character, switch to Fine Detail mode, subdivide once, carve, then Bake to a Normal Map.',
    accent: 'sky',
  },
  extrude: {
    title: 'Extrude Tool',
    tag: 'Static Props Only',
    shortcut: 'Alt insets',
    summary:
      'Pulls the area inside your brush ring straight out as a brand-new closed shape with stitched side walls—great for sprouting branches, roots, rock ledges, or horns on static props.',
    tip: 'Adjust the Depth slider to control how far each click extends, or hold Alt to push a recessed pocket inward.',
    accent: 'emerald',
  },
  extrudeLocked: {
    title: 'Extrude (Locked on Characters)',
    tag: 'Protected Topology',
    summary:
      'Adding or removing faces would break your character’s skeleton weights, animations, and lip-sync mouth shapes—so Extrude stays locked on rigged characters to keep them animation-ready.',
    tip: 'Use Grab, Push / Pull, or Fine Detail → Bake Normal Map for characters, or load a static prop like the Hero Oak Tree to unlock Extrude.',
    accent: 'amber',
  },
  vertices: {
    title: 'Show Vertices',
    tag: 'Inspector',
    shortcut: 'V',
    summary:
      'Reveals crisp dots on every vertex of your model so you can see exactly where points sit and how dense your mesh is. Selected vertices glow bright gold.',
    tip: 'Dots automatically show soft falloff colors—cyan to warm orange—when Soften / Grow is active.',
    accent: 'gold',
  },
  marquee: {
    title: 'Marquee Box Select',
    tag: 'Selection Tool',
    shortcut: 'M',
    summary:
      'Click and drag a rectangular box over the model to select a group of vertices at once. Useful for grabbing an entire chin, crown, top branch, or boulder cap cleanly.',
    tip: 'Hold Shift to add more vertices, or hold Alt to remove vertices from your selection. Respects Mirror X automatically.',
    accent: 'gold',
  },
  lasso: {
    title: 'Lasso Freehand Select',
    tag: 'Selection Tool',
    shortcut: 'L',
    summary:
      'Draw a custom freehand loop around tricky areas—like an ear, eyebrow, cheek, or snout—to select just those vertices precisely without catching nearby parts.',
    tip: 'Lock a Front or Side view first for laser-clean lasso selections, then switch to Grab (G) to move the area.',
    accent: 'gold',
  },
  mirrorSel: {
    title: 'Mirror Selection',
    tag: 'Selection Tool',
    summary:
      'Copies your current vertex selection symmetrically to the opposite left/right side of the model—even across separate paired parts like ears, boots, or arms.',
    tip: 'Use this anytime you selected only one side while Mirror X was turned off.',
    accent: 'gold',
  },
  invertSel: {
    title: 'Invert Selection',
    tag: 'Selection Tool',
    summary:
      'Flips your selection so unselected vertices become selected and selected vertices become unselected. Great when it is easier to select what you want to leave untouched.',
    tip: 'Follow with Clear anytime you want to go back to normal full-surface brushing.',
    accent: 'gold',
  },
  clearSel: {
    title: 'Clear Selection',
    tag: 'Selection Tool',
    summary:
      'Deselects all highlighted vertices so Grab and your brushes affect the surface normally again without losing any sculpt edits you already made.',
    tip: 'You can also drag Marquee or Lasso on empty background space to clear quickly.',
    accent: 'gold',
  },
  softFalloff: {
    title: 'Soften / Grow Influence',
    tag: 'Proportional Falloff',
    summary:
      'Expands your selection’s gentle magnetic reach to nearby vertices. Gold vertices move 100%, warm orange moves moderately, and cyan fades smoothly down to 0%.',
    tip: 'Higher values prevent sharp tearing and make cheek, brow, and limb tweaks look effortlessly organic.',
    accent: 'gold',
  },
  mirrorX: {
    title: 'Mirror X Symmetry',
    tag: 'Symmetry',
    summary:
      'Mirrors every sculpt stroke, Marquee/Lasso selection, and Grab drag across the vertical center line so both left and right sides stay balanced automatically.',
    tip: 'Turn it off when adding natural one-sided character quirks like an asymmetric smirk, scar, or wild tree branch.',
    accent: 'sky',
  },
  invertBrush: {
    title: 'Invert Brush Direction',
    tag: 'Modifier',
    shortcut: 'Alt',
    summary:
      'Reverses what your current brush does—Push becomes Carve, Inflate becomes Deflate, Crease becomes Raise Ridge, and Extrude pushes inward.',
    tip: 'You don’t have to click this every time: just hold Alt while dragging for temporary inversion.',
    accent: 'amber',
  },
  layerVisible: {
    title: 'Sculpt Layer Before / After',
    tag: 'Non-Destructive',
    summary:
      'Instantly switches between your sculpted version and the untouched original model without deleting any of your work.',
    tip: 'Tap back and forth to make sure your silhouette edits truly improved the character.',
    accent: 'gold',
  },
  layerStrength: {
    title: 'Layer Strength (0–100%)',
    tag: 'Non-Destructive',
    summary:
      'Scales every sculpt stroke together like a volume dial. If you pushed a silhouette slightly too far, dial it down to 65% instead of starting over.',
    tip: 'Your original mesh and all bone weights stay completely intact at every percentage.',
    accent: 'gold',
  },
  brushSize: {
    title: 'Brush Size',
    tag: 'Brush Tuning',
    shortcut: '[ / ]',
    summary:
      'Sets the diameter of the blue/gold ring hovering over your model. Larger rings reshape whole silhouettes smoothly; smaller rings sharpen eyelids, lips, and creases.',
    tip: 'Press [ and ] on your keyboard anytime to resize without looking away from the model.',
    accent: 'sky',
  },
  brushStrength: {
    title: 'Brush Strength',
    tag: 'Brush Tuning',
    summary:
      'Controls how firmly each brush stroke moves the surface. Lower strength builds up subtle, believable forms; higher strength makes bold clay changes quickly.',
    tip: 'For faces and delicate anatomy, 25–45% gives far better control than 100%.',
    accent: 'sky',
  },
  extrudeDepth: {
    title: 'Extrude Depth',
    tag: 'Static Props Only',
    summary:
      'Determines how far each Extrude click pushes the new closed ledge, branch, or rock ridge outward along the surface normal.',
    tip: 'Build tall shapes in a few shorter clicks so the side walls follow curves naturally.',
    accent: 'emerald',
  },
  silhouetteMode: {
    title: 'Silhouette Mode',
    tag: 'Work Mode',
    summary:
      'Your main sculpting workspace. Edits save as a lightweight, reversible offset layer that keeps vertex count, UVs, skeleton weights, and lip-sync shapes 100% safe.',
    tip: 'Shape big proportions here first, then switch to Fine Detail for crisp surface wrinkles.',
    accent: 'sky',
  },
  detailMode: {
    title: 'Fine Detail Mode',
    tag: 'Normal Map Workflow',
    summary:
      'Temporarily subdivides one part 1× or 2× on a separate working copy so you can carve crisp wrinkles, scales, or bark—then bakes that high-res detail onto a lightweight Normal Map.',
    tip: 'Your animated character stays fast and low-poly in Story Mode while looking richly detailed.',
    accent: 'gold',
  },
  shadingMode: {
    title: 'Shading & Wireframe Inspector',
    tag: 'Viewport Display',
    shortcut: 'W',
    summary:
      'Cycles between Shaded (clean lighting), Shaded + Wire (subtle mesh lines laid over lit clay), and Wireframe Only to check how much polygon resolution you have.',
    tip: 'Press W repeatedly to compare lighting and topology side by side as you sculpt.',
    accent: 'sky',
  },
  clayPreview: {
    title: 'Clay / Textured Surface Preview',
    tag: 'Viewport Display',
    shortcut: 'C',
    summary:
      'Temporarily coats your character in smooth, neutral studio clay so surface contours, cheeks, and wrinkles are easy to read without distracting colors or patterns.',
    tip: 'Your original textures are never altered—click Textured (or press C) anytime to switch straight back.',
    accent: 'gold',
  },
  importStory: {
    title: 'Import from Story Mode',
    tag: 'Story Bridge',
    summary:
      'Pulls the character currently selected in your Story Mode scene straight into Sculpt Studio so you can refine their look without exporting files.',
    tip: 'Click Sync in the top right when you finish to push your sculpted updates right back into the Story viewport.',
    accent: 'sky',
  },
  syncStory: {
    title: 'Sync Back to Story Mode',
    tag: 'Live Sync',
    summary:
      'Saves your non-destructive sculpt layer and baked normal maps directly onto this character or asset and refreshes Story Mode immediately so you see changes in your scene.',
    tip: 'Nothing is permanently flattened—you can always reopen Sculpt Studio to tweak, lower Layer %, or undo.',
    accent: 'emerald',
  },
  exportGlb: {
    title: 'Export GLB',
    tag: 'File Export',
    summary:
      'Downloads your sculpted model as a standard binary .glb 3D file with textures and baked detail maps—ready for backups, other 3D apps, or sharing.',
    tip: 'Any temporary wireframe or vertex dot overlays are automatically excluded from the exported file.',
    accent: 'sky',
  },
  undo: {
    title: 'Undo',
    tag: 'History',
    shortcut: 'Ctrl+Z',
    summary:
      'Reverses your previous sculpt stroke, soft-selection move, normal bake, or static extrude step.',
    tip: 'Works reliably across both silhouette sculpting and closed-wall extrusions on props.',
    accent: 'sky',
  },
  redo: {
    title: 'Redo',
    tag: 'History',
    shortcut: 'Ctrl+Y',
    summary:
      'Re-applies a sculpt stroke or edit you just undid so you can quickly compare two shapes.',
    tip: 'You can also press Ctrl+Shift+Z on your keyboard.',
    accent: 'sky',
  },
  reset: {
    title: 'Reset Sculpt Layer',
    tag: 'Non-Destructive',
    summary:
      'Wipes the sculpt layer and baked normal maps back to the untouched original mesh. You can still hit Undo right afterward if you change your mind.',
    tip: 'Want to only peek at the original without clearing? Use the Sculpt On / Original eye toggle instead.',
    accent: 'amber',
  },
  hideUi: {
    title: 'Hide Controls (Zen Mode)',
    tag: 'Workspace',
    shortcut: 'H',
    summary:
      'Collapses the entire bottom dock so you get a wide, distraction-free view of your model while orbiting and checking silhouettes.',
    tip: 'Press H anytime to bring all controls right back.',
    accent: 'sky',
  },
  viewLock: {
    title: 'Locked Camera Views',
    tag: 'Navigation',
    summary:
      'Snaps the camera straight to Front, Back, Left, Right, or Top and locks rotation so you never accidentally spin off-axis while checking symmetry or lassoing a profile.',
    tip: 'Click the active view button again (or the unlock icon) to return to free 3D orbiting.',
    accent: 'sky',
  },
  showTips: {
    title: 'Show / Hide Hover Tips',
    tag: 'Help Preference',
    summary:
      'Turns these large beginner-friendly hover cards on or off. Mute them once you know the brushes for a clean, distraction-free sculpting canvas.',
    tip: 'Your choice is remembered automatically next time you open Sculpt Studio.',
    accent: 'gold',
  },
};
