# Spyder · findit.moe

Spyder finds visually similar images across FindIt's V4 sources. Compare ranked matches, inspect the posts behind each image, and follow connections through an interactive 3D cloud.

The frontend uses React, TypeScript, Three.js, and d3-force-3d.

[3D image cloud](docs/3d-image-cloud.md) · [V4 integration audit](docs/v4-integration-audit.md) · [UX and performance audit](docs/ux-audit.md)

## Run locally

Spyder has been tested with Node.js 24 and pnpm 11.5.1. With the FindIt API running at `http://localhost:5010`, install the dependencies and start Vite from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

Open [Spyder at localhost:3000](http://localhost:3000). Vite requires port 3000 to match the origin allowed by the local API. Use `localhost` for both services so the browser can send the anonymous session cookie.

### Configure the API

Set `VITE_API_BASE_URL` to override the API origin. See [`.env.example`](.env.example).

| Environment | Default API origin |
| --- | --- |
| Development | `http://localhost:5010` |
| Production build | `https://api.findit.moe` |

Vite embeds the configured value at build time. Check your local `.env` before building for deployment. The API must allow the frontend origin, and its cookie settings must support that origin.

## Search and inspect images

1. Choose, paste, or drop a JPEG, PNG, GIF, or WebP image. The API accepts up to 16 megapixels and limits the entire upload request to 8 MiB.
2. Choose **Sources** and select **Search similar**. Spyder requests General and Sensitive ratings (G and S) and displays up to 128 distinct images.
3. Select a thumbnail or a list row to open the inspector. It shows the image ID, dimensions, indexed color, similarity to the upload, how the image entered the map, and links to its source posts. Select the preview to enlarge it.
4. Under **Closest to this image**, select a neighbor to inspect it. Use the history buttons to go back or forward. The neighbor's percentage compares the two results. **Similarity to upload** always compares the current result with your original file.
5. Select **Search similar** in the inspector to add neighbors. **Cancel** stops the expansion and keeps the current map. **Reset** restores the initial results, **Query** toggles the search controls, and **Clear** removes the file and results.

### Filter connections

**Link threshold** sets the minimum similarity between two results. The selected image stays visible even if it loses all its links. If no links qualify, **Show all** sets the threshold to zero.

| Mode | What the map shows |
| --- | --- |
| **Best links** | The strongest links for each image and the links needed to keep groups connected. |
| **All links** | Every pair that meets the threshold. |
| **Nearby** | The selected image and up to five neighbors. With no selection, the closest match to the upload becomes the center. Spyder chooses this mode automatically when a dense map has little space. |

Numbered badges match the order in the inspector. A **+** marks results added by an expansion. A gold line and the percentage below the map identify the pair being compared.

### Navigate the 3D cloud

Similar images tend to cluster together. Use the percentage to compare two images. Their apparent depth changes as the camera moves.

| Action | Controls |
| --- | --- |
| Orbit | Drag with the mouse or one finger. **Orbit** starts automatic rotation. **Pause** or manual navigation stops it. |
| Zoom | Scroll over a point of interest, pinch, or use **+** and **−**. |
| Fly through the cloud | With the map focused, press **W** to move forward or **S** to move back. You can also use **Shift** + scroll. |
| Switch views | Press **X** for the side, **Y** for the top, or **Z** for the front. You can also use the compass or the **?** menu. |
| Orbit around an image | Select a thumbnail and choose **Focus** in the inspector, or press **F** on the map. Choose **Orbit** to see its neighbors from different angles. |
| Pan or rotate | Pan with **Shift** + drag or **Shift** + arrow keys. Rotate with **Alt** + arrow keys. **Reset view** restores the front view. |
| Browse and inspect | Use the arrow keys in the list or map. **Home** and **End** jump to the first and last items. **Enter** or **Space** opens the inspector. **Esc** closes the enlarged preview or the inspector. |

**List** works without WebGL 2. If the browser blocks the layout worker, Spyder distributes the images evenly in 3D and keeps the similarity links.

## Verify changes

```sh
pnpm test:run
pnpm run lint
pnpm run build
pnpm exec playwright install chromium
pnpm test:e2e
```

The browser tests build into a temporary directory and use Vite Preview on `localhost:4173` with a simulated API.

To test against the local V4 service, configure the local API origin and run `pnpm test:live`. This test uses `localhost:3000` and requires a running API, a populated V4 index, and all nine sources, including `safebooru`. It uploads a test PNG and replaces corpus images before the browser displays them. The test leaves the API running.

## Project language

Use English for code, comments, interface text, tests, documentation, and file names.
