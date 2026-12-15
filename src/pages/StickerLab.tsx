import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ClipboardPaste, Download, ImagePlus, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { buildSticker, stickerMargin, DEFAULT_STICKER_OPTIONS, type PixelBuffer } from '@/lib/sticker/composite';
import {
  alphaIfAlreadyCutOut,
  labelComponents,
  maskFromAlpha,
  selectComponents,
  significantComponents,
  type Components,
} from '@/lib/sticker/mask';
import { segmentImage, type SegmentProgress } from '@/lib/sticker/segment';
import { cropToContent, drawPixels, loadPhoto, pixelsToPngBlob, resolveInkColor, type LoadedPhoto } from '@/lib/sticker/image';

// Local-only prototype: photo -> cut-out -> hand-drawn die-cut sticker.
// Everything stays in memory in this tab; nothing is uploaded or stored.

type Stage = 'idle' | 'working' | 'ready' | 'error';
type Backdrop = 'checker' | 'paper';

interface Cutout {
  photo: PixelBuffer;
  alpha: Uint8ClampedArray;
  components: Components;
  /** Component ids the user can toggle. */
  choices: number[];
}

function progressLabel(p: SegmentProgress | null): string {
  if (!p) return 'Reading photo';
  if (p.phase === 'loading-library') return 'Loading the cut-out tool';
  if (p.phase === 'downloading-model') {
    return p.percent === null ? 'Downloading model (first time only)' : `Downloading model, ${p.percent}% (first time only)`;
  }
  return 'Cutting out';
}

function composeSticker(cutout: Cutout, selected: ReadonlySet<number>, seed: number, border: boolean): PixelBuffer {
  const { photo, alpha, components } = cutout;
  const data = new Uint8ClampedArray(photo.data);
  for (let i = 0; i < photo.width * photo.height; i++) {
    const label = components.labels[i];
    // Selected objects keep the model's alpha; others are hidden here and shown as a ghost by the page.
    data[i * 4 + 3] = selected.has(label) ? alpha[i] : 0;
  }
  const cut = { width: photo.width, height: photo.height, data };
  return border ? buildSticker(cut, { seed, ink: resolveInkColor() }) : padPixels(cut, stickerMargin(DEFAULT_STICKER_OPTIONS));
}

/** Plain cut-out: the object on a transparent canvas, same layout as the sticker. */
function padPixels(src: PixelBuffer, pad: number): PixelBuffer {
  const width = src.width + pad * 2;
  const height = src.height + pad * 2;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < src.height; y++) {
    data.set(src.data.subarray(y * src.width * 4, (y + 1) * src.width * 4), ((y + pad) * width + pad) * 4);
  }
  return { width, height, data };
}

