import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SlidingSegmented } from '@/components/SlidingSegmented';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useLanguage } from '@/hooks/useLanguage';
import { canvasToPngBlob, drawPostcardToCanvas, loadPostcardImage } from '@/lib/postcard/browser';
import type { PostcardLang } from '@/lib/postcard/labels';
import type { PostcardTemplateId } from '@/lib/postcard/templates';

export interface PostcardRequest {
  /** The moment id (seeds the torn edge). */
  id: string;
  /** The moment's first photo: a storage path, URL or data URL. */
  photoSrc: string;
  /** The photo is a transparent keepsake cut-out. */
  isCutout: boolean;
  lang: PostcardLang;
  title?: string;
  place?: string;
  dateText: string;
  year?: string;
}

/**
 * The postcard preview: drawn on a canvas from the moment the page already has
 * (no model, no new query), with Save (PNG download) and Share (only where the
 * browser can share a file).
 */
export default function PostcardSheet({ request, onClose }: { request: PostcardRequest | null; onClose: () => void }) {
  const { t } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [template, setTemplate] = useState<PostcardTemplateId>('paper-riso');
  const [state, setState] = useState<'drawing' | 'ready' | 'failed'>('drawing');
  const canShare = useMemo(() => {
    try {
      return typeof navigator !== 'undefined' && !!navigator.share && !!navigator.canShare?.({ files: [new File([], 'p.png', { type: 'image/png' })] });
    } catch {
      return false;
    }
  }, []);

  // The badge needs the keepsake's cut-out; a plain photo only ever gets the postcard.
  const canBadge = !!request?.isCutout;
  const activeTemplate: PostcardTemplateId = canBadge ? template : 'paper-riso';

  useEffect(() => {
    setTemplate('paper-riso');
  }, [request]);

  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    let release: (() => void) | undefined;
    setState('drawing');
    (async () => {
      try {
        const img = await loadPostcardImage(request.photoSrc);
        release = img.release;
        if (cancelled || !canvasRef.current) return;
        await drawPostcardToCanvas(canvasRef.current, {
          id: request.id,
          lang: request.lang,
          title: request.title,
          place: request.place,
          dateText: request.dateText,
          year: request.year,
          photo: img,
          isCutout: request.isCutout,
        }, activeTemplate);
        if (!cancelled) setState('ready');
      } catch {
        if (!cancelled) setState('failed');
      }
    })();
    return () => {
      cancelled = true;
      release?.();
    };
  }, [request, activeTemplate]);

  const fileName = `${activeTemplate === 'enamel-badge' ? 'badge' : 'postcard'}-${(request?.id ?? 'moment').slice(0, 8)}.png`;
  const save = async () => {
    if (!canvasRef.current) return;
    const blob = await canvasToPngBlob(canvasRef.current);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const share = async () => {
    if (!canvasRef.current) return;
    const blob = await canvasToPngBlob(canvasRef.current);
    try {
      await navigator.share({ files: [new File([blob], fileName, { type: 'image/png' })], title: request?.title });
    } catch {
      /* the person closed the share sheet */
    }
  };

  return (
    <Dialog open={!!request} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-testid="postcard-sheet" className="max-h-[94dvh] max-w-md gap-3 overflow-y-auto p-4">
        <DialogHeader>
          <DialogTitle className="font-handwriting text-title3 font-normal">{t(activeTemplate === 'enamel-badge' ? 'postcard.badgeTitle' : 'postcard.title')}</DialogTitle>
          <DialogDescription className="text-footnote">{t(activeTemplate === 'enamel-badge' ? 'postcard.badgeHint' : 'postcard.hint')}</DialogDescription>
        </DialogHeader>
        {canBadge && (
          <div className="flex justify-center">
            <SlidingSegmented<PostcardTemplateId>
              ariaLabel={t('postcard.template')}
              value={activeTemplate}
              buttonClassName="px-3.5 py-1 text-subhead"
              options={[
                { value: 'paper-riso', label: t('postcard.templatePostcard'), testId: 'postcard-template-postcard', onSelect: () => setTemplate('paper-riso') },
                { value: 'enamel-badge', label: t('postcard.templateBadge'), testId: 'postcard-template-badge', onSelect: () => setTemplate('enamel-badge') },
              ]}
            />
          </div>
        )}
        <div className="relative mx-auto aspect-[3/4] w-[min(100%,calc(56dvh*0.75))] overflow-hidden rounded-[3px] bg-muted/40 shadow-[0_1px_2px_hsl(var(--foreground)/0.18)]">
          <canvas
            ref={canvasRef}
            data-testid="postcard-canvas"
            data-state={state}
            data-template={activeTemplate}
            role="img"
            aria-label={t('postcard.preview')}
            className="block h-full w-full"
          />
          {state === 'drawing' && <p className="absolute inset-0 grid place-items-center text-footnote text-muted-foreground">{t('postcard.making')}</p>}
          {state === 'failed' && <p className="absolute inset-0 grid place-items-center px-6 text-center text-footnote text-muted-foreground">{t('postcard.failed')}</p>}
        </div>
        <div className="flex justify-center gap-2">
          <Button type="button" size="sm" data-testid="postcard-save" disabled={state !== 'ready'} onClick={() => void save()}>
            <Download size={16} className="mr-1.5" />
            {t('postcard.save')}
          </Button>
          {canShare && (
            <Button type="button" size="sm" variant="outline" data-testid="postcard-share" disabled={state !== 'ready'} onClick={() => void share()}>
              <Share2 size={16} className="mr-1.5" />
              {t('postcard.share')}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
