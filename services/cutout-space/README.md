---
title: Evidence of Life cut-out
emoji: ✂️
colorFrom: gray
colorTo: yellow
sdk: gradio
sdk_version: 5.50.0
app_file: app.py
pinned: false
license: mit
---

# Cut-out server

A tiny background-removal API for the "Cut out" keepsake feature in Evidence of
Life. It runs [rembg](https://github.com/danielgatis/rembg) with the
`isnet-general-use` model (DIS ISNet, Apache-2.0) on a free Hugging Face Gradio
Space (CPU), so phones never have to run the model themselves.

- Gradio endpoint `cutout`: one image in, a PNG with a transparent background out (`POST /gradio_api/call/cutout`).
- Photos larger than 10 MB are rejected; the longest side is scaled down to 1024 px before the model runs.
- Images are handled in memory only. Nothing is kept: Gradio's temporary working copies are deleted within minutes, and image content is never logged.
- No login and no CORS setup: the Gradio API can be called from any web page.

## Deploy it (about 10 minutes, free)

1. Create a free account at <https://huggingface.co/join> and sign in.
2. Create a Space (<https://huggingface.co/new-space>) with the **Gradio** SDK, **Blank** template, **CPU basic (free)**, and **Public** visibility (a private Space cannot be called from a browser).
3. Add the three files from this folder (`README.md`, `app.py`, `requirements.txt`) to the Space: on the Space page choose **Files** > **Add file** > **Upload files**, drag them in, and **Commit changes to main**. The README must keep its `---` header at the top.
4. The Space builds (a few minutes the first time: it installs packages, then downloads the model when it starts). Wait until the status says **Running**.
5. Your Space URL is `https://<your-username>-<space-name>.hf.space`. Open it in a browser; you should see a small "Evidence of Life cut-out" page where you can try a photo.
6. In Vercel, open the project > **Settings** > **Environment Variables**, add `VITE_CUTOUT_API_URL` with the Space URL (no trailing slash), then **Redeploy** (Vite reads it at build time).

Free Spaces go to sleep after about 48 hours without traffic. The first cut-out after a sleep can take up to a minute while the Space wakes up; the app shows "waking the server" during that time and keeps the photo as a normal photo if it takes too long.

## Run it locally

```sh
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt "gradio==5.50.0"
python app.py            # http://127.0.0.1:7860
```

The model is chosen with the `CUTOUT_MODEL` variable (default `isnet-general-use`).
`birefnet-general-lite` (MIT) cuts edges more cleanly but measured about 7 to 12 GB of RAM and 20+ seconds per photo on CPU, which is too heavy for a free Space, so it is not the default.