export default function StickerLab() {
  const [stage, setStage] = useState<Stage>('idle');
  const [progress, setProgress] = useState<SegmentProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cutout, setCutout] = useState<Cutout | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [seed, setSeed] = useState(1);
  const [border, setBorder] = useState(true);
  const [backdrop, setBackdrop] = useState<Backdrop>('checker');
  const [fileName, setFileName] = useState('sticker');
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const photoRef = useRef<LoadedPhoto | null>(null);
  const runId = useRef(0);

  useEffect(
    () => () => {
      if (photoRef.current) URL.revokeObjectURL(photoRef.current.url);
    },
    [],
  );

  const margin = useMemo(() => stickerMargin(DEFAULT_STICKER_OPTIONS), []);

  const sticker = useMemo(() => {
    if (!cutout) return null;
    return composeSticker(cutout, selected, seed, border);
  }, [cutout, selected, seed, border]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sticker || !cutout) return;
    // Ghost of the objects that are not selected, so they can be tapped back in.
    const ghost = new Uint8ClampedArray(sticker.data);
    const { photo, components } = cutout;
    for (let y = 0; y < photo.height; y++) {
      for (let x = 0; x < photo.width; x++) {
        const pi = y * photo.width + x;
        const label = components.labels[pi];
        if (label === 0 || selected.has(label) || !cutout.choices.includes(label)) continue;
        const si = ((y + margin) * sticker.width + (x + margin)) * 4;
        for (let c = 0; c < 3; c++) ghost[si + c] = photo.data[pi * 4 + c];
        ghost[si + 3] = Math.round(cutout.alpha[pi] * 0.3);
      }
    }
    drawPixels(canvas, { width: sticker.width, height: sticker.height, data: ghost });
  }, [sticker, cutout, selected, margin]);

  const onPick = useCallback(async (file: Blob, name = 'sticker') => {
    const id = ++runId.current;
    setStage('working');
    setError(null);
    setCutout(null);
    setProgress(null);
    setFileName((file instanceof File ? file.name : name).replace(/\.[^.]+$/, '') || 'sticker');
    try {
      const photo = await loadPhoto(file);
      if (photoRef.current) URL.revokeObjectURL(photoRef.current.url);
      photoRef.current = photo;
      // Already cut out (a subject copied from Photos, a transparent PNG): keep its own edges, skip the model.
      const own = alphaIfAlreadyCutOut(photo.pixels.data);
      const result = own
        ? { width: photo.pixels.width, height: photo.pixels.height, alpha: own }
        : await segmentImage({
          imageUrl: photo.url,
          onProgress: (p) => {
            if (id === runId.current) setProgress(p);
          },
        });
      if (id !== runId.current) return;
      if (result.width !== photo.pixels.width || result.height !== photo.pixels.height) {
        throw new Error('The model returned a different image size');
      }
      const components = labelComponents(maskFromAlpha(rgbaFromAlpha(result.alpha), result.width, result.height));
      const choices = significantComponents(components);
      if (choices.length === 0) {
        setStage('error');
        setError('No clear object found in this photo. Try a closer shot with the object in the middle.');
        return;
      }
      setCutout({ photo: photo.pixels, alpha: result.alpha, components, choices });
      setSelected(new Set(choices.length > 1 ? [largestOf(components, choices)] : choices));
      setSeed(1);
      setStage('ready');
    } catch (err) {
      if (id !== runId.current) return;
      setStage('error');
      setError(err instanceof Error ? err.message : 'Something went wrong while cutting out the photo.');
    }
  }, []);

  // Paste an image anywhere on the page (Cmd/Ctrl+V), e.g. a subject copied from Photos.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'));
      const file = item?.getAsFile();
      if (!file) return;
      e.preventDefault();
      void onPick(file, 'pasted');
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [onPick]);

  const canReadClipboard = typeof navigator !== 'undefined' && typeof navigator.clipboard?.read === 'function';
  const onPasteButton = async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) {
          void onPick(await item.getType(type), 'pasted');
          return;
        }
      }
      setStage('error');
      setError('No image on the clipboard. Copy a photo or a lifted subject first.');
    } catch {
      setStage('error');
      setError('Could not read the clipboard. Try Cmd/Ctrl+V on this page instead.');
    }
  };

  const onCanvasTap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!cutout || cutout.choices.length < 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = sticker ? sticker.width / rect.width : 1;
    const x = Math.round((e.clientX - rect.left) * sx) - margin;
    const y = Math.round((e.clientY - rect.top) * sx) - margin;
    const { photo, components } = cutout;
    if (x < 0 || y < 0 || x >= photo.width || y >= photo.height) return;
    const label = components.labels[y * photo.width + x];
    if (!cutout.choices.includes(label)) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(label)) {
        if (next.size > 1) next.delete(label);
      } else next.add(label);
      return next;
    });
  };

  const onDownload = async () => {
    if (!sticker) return;
    setBusy(true);
    try {
      const blob = await pixelsToPngBlob(cropToContent(sticker));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${fileName}-sticker.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Could not create the PNG. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const previewStyle =
    backdrop === 'checker'
      ? {
          backgroundImage:
            'conic-gradient(hsl(var(--muted)) 25%, hsl(var(--background)) 0 50%, hsl(var(--muted)) 0 75%, hsl(var(--background)) 0)',
          backgroundSize: '20px 20px',
        }
      : { backgroundColor: 'hsl(var(--surface-cream-shell))' };

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex max-w-md flex-col gap-4 px-4 py-6">
        <header className="flex items-center gap-3">
          <Link to="/" aria-label="Back" className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="font-handwriting text-xl">Sticker lab</h1>
            <p className="text-sm text-muted-foreground">Prototype. Runs in your browser, nothing is saved or uploaded.</p>
          </div>
        </header>

        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-card px-4 py-6 text-sm hover:bg-muted">
          <ImagePlus className="h-5 w-5" />
          <span>{stage === 'idle' ? 'Pick or take a photo' : 'Pick another photo'}</span>
          <input
            type="file"
            accept="image/*"
            data-testid="sticker-file"
            className="sr-only"
            disabled={stage === 'working'}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onPick(f);
              e.target.value = '';
            }}
          />
        </label>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {canReadClipboard && (
            <Button variant="outline" onClick={() => void onPasteButton()} disabled={stage === 'working'}>
              <ClipboardPaste className="mr-2 h-4 w-4" />
              Paste image
            </Button>
          )}
          <span>Or press Cmd/Ctrl+V. A subject copied from Photos keeps its own edges.</span>
        </div>

        {stage === 'working' && (
          <div role="status" aria-live="polite" className="flex flex-col gap-2">
            <p className="text-sm">{progressLabel(progress)}</p>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div
                className={
                  progress?.percent == null
                    ? 'h-full w-1/3 rounded-full bg-primary motion-safe:animate-pulse'
                    : 'h-full rounded-full bg-primary'
                }
                style={progress?.percent == null ? undefined : { width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}

        {stage === 'error' && error && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </p>
        )}

        {stage === 'ready' && sticker && cutout && (
          <section className="flex flex-col gap-3" aria-label="Sticker preview">
            <div className="overflow-hidden rounded-lg border border-border p-2" style={previewStyle} data-testid="sticker-stage">
              <canvas
                ref={canvasRef}
                data-testid="sticker-preview"
                aria-label="Sticker preview"
                className="mx-auto block h-auto max-h-[60vh] w-full object-contain"
                onPointerUp={onCanvasTap}
              />
            </div>
            {cutout.choices.length > 1 && (
              <p className="text-sm text-muted-foreground">
                {cutout.choices.length} objects found. Tap one in the preview to add or remove it.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={onDownload} disabled={busy}>
                <Download className="mr-2 h-4 w-4" />
                Download PNG
              </Button>
              <Button variant="outline" aria-pressed={border} onClick={() => setBorder((b) => !b)}>
                {border ? 'No border' : 'Sticker border'}
              </Button>
              {border && (
              <Button variant="outline" onClick={() => setSeed((s) => s + 1)}>
                <RefreshCw className="mr-2 h-4 w-4" />
                Redraw outline
              </Button>
              )}
              <Button variant="ghost" onClick={() => setBackdrop((b) => (b === 'checker' ? 'paper' : 'checker'))}>
                {backdrop === 'checker' ? 'Paper background' : 'Checkerboard'}
              </Button>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function rgbaFromAlpha(alpha: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(alpha.length * 4);
  for (let i = 0; i < alpha.length; i++) out[i * 4 + 3] = alpha[i];
  return out;
}

function largestOf(c: Components, ids: number[]): number {
  return ids.reduce((best, id) => (c.areas[id] > c.areas[best] ? id : best), ids[0]);
}
