# Learning Hub asset credits

## RobotExpressive (player character)

- Files: `RobotExpressive.glb` (source) and `robot.glb.js` (the same file as base64, which is what the webview loads).
- Model by Tomás Laulhé (Quaternius), https://www.patreon.com/quaternius. License: CC0 1.0 (public domain).
- Modifications by Don McCurdy: three facial expression morph targets, converted with FBX2GLTF, duplicate
  materials removed, material metalness reduced.
- Obtained from the three.js repository (r180): `examples/models/gltf/RobotExpressive/`.
- iSentinel recolours its materials at load time; the file itself is unchanged.

Regenerate `robot.glb.js` after replacing the .glb:

```sh
node -e "const fs=require('fs');fs.writeFileSync('media/hub/assets/robot.glb.js','export default \''+fs.readFileSync('media/hub/assets/RobotExpressive.glb').toString('base64')+'\';\n')"
```

Everything else in the 3D world (islands, props, sky, effects) is generated in code in `media/hub/game.js`.
