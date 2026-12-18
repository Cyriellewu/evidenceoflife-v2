"""Cut-out server for Evidence of Life keepsakes (Hugging Face Gradio Space).

API: the Gradio endpoint `cutout` takes one image and returns a PNG with a
transparent background.

Privacy: images are processed in memory only. Nothing is saved by this code (Gradio's temporary working copies are deleted within minutes) and
nothing about an image (name, size, content) is logged.
"""

import os

import gradio as gr
import onnxruntime as ort
from PIL import Image, ImageOps
from rembg import new_session, remove

MODEL = os.environ.get("CUTOUT_MODEL", "isnet-general-use")
MAX_EDGE = 1024
MAX_PIXELS = 40_000_000  # refuse huge inputs before they are decoded into memory
MAX_UPLOAD_BYTES = 10 * 1024 * 1024

Image.MAX_IMAGE_PIXELS = MAX_PIXELS

# Load the model once at startup (it is downloaded on the first boot).
session = new_session(MODEL)
# rembg builds its ONNX session with default options. A leaner one (no memory
# arena, 2 threads) roughly halves peak RAM on the free 2 vCPU CPU Space.
_opts = ort.SessionOptions()
_opts.enable_cpu_mem_arena = False
_opts.enable_mem_pattern = False
_opts.intra_op_num_threads = 2
session.inner_session = ort.InferenceSession(
    str(session.__class__.download_models()), sess_options=_opts, providers=["CPUExecutionProvider"]
)


def cutout(image: Image.Image) -> Image.Image:
    if image is None:
        raise gr.Error("No image received")
    img = ImageOps.exif_transpose(image).convert("RGB")
    if max(img.size) > MAX_EDGE:
        scale = MAX_EDGE / max(img.size)
        img = img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS)
    return remove(img, session=session)  # RGBA, same size as the (downscaled) input


demo = gr.Interface(
    fn=cutout,
    inputs=gr.Image(type="pil", label="Photo", sources=["upload"]),
    outputs=gr.Image(type="pil", format="png", image_mode="RGBA", label="Cut-out"),
    api_name="cutout",
    flagging_mode="never",  # never keep what people send
    delete_cache=(300, 300),  # Gradio's temporary copies are removed after 5 minutes
    title="Evidence of Life cut-out",
    description="Removes the background of a photo. Photos are not stored.",
)

if __name__ == "__main__":
    demo.queue(max_size=8, default_concurrency_limit=1).launch(
        max_file_size=MAX_UPLOAD_BYTES, show_api=True
    )
