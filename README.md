# AMD T2 entrance viewer

Local Three.js viewer. It loads `./amd_t2_entrance.glb` when that file is present, otherwise `/v4/amd_t2_entrance.glb`, otherwise `/v3/amd_t2_entrance.glb`. Nothing here is published.

## Run

```bash
node server.js          # port 3000, serves the site, /ads/, and GET /api/departures
node serve.mjs 8765     # static server; serves this folder, including ./amd_t2_entrance.glb and ads/, and rejects paths outside this folder, ../v3 and ../v4
```

Open `/`. Query options: `?night=0` for day, `?time=1` to freeze the poster cycle, `?batch=0`.

Post-processing (SSAO + bloom) is **off by default**. Add `?post=1` to enable the EffectComposer. The default path renders with `renderer.render`.

## Usage

```js
import { PosterAds } from './src/PosterAds.js';
import { FIDSBoard } from './src/FIDSBoard.js';

const posters = new PosterAds(gltf.scene, { night: false, renderer, lightParent: scene });
await posters.ready(); // loads ./ads/ad_01.jpg .. ad_08.jpg, skips missing files

const fids = new FIDSBoard(gltf.scene, { night: false });
// polls GET /api/departures every 60 s; simulated schedule if the request fails

function frame(dt) {
  posters.update(dt);
  fids.update();
}
```

Forecourt totems start on Emirates (`ad_05`), IndiGo (`ad_06`), Emaar Valia (`ad_04`) and Etihad (`ad_01`). Posters cross-fade in a shader every 9 seconds. UVs are rewritten so posters are upright, then cover-cropped.

## Materials

- `Mat_Mullion_Aluminum`: metalness 0.6, roughness 0.35, color `#9aa3ad`. `Mat_Steel_Totem` is not recolored. Batching keeps separate materials separate.
- `Mat_Asphalt_Road`: texture kept, tinted `#2b2e33`.

## Camera and lighting

Default camera: y = 2.4, z = model `box.max.z + 22`, x aligned with the entrance doors, fov 38. Front faces +Z. Target is the door centre with y raised to 5.6 so the Terminal 2 sign stays in frame.

Exposure is 0.45 by day and 1.15 at night. Shadow maps update only when the sun slider or day/night toggle changes, plus once after load.
