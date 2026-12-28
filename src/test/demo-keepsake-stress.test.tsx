import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', async () => {
  const { createSupabaseMock } = await import('./helpers/supabaseMock');
  return { supabase: createSupabaseMock().supabase };
});
const { authValue } = vi.hoisted(() => ({ authValue: { user: { id: 'demo-user' }, isDemo: true, authReady: true } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authValue }));
vi.mock('@/lib/demoFixture', () => ({ EMPTY_FIXTURE: false, STRESS_FIXTURE: true, buildStressMoments: () => [], SESSIONS_FIXTURE: false, buildSessionMoments: () => [], TRAVEL_FIXTURE: false, buildTravelMoments: () => [], PLACES_FIXTURE: false, buildPlacesMoments: () => [] }));

import { useMoments } from '@/hooks/useMoments';

describe('demo keepsake in the stress fixture', () => {
  it('is left out, so the dense layout matrix is unchanged', async () => {
    const { result } = renderHook(() => useMoments());
    await waitFor(() => expect(result.current.moments.length).toBeGreaterThan(0));
    expect(result.current.moments.some(m => m.tags?.includes('keepsake'))).toBe(false);
  });
});
