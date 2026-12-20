import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { trackEvent } from '@/lib/analytics';
import { BrandLogo } from '@/components/BrandLogo';
import { useLanguage } from '@/hooks/useLanguage';
import { WashiTape } from '@/components/profile/journalBits';

// One job: show what the journal looks like and get a visitor into it.
// Chrome and headings use the handwriting face, body copy the serif.

// Three real screens from the demo, taped in like pages of the journal, each
// with one plain handwritten line (owner: the numbered steps and the three
// abstract "outcome" columns read as AI-written).
const pages = [
  { src: '/landing/plan-day.webp', width: 780, height: 956, captionKey: 'landing.page.plan', altKey: 'landing.page.plan.alt', tilt: -1.6 },
  { src: '/landing/month-prints.webp', width: 780, height: 806, captionKey: 'landing.page.month', altKey: 'landing.page.month.alt', tilt: 1.4 },
  { src: '/landing/globe-stamps.webp', width: 780, height: 1040, captionKey: 'landing.page.map', altKey: 'landing.page.map.alt', tilt: -1 },
];

const faqKeys = [
  ['landing.faq.medical.q', 'landing.faq.medical.a'],
  ['landing.faq.free.q', 'landing.faq.free.a'],
  ['landing.faq.data.q', 'landing.faq.data.a'],
  ['landing.faq.demo.q', 'landing.faq.demo.a'],
];

/** A screenshot taped onto the page: paper rim, a strip of tape, a slight tilt. */
function TapedShot({ src, width, height, alt, tilt, priority = false }: { src: string; width: number; height: number; alt: string; tilt: number; priority?: boolean }) {
  return (
    <div className="relative mx-auto w-full max-w-[19rem] motion-reduce:!rotate-0" style={{ transform: `rotate(${tilt}deg)` }}>
      <WashiTape className="-top-2 left-1/2 -ml-7" rotate={tilt > 0 ? -4 : 4} />
      <div className="rounded-sm bg-card p-1.5 shadow-[0_18px_40px_-24px_hsl(var(--foreground)/0.45)] ring-1 ring-border">
        <img
          src={src}
          width={width}
          height={height}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : undefined}
          decoding="async"
          className="block w-full rounded-[2px]"
        />
      </div>
    </div>
  );
}

export default function Landing() {
  const navigate = useNavigate();
  const { t } = useLanguage();

  useEffect(() => {
    trackEvent('landing_page_view', { page: '/' });
  }, []);

  const handleStart = () => {
    trackEvent('landing_cta_clicked', { cta: 'start_free', page: '/' });
    navigate('/auth?mode=signup');
  };

  const handleDemo = () => {
    trackEvent('landing_cta_clicked', { cta: 'open_demo', page: '/' });
    navigate('/demo-app');
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground antialiased selection:bg-primary/25">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4 sm:px-8">
        <div className="flex items-center gap-3">
          <BrandLogo alt="Evidence of Life" className="h-9 w-9" />
          <span className="font-handwriting text-lg">Evidence of life</span>
        </div>
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="rounded-md px-1 font-handwriting text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('landing.cta.signIn')}
        </button>
      </header>

      <main>
        <section className="mx-auto grid max-w-5xl items-center gap-10 px-5 pb-16 pt-6 sm:px-8 md:grid-cols-[1.1fr_0.9fr] md:gap-14 md:pb-24 md:pt-12">
          <div className="text-center md:text-left">
            <h1 className="font-handwriting text-balance text-4xl font-semibold leading-[1.15] sm:text-5xl">
              {t('landing.journal.title')}
            </h1>
            <p className="mx-auto mt-5 max-w-md text-pretty text-lg leading-8 text-muted-foreground md:mx-0">
              {t('landing.journal.sub')}
            </p>

            <div className="mt-8 flex flex-col items-center gap-3 md:items-start">
              <Button size="lg" className="group w-full font-handwriting text-base sm:w-auto" onClick={handleStart}>
                {t('landing.cta.createAccount')}
                <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
              </Button>
              <button
                type="button"
                onClick={handleDemo}
                className="rounded-md font-handwriting text-sm text-muted-foreground underline decoration-primary/60 underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t('landing.cta.demoLink')}
              </button>
            </div>

            <p className="mt-6 text-sm text-muted-foreground">{t('landing.hero.note')}</p>
          </div>

          <figure className="mx-auto w-full max-w-[19rem] md:max-w-[20rem]">
            <TapedShot src="/landing/recap-day.webp" width={780} height={1330} alt={t('landing.journal.shotAlt')} tilt={1.2} priority />
            <figcaption className="mt-4 text-center font-handwriting text-base text-muted-foreground">
              {t('landing.journal.shotCaption')}
            </figcaption>
          </figure>
        </section>

        <section className="mx-auto max-w-5xl px-5 pb-20 sm:px-8">
          <h2 className="font-handwriting text-3xl font-semibold">{t('landing.pages.h2')}</h2>
          <ul className="mt-10 grid gap-x-10 gap-y-14 md:grid-cols-3">
            {pages.map((page) => (
              <li key={page.src}>
                <figure>
                  <TapedShot src={page.src} width={page.width} height={page.height} alt={t(page.altKey)} tilt={page.tilt} />
                  <figcaption className="mx-auto mt-5 max-w-[19rem] font-handwriting text-lg leading-7 text-foreground/90">
                    {t(page.captionKey)}
                  </figcaption>
                </figure>
              </li>
            ))}
          </ul>
          <p className="mt-16 max-w-2xl leading-7 text-muted-foreground">
            <span className="font-handwriting text-foreground">{t('landing.private.title')}.</span>{' '}
            {t('landing.private.body')}
          </p>
        </section>

        <section className="mx-auto max-w-3xl px-5 pb-20 sm:px-8">
          <h2 className="font-handwriting text-3xl font-semibold">{t('landing.faq.h2')}</h2>
          <dl className="mt-8 space-y-6">
            {faqKeys.map(([qKey, aKey]) => (
              <div key={qKey}>
                <dt className="font-handwriting text-lg font-semibold">{t(qKey)}</dt>
                <dd className="mt-1.5 leading-7 text-muted-foreground">{t(aKey)}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mx-auto max-w-5xl px-5 pb-24 text-center sm:px-8">
          <h2 className="font-handwriting text-3xl font-semibold sm:text-4xl">{t('landing.final.h2')}</h2>
          <div className="mt-6 flex flex-col items-center gap-3">
            <Button size="lg" className="group w-full font-handwriting text-base sm:w-auto" onClick={handleStart}>
              {t('landing.cta.createAccount')}
              <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
            </Button>
            <button
              type="button"
              onClick={handleDemo}
              className="rounded-md font-handwriting text-sm text-muted-foreground underline decoration-primary/60 underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t('landing.cta.demoLink')}
            </button>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-5xl items-center justify-between px-5 py-8 sm:px-8">
        <span className="font-handwriting text-sm text-muted-foreground">Evidence of life</span>
        <p className="text-sm text-muted-foreground">© {new Date().getFullYear()} Evidence of Life</p>
      </footer>
    </div>
  );
}
