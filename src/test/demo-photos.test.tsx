import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
const { authValue } = vi.hoisted(() => ({ authValue: { user: { id: 'demo-user' }, isDemo: true, authReady: true } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/demoFixture', () => ({ EMPTY_FIXTURE: false, STRESS_FIXTURE: false, buildStressMoments: () => [], SESSIONS_FIXTURE: false, buildSessionMoments: () => [], TRAVEL_FIXTURE: false, buildTravelMoments: () => [], PLACES_FIXTURE: false, buildPlacesMoments: () => [] }));

import { useMoments } from '@/hooks/useMoments';

describe('demo photos', () => {
  it('shows a different picture on each demo moment that has one', async () => {
    const { result } = renderHook(() => useMoments());
    await waitFor(() => expect(result.current.moments.length).toBeGreaterThan(0));
    const real = result.current.moments
      .filter(m => !m.tags?.includes('keepsake'))
      .flatMap(m => m.photos);
    expect(real.length).toBeGreaterThanOrEqual(5);
    expect(new Set(real).size).toBe(real.length);
  });
});
