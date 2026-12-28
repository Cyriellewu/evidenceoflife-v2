import { useEffect, useMemo, useRef, useState } from 'react';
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
  // `?lang=zh` shows the demo chrome in Chinese instead (e2e and screenshots), also unsaved.
  const langBeforeDemoRef = useRef<Lang | null>(null);
  const [demoLang] = useState<Lang>(() => (new URLSearchParams(window.location.search).get('lang') === 'zh' ? 'zh' : 'en'));
  useEffect(() => {
    if (!authReady || loading) return;
    if (lang !== demoLang) {
      langBeforeDemoRef.current ??= lang;
      setLang(demoLang, { persist: false });
    }
  }, [authReady, loading, lang, setLang, demoLang]);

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
    // The strip and the app shell share one viewport-high column on every width,
    // so the shell (h-screen on its own) does not push the document 1 strip taller.
    // Desktop used to float a fixed pill over the page, which covered page titles.
    <div className="demo-frame relative flex h-screen flex-col overflow-hidden [&>.nav-shell]:h-auto [&>.nav-shell]:min-h-0 [&>.nav-shell]:flex-1 [&_.sidenav-rail]:h-full">
      {!isEmbedded && (
        <>
          {/* Thin in-flow strip above the app so it never covers a header,
              title or date (demo chrome must not sit over the UI). */}
          <div className="nav-demo-strip flex items-center gap-2 border-b border-border/40 bg-background px-4 py-1.5 pt-[calc(env(safe-area-inset-top)+0.375rem)] md:px-6">
            <p className="min-w-0 flex-1 truncate text-caption text-muted-foreground">
              <span className="font-medium text-foreground">Public demo</span>
              <span className="mx-1.5 text-muted-foreground/40">·</span>
              Sample data, not saved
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
