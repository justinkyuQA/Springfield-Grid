# Springfield Grid

Keyboard and touch 3D prototype for Park Central Square, Springfield, Missouri. It includes a baked OpenStreetMap district and a Three.js renderer, without an API key, an extension, an external tile request, or a build dependency. The hill profile, building facades, window layout and some heights are stylized. It has a free camera and an optional third-person cube traversal mode. No Quest controller support yet.

## Try it

Run `python3 -m http.server 8127` here and open `http://localhost:8127/` on the same computer. For a no-server tryout, open the separate, bundled `Springfield-Grid-Standalone.html` file in a desktop browser with WebGL 2. It is generated from the same files.

- **W A S D:** move. **Arrow keys** or **mouse drag:** look.
- **Q E:** lower / raise the camera. **Shift:** move faster.
- **Touch:** hold the arrows on the bottom camera dock to move and drag the scene to look. Use the dock’s −/+ for modest zoom; +/− also work on a keyboard.
- The mini-map shows the nearest named street. Selected streets are also marked in the scene. Green storefront accents and window details are stylized, not survey or photogrammetry data.
- **R:** reset to the square. **Overlook:** switch to an elevated view.
- **Grid / Mono / Disco:** recolor the same district; map coordinates do not change.

## Five-mile city expansion

The live site covers a five-mile radius (8,046.72 m) around Park Central Square. Use **City map** to jump to a point or a cardinal shortcut. The normal camera also travels across the district; **Shift** speeds it up. Play cube can be started in an outlying neighborhood. The downtown model remains more detailed than the outer sections; outside it, roads and building footprints come from OpenStreetMap, heights are generally approximated, and the terrain is flat. Building and road coverage reflect the source data rather than a survey. The offline single-file build stays downtown-only.

`build-city.py` makes the static sections and city overview from a [Geofabrik Missouri OSM PBF](https://download.geofabrik.de/north-america/us/missouri.html). With Python's `osmium` installed, run `python3 build-city.py missouri.osm.pbf city-v4` in a clean output path. The `city-v4/` files are distributed as OpenStreetMap-derived data under the [ODbL](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors.

## Cube mode

Choose **Play cube** or open the clean **V2/** path. The older `?play=1` links still work. Use WASD or the touch arrows to move. At a wall press **C / Grab**, then hold forward to climb up or back to climb down. Keep climbing to step onto the roof. At a rooftop edge, grab to hang down. **Space / Jump** launches into the air; **G / Glide** slows descent and pulls the cube forward. Steer with look controls, then grab again near a new wall. There is no fall damage. **R / Reset** returns the cube to its starting point near the History Museum, and **Free camera** restores the previous viewer position.

The cube collides with the baked building footprints and roofs. Street props and facade accents are visual only. `node --test traversal.test.mjs` runs movement and collision tests.

## Older browsers and controllers

The page falls back to **Canvas 2D** if WebGL 2 or module scripts are unavailable. It uses the same projection, map data, cube physics and camera controls, with simpler line art and no GPU-only shading. **Look left** and **Look right** are clickable in this mode. The optional `#canvas` fragment forces the fallback for testing without changing the normal V2 address.

When a browser exposes a standard-mapped gamepad, the left stick moves, right stick looks, X (Cross / South) jumps, Square (West) grabs, and holding either trigger glides. The stock PS4 browser can reserve controller buttons for its own UI, including L2/R2 for switching windows. In that case use the console's pointer and the on-screen controls. Compatibility mode indicates when a gamepad is connected.

`compat-physics.js` is generated from `traversal.mjs` for ES5-only browsers. To regenerate, download the MIT-licensed Babel standalone 7.26.10 build and run `node build-compat.cjs /path/to/babel.js`. Babel is a build tool only; the browser does not load it.

## Deploy to GitHub Pages

Put the supplied files at the root of a new repository. Commit and push to `main`. In **Settings → Pages**, select **Deploy from a branch → main → /(root)**. A login with permission to create the repository and manage Pages is required. GitHub Pages serves only the finished static files.

The `publish.sh` helper can do the same from a Debian shell with an authenticated `gh`. It only creates a new repository and refuses to reuse an existing name. Set `GITHUB_OWNER` if the publishing account differs from the active GitHub CLI account. This creates a **public** GitHub repository.

## Map data and dependencies

- `park-central.json`: extracted building outlines, paths and plaza geometry from the [OpenStreetMap map API](https://api.openstreetmap.org/api/0.6/map?bbox=-93.2948,37.2075,-93.2899,37.2111), selected and transformed to local meters. © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). This processed data is included in source form. It contains no Google Maps imagery or assets.
- `build-map.py`: regenerate the local dataset from an OSM XML extract. Save the response from the API link and run `python3 build-map.py district.osm` in the project directory.
- Three.js r170, bundled locally under the MIT license in `THREE-LICENSE.txt`.
- Geometry is batched by material. Rendering pauses when the view is still. Pixel ratio is capped. No shadows or full-screen postprocessing.
- The standalone version is generated by `make-standalone.py`. It inlines the bundled renderer, stylesheet and map data so the browser doesn't need to fetch local files.
