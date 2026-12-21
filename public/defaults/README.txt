Bundled Default Character Folder
================================

To make your character (for example, Nigel) a permanent built-in default
that travels with your GitHub repo across browsers and platforms:

1. In the app, open Load / Save -> Character -> Save Character Package (.character.zip).
   This saves your .glb model together with eyeballs, teeth, tongue, face pins,
   visemes, expressions, arm clearance, and Walk Feel tuning in one file.

2. Place that exported file in this folder (`public/defaults/`) and name it:
     nigel.character.zip
   (or `default.character.zip`, or edit `defaultCharacterFile` in `manifest.json`).

3. Commit and push to GitHub.
   Whenever the app opens on a fresh browser or another platform, it will
   automatically load that character into the library and spawn them as the
   starter character in the Story panel instead of the generic mannequin.
