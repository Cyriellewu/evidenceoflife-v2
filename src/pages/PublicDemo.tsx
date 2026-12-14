import { useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage, type Lang } from '@/hooks/useLanguage';
import { trackEvent } from '@/lib/analytics';
import Index from './Index';

export default function PublicDemo() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, isDemo, enterDemo, signOut, authReady, loading } = useAuth();
  const { lang, setLang } = useLanguage();
  const isEmbedded = searchParams.get('embed') === '1';
  const isDemoUserReady = isDemo && user?.id === 'demo-user-000';

  useEffect(() => {
    if (!authReady || loading) return;

    if (!isDemoUserReady) {
      enterDemo();
      trackEvent('landing_page_view', {
        page: isEmbedded ? '/demo-app?embed=1' : '/demo-app',
        mode: 'public_demo',
      });
    }
  }, [authReady, loading, isDemoUserReady, enterDemo, isEmbedded]);

  // The demo's sample data is English, so show it in English for this visit
  // only. Persisting the switch used to flip every later visit (including the
  // landing page, which embeds this route) to English for good.
  const langBeforeDemoRef = useRef<Lang | null>(null);
  useEffect(() => {
    if (!authReady || loading) return;
    if (lang !== 'en') {
      langBeforeDemoRef.current ??= lang;
      setLang('en', { persist: false });
    }
  }, [authReady, loading, lang, setLang]);

  useEffect(() => () => {
    const stored = localStorage.getItem('app-language');
    const restore = stored === 'en' || stored === 'zh' ? stored : langBeforeDemoRef.current;
    if (restore) setLang(restore, { persist: false });
    // Runs once on unmount; the persist:false path doesn't read stale state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isReady = useMemo(() => authReady && !loading && isDemoUserReady, [authReady, loading, isDemoUserReady]);

  const handleAuth = async () => {
    trackEvent('landing_cta_clicked', {
      // cta id kept for series continuity; the button now says "Sign up".
      cta: 'sign_in_from_demo_banner',
      label: 'sign_up',
    });

    if (isDemo) {
      await signOut();
    }

    navigate('/auth?mode=signup');
  };

  if (!isReady) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <span className="text-muted-foreground">Preparing demo...</span>
      </div>
    );
  }

  return (
    // Phone: the strip and the app shell share one viewport-high column, so the
    // shell (h-screen on its own) does not push the document 1 strip taller and
    // let the page itself scroll (which slid the top bar away).
    <div className="demo-frame relative min-h-screen max-md:flex max-md:h-screen max-md:flex-col max-md:overflow-hidden">
      {!isEmbedded && (
        <>
          {/* Phone: thin in-flow strip above the app so it never covers the
              header switcher or the date. */}
          <div className="nav-demo-strip flex items-center gap-2 border-b border-border/40 bg-background px-4 py-1.5 pt-[calc(env(safe-area-inset-top)+0.375rem)] md:hidden">
            <p className="min-w-0 flex-1 truncate text-caption text-muted-foreground">
              <span className="font-medium text-foreground">Public demo</span>
              <span className="mx-1.5 text-muted-foreground/40">·</span>
              Sample data, not saved
            </p>
            <Button size="sm" className="h-7 shrink-0 rounded-full px-3 text-xs" onClick={handleAuth}>
              Sign up
            </Button>
          </div>
          {/* Desktop: compact pill centered in the top margin, clear of
              per-page header actions on both sides. */}
          <div className="fixed left-1/2 top-3 z-[135] hidden -translate-x-1/2 items-center gap-2 rounded-full border border-primary/15 bg-background/90 py-1 pl-3 pr-1 shadow-[0_14px_40px_-24px_rgba(74,46,29,0.42)] backdrop-blur-md md:flex">
            <p className="text-caption text-muted-foreground" title="Sample data only, not saved to any account.">
              <span className="font-medium text-foreground">Public demo</span>
              <span className="hidden xl:inline"><span className="mx-1.5 text-muted-foreground/40">·</span>Sample data, not saved</span>
            </p>
            <Button size="sm" className="h-7 shrink-0 rounded-full px-3 text-xs" onClick={handleAuth}>
              Sign up
            </Button>
          </div>
        </>
      )}

      <Index publicDemo />
    </div>
  );
}
