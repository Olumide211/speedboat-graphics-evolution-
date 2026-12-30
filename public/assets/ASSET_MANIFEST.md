# Speedboat Graphics Evolution — Verified 3D Asset Pack

All GLB files were verified as glTF 2.0 binaries. Triangle counts and world-space bounding boxes below were computed from the actual vertices of each file's default scene, including all node transforms. Coordinates are in meters. The HDRI header and the custom PNG were also verified.

Place all files directly into `public/assets/` in the Remotion project so Three.js loads them locally with zero network requests.

| Filename | Size | Type / Format | Triangles / Resolution | World bounds: min XYZ → max XYZ | Source & License |
| --- | --- | --- | --- | --- | --- |
| `speedboat.glb` | 2,028,916 bytes | GLB 2.0 | **43,812 tris** in default scene; 6 active nodes | `[-1.2818, 0, -4.2127]` → `[1.2818, 2.738, 3.6299]` | [Sport Speedboat — vinish.dev](https://vinish.dev/free-3d-models/premium-boats), **CC BY 4.0** |
| `lighthouse.glb` | 217,924 bytes | GLB 2.0 | **7,812 tris**; 1 mesh | `[-3.1, 0, -3.1]` → `[3.1, 17.3, 3.1]` | [Red and White Lighthouse — vinish.dev](https://vinish.dev/free-3d-models/), **CC BY 4.0** |
| `pine_tree.glb` | 770,692 bytes | GLB 2.0 | **14,572 tris**; 3 meshes | `[-6.015, 0, -6.1057]` → `[5.3674, 17.8621, 4.8726]` | [Scots Pine — vinish.dev](https://vinish.dev/free-3d-models/), **CC BY 4.0** |
| `sailboat.glb` | 641,144 bytes | GLB 2.0 | **19,554 tris**; 3 meshes | `[-1.4, 0.0004, -4.1]` → `[1.4, 13.48, 4.35]` | [Sailboat — vinish.dev](https://vinish.dev/free-3d-models/boats), **CC BY 4.0** |
| `sunset_river_2k.hdr` | 4,563,204 bytes | Radiance HDR (`#?RADIANCE`) | 2048×1024 RGBE | Environment map | [Poly Haven — Belfast Sunset (Pure Sky)](https://polyhaven.com/a/belfast_sunset_puresky), **CC0 1.0** |
| `decal_breezeog.png` | 249,072 bytes | PNG RGBA, transparent outside corners | 1024×512 | Stern nameplate, aspect ratio 2:1 | Custom generated for Breeze — **CC0 1.0** |
| `ASSET_MANIFEST.md` | This file | Markdown | — | — | Asset documentation |

All four GLBs are self-contained and have no required compression extensions.

## Attribution
CC BY 4.0: https://creativecommons.org/licenses/by/4.0/. Credit the authors when publishing the video:
- "Sport Speedboat" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0
- "Sailboat" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0
- "Red and White Lighthouse" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0
- "Scots Pine" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0

## `speedboat.glb` orientation and rig
- **Forward / bow:** `+Z`. **Rear / stern:** `-Z`. **Up:** `+Y`. **Port (left when looking forward):** `+X`. **Starboard:** `-X`.
- Overall dimensions: **2.5637 m wide (X) × 2.738 m high (Y) × 7.8427 m long (Z)**. White and blue sport speedboat with a sharp V hull, open cockpit and seats, wrap-around tinted windshield, wakeboard tower, swim platforms, and a central outboard motor.
- **Use only the default `gltf.scene` (`gltf.scenes[0]`, named `Sport Speedboat`).** The other scenes are `LOD1`, `LOD2`, and `Collision`; do not add them.
- **Waterline:** embedded `Body.userData.waterline = 0.598`. For river surface `y = 0`, place the outer boat wrapper at `y = -0.598` at rest. While planing, lift it slightly to about `-0.50` to `-0.54`, keeping the lower hull and propeller in the water.
- Hierarchy: `Body` (local translation `[0, 0.598, 0]`) → `Bow_Hatch`, `Steering_Wheel`, `Outboard` → `Outboard_Motor` → `Propeller`.
- Spin `Propeller` around its local `Z` axis. Keep the outboard centered so the stern view remains clear.

| Active node / mesh | Triangles | World min XYZ | World max XYZ |
| --- | --- | --- | --- |
| `Body` / `Mesh_Body` | 38,626 | `[-1.2818, 0.1681, -3.95]` | `[1.2818, 2.738, 3.6299]` |
| `Bow_Hatch` / `Mesh_Bow_Hatch` | 838 | `[-0.3178, 1.5444, 1.8355]` | `[0.3178, 1.6236, 2.4682]` |
| `Steering_Wheel` / `Mesh_Steering_Wheel` | 1,096 | `[-0.626, 1.0744, 0.175]` | `[-0.214, 1.4416, 0.4111]` |
| `Outboard` / `Mesh_Outboard` | 356 | `[-0.1785, 0.987, -3.588]` | `[0.1785, 1.302, -3.3969]` |
| `Outboard_Motor` / `Mesh_Outboard_Motor` | 1,752 | `[-0.241, 0, -4.2127]` | `[0.241, 2.0475, -3.4694]` |
| `Propeller` / `Mesh_Propeller` | 1,144 | `[-0.2027, 0.0867, -4.1928]` | `[0.2028, 0.462, -4.0437]` |

Materials: Paint_Black, Paint_Orange, Glass_Tint, Seal, Trim_Dark, Trim_Grey, Lining, Carpet_Grey, Leather_Dark, Rubber, Panel_Black, Screens, Lever_Red, Alloy, Chrome, Steel, Steel_Dark, Grille, Lamp_Red, Lamp_Green, Lamp_White, Gelcoat, Paint_Hull_Blue, Teak, Cloth_White, Cloth_Navy, Glass_Dark, Collision (unused in the default scene).

## `BREEZEOG` stern decal mounting
The central outboard motor covers the middle of the stern transom. Therefore mount **two copies of the same `decal_breezeog.png`**, one on each side of the motor, directly on the flat white gelcoat transom. Both copies face the trailing camera and both must read **BREEZEOG** correctly from left to right.

All coordinates below are in the **original GLB scene coordinates**, before moving the outer wrapper to the waterline.

- Transom surface at the mounting centers: **`[-0.68, 1.065, -3.3744]`** and **`[+0.68, 1.065, -3.3744]`**.
- Each decal plane: **`0.74 m × 0.37 m`**, preserving the 2:1 texture aspect ratio.
- Decal centers, offset 8 mm outward along the surface normal: **`[-0.68, 1.0640, -3.3824]`** and **`[+0.68, 1.0640, -3.3824]`**.
- The transom slopes according to `z = -3.3744 - 0.12 × (y - 1.065)`. Its outward normal is **`[0, -0.1191, -0.9929]`**. Sampled points across both mounting areas lie on this plane.
- Orientation: plane +X (reading direction) → `[-1, 0, 0]`; plane +Y (up) → normalized `[0, 1, -0.12]`; plane +Z (front normal) → normalized `[0, -0.12, -1]`.

```js
const boatWrapper = new THREE.Group();
boatWrapper.add(gltf.scene);
for (const x of [-0.68, 0.68]) {
  const decal = new THREE.Mesh(
    new THREE.PlaneGeometry(0.74, 0.37),
    decalMaterial
  );
  const right = new THREE.Vector3(-1, 0, 0);
  const up = new THREE.Vector3(0, 1, -0.12).normalize();
  const normal = new THREE.Vector3(0, -0.12, -1).normalize();
  decal.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal));
  decal.position.set(x, 1.0640, -3.3824);
  boatWrapper.add(decal);
}
boatWrapper.position.y = waterY - 0.598;
```

Do not attach these coordinates directly to `Body` without compensating for its `+0.598` Y offset. Use sRGB color space, transparent alpha, `FrontSide`, and a small polygon offset to avoid z-fighting. Do not mirror the texture.

## Other props
- `lighthouse.glb`: bounds `[-3.1, 0, -3.1]` → `[3.1, 17.3, 3.1]`; dimensions `6.2 × 17.3 × 6.2 m`. Base at y=0. Node and mesh: `Red_And_White_Lighthouse`. Materials: Paint_White, Paint_Red, Paint_Black, Iron_Black, Brass, Glass, Lens, Lamp, Concrete, Door_Dark, Window_Dark.
- `pine_tree.glb`: dimensions approximately `11.38 × 17.86 × 10.98 m`. Base at y=0. Nodes/meshes: `Trunk` (2,988 tris), `Needles` (5,984), `Cones` (5,600). Materials: Spruce_Cone, Pine_Bark, Pine_Bark_Upper, Pine_Needles.
- `sailboat.glb`: forward `+Z`, up `+Y`. Dimensions approximately `2.8 × 13.48 × 8.45 m`. **Waterline y = 1.85 m** (as specified by vinish.dev); set its wrapper to `waterY - 1.85`. Nodes/meshes: `Sailboat` (18,286 tris), `Boom` (1,056), `Rudder` (212). 
- Sailboat materials: Gelcoat_White, Gelcoat_Navy, Antifouling, Antifouling_Black, Deck, Teak, Stainless, Aluminium, Dark_Metal, Windscreen, Glass_Dark, Black_Plastic, Lamp_Red, Lamp_Green, Lamp_White, Sailcloth. 
- `sunset_river_2k.hdr`: clouded sunset pure-sky environment. The brightest sun pixel is at approximately x=1238, y=500. Load with `RGBELoader` or `HDRLoader`, create a PMREM environment, and align the directional sun with the HDRI sun.
