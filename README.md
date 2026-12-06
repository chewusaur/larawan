# larawan

A browser-based photobooth for capturing and downloading your own photo strips.

## Run locally

Open `index.html` in a browser using a local web server, or serve this folder from
GitHub Pages. Webcam access requires a secure context: HTTPS on GitHub Pages or
`localhost` during local development. No build step or dependencies are required.

## Use the photobooth

1. Select the number of photos, countdown duration, and strip frame.
2. Choose **Enable camera** and allow camera access.
3. Choose **Take my photos** and pose for each countdown. The browser keeps a short rolling preview buffer for each shot.
4. Choose stickers and tap the strip to place them; undo stickers as needed.
5. Add a caption and font. Switch between the static strip and Live Photo preview, then download either version or retake the strip.

Shutter sound is optional and can be toggled on or off. Photos are processed in
the browser and are not uploaded. Live Photo downloads use WebM or MP4 when
supported, with a self-contained looping HTML animation fallback.
