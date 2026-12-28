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

describe('demo keepsake', () => {
  it('the plain demo has exactly one keepsake, and it is not the first photo of its day', async () => {
    const { result } = renderHook(() => useMoments());
    await waitFor(() => expect(result.current.moments.length).toBeGreaterThan(0));
    const keeps = result.current.moments.filter(m => m.tags?.includes('keepsake'));
    expect(keeps).toHaveLength(1);
    const keep = keeps[0];
    expect(keep.photos[0]).toMatch(/^data:image\/svg\+xml/);
    expect(keep.location?.name).toBeTruthy();
    const dayPhotos = result.current.moments
      .filter(m => m.date === keep.date && m.photos.length > 0)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    expect(dayPhotos.length).toBeGreaterThan(1);
    expect(dayPhotos[0].id).not.toBe(keep.id);
  });
});
