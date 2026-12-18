import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { trackEvent } from '@/lib/analytics';
import { BrandLogo } from '@/components/BrandLogo';
import { useLanguage } from '@/hooks/useLanguage';

// One job: show what the journal looks like and get a visitor into it.
// Chrome and headings use the handwriting face, body copy the serif.

const steps = [
  { number: '1', titleKey: 'landing.step.plan.title', bodyKey: 'landing.step.plan.body' },
  { number: '2', titleKey: 'landing.step.live.title', bodyKey: 'landing.step.live.body' },
  { number: '3', titleKey: 'landing.step.capture.title', bodyKey: 'landing.step.capture.body' },
  { number: '4', titleKey: 'landing.step.revisit.title', bodyKey: 'landing.step.revisit.body' },
];

const outcomeKeys = [
  ['landing.outcome.1.title', 'landing.outcome.1.body'],
  ['landing.outcome.2.title', 'landing.outcome.2.body'],
  ['landing.outcome.3.title', 'landing.outcome.3.body'],
];

const faqKeys = [
  ['landing.faq.medical.q', 'landing.faq.medical.a'],
  ['landing.faq.free.q', 'landing.faq.free.a'],
  ['landing.faq.data.q', 'landing.faq.data.a'],
  ['landing.faq.demo.q', 'landing.faq.demo.a'],
];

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

          <figure className="mx-auto w-full max-w-[19rem] md:max-w-none">
            <img
              src="/landing/recap-day.webp"
              width={780}
              height={1330}
              alt={t('landing.journal.shotAlt')}
              fetchPriority="high"
              decoding="async"
              className="mx-auto w-full rounded-2xl shadow-[0_30px_60px_-30px_rgb(0_0_0/0.55)] md:max-w-[20rem]"
            />
            <figcaption className="mt-3 text-center font-handwriting text-base text-muted-foreground">
              {t('landing.journal.shotCaption')}
            </figcaption>
          </figure>
        </section>

        <section className="mx-auto max-w-5xl px-5 pb-20 sm:px-8">
          <h2 className="font-handwriting text-3xl font-semibold">{t('landing.how.h2.journal')}</h2>
          <ol className="mt-8 grid gap-x-12 gap-y-8 sm:grid-cols-2">
            {steps.map((step) => (
              <li key={step.number} className="flex gap-4">
                <span aria-hidden className="font-handwriting text-3xl leading-none text-primary">{step.number}</span>
                <div>
                  <h3 className="font-handwriting text-xl font-semibold">{t(step.titleKey)}</h3>
                  <p className="mt-1.5 leading-7 text-muted-foreground">{t(step.bodyKey)}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto max-w-5xl px-5 pb-20 sm:px-8">
          <h2 className="font-handwriting text-3xl font-semibold">{t('landing.promise.h3')}</h2>
          <ul className="mt-8 grid gap-8 sm:grid-cols-3">
            {outcomeKeys.map(([titleKey, bodyKey]) => (
              <li key={titleKey}>
                <h3 className="font-handwriting text-xl font-semibold">{t(titleKey)}</h3>
                <p className="mt-1.5 leading-7 text-muted-foreground">{t(bodyKey)}</p>
              </li>
            ))}
          </ul>
          <p className="mt-10 max-w-2xl leading-7 text-muted-foreground">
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
