import { useState, useCallback, useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import type { Json } from '@/integrations/supabase/types';
import { patchProfileSettings } from '@/lib/profileSettings';

export interface Profile {
  id: string;
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  bedtime_hour: number;
  bedtime_minute: number;
  wake_hour: number;
  wake_minute: number;
  homepage_image_url: string | null;
  language: string;
  settings: Json;
}

const DEFAULT_DEMO_PROFILE: Profile = {
  id: 'demo-profile',
  user_id: 'demo-user-000',
  display_name: 'Demo User',
  avatar_url: null,
  bedtime_hour: 23,
  bedtime_minute: 30,
  wake_hour: 8,
  wake_minute: 0,
  homepage_image_url: null,
  language: 'en',
  settings: {},
};

/** Refetch on focus / visibility at most once a minute, shared by every hook
 *  instance; a row fetched for any other reason in that minute counts too. */
export const PROFILE_FOCUS_REFETCH_MS = 60_000;
let lastFetchedAt = 0;
/** Test-only: forget the shared focus-refetch throttle. */
export function resetProfileFocusThrottle() { lastFetchedAt = 0; }

/** Broadcast a fresh row to the other hook instances, so one focus costs one query. */
const PROFILE_FETCHED_EVENT = 'profile-fetched';

export function useProfile() {
  const { user, isDemo } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  // Only the latest request may land: an older, slower response must not
  // overwrite a newer row (e.g. a fetch started before a settings write).
  const requestSeq = useRef(0);
  const inFlight = useRef(0);

  const fetchProfile = useCallback(async (opts?: { broadcast?: boolean }) => {
    if (!user) return;
    if (isDemo) {
      setProfile(DEFAULT_DEMO_PROFILE);
      setLoading(false);
      return;
    }

    const seq = ++requestSeq.current;
    inFlight.current++;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, user_id, display_name, avatar_url, bedtime_hour, bedtime_minute, created_at, updated_at, wake_hour, wake_minute, homepage_image_url, language, settings')
        .eq('user_id', user.id)
        .single();

      if (seq !== requestSeq.current) return;
      if (!error && data) {
        lastFetchedAt = Date.now();
        setProfile(data as unknown as Profile);
        if (opts?.broadcast) {
          window.dispatchEvent(new CustomEvent(PROFILE_FETCHED_EVENT, { detail: data }));
        }
      }
    } catch (err) {
      console.error('Failed to fetch profile (exception):', err);
    } finally {
      inFlight.current--;
      setLoading(false);
    }
  }, [user, isDemo]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  // Listen for profile updates from other hook instances
  useEffect(() => {
    const handler = () => { fetchProfile(); };
    window.addEventListener('profile-updated', handler);
    return () => window.removeEventListener('profile-updated', handler);
  }, [fetchProfile]);

  // A resumed tab / phone PWA picks up changes made on another device.
  useEffect(() => {
    if (!user || isDemo || typeof window === 'undefined') return;
    const onReturn = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastFetchedAt < PROFILE_FOCUS_REFETCH_MS) return;
      lastFetchedAt = Date.now(); // claim the slot before the request lands
      void fetchProfile({ broadcast: true });
    };
    const onFetched = (e: Event) => {
      const row = (e as CustomEvent<Profile>).detail;
      // Our own pending request (e.g. after a write) is at least as fresh.
      if (!row || row.user_id !== user.id || inFlight.current > 0) return;
      setProfile(row);
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener(PROFILE_FETCHED_EVENT, onFetched);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener(PROFILE_FETCHED_EVENT, onFetched);
    };
  }, [user, isDemo, fetchProfile]);

  /** Resolves true once the change is stored (in demo: applied locally), false if it was not. */
  const updateProfile = useCallback(async (updates: Partial<Profile>): Promise<boolean> => {
    if (!user || !profile) return false;
    if (isDemo) {
      setProfile(prev => prev ? { ...prev, ...updates } : prev);
      window.dispatchEvent(new CustomEvent('profile-updated'));
      return true;
    }
    const { error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('user_id', user.id);
    if (error) return false;
    requestSeq.current++; // a fetch still in flight predates this write
    setProfile(prev => prev ? { ...prev, ...updates } : prev);
    window.dispatchEvent(new CustomEvent('profile-updated'));
    return true;
  }, [user, profile, isDemo]);

  const updateSettings = useCallback(async (updates: Record<string, Json>) => {
    if (!user) return;
    if (isDemo) {
      const currentSettings =
        profile?.settings && typeof profile.settings === 'object' && !Array.isArray(profile.settings)
          ? profile.settings as Record<string, Json>
          : {};
      await updateProfile({ settings: { ...currentSettings, ...updates } } as Partial<Profile>);
      return;
    }
    const { settings, error } = await patchProfileSettings(user.id, updates);
    if (!error && settings) {
      requestSeq.current++; // a fetch still in flight predates this write
      setProfile(prev => prev ? { ...prev, settings } : prev);
      window.dispatchEvent(new CustomEvent('profile-updated'));
    }
  }, [isDemo, profile?.settings, updateProfile, user]);

  const refetch = useCallback(() => fetchProfile(), [fetchProfile]);

  const uploadHomepageImage = useCallback(async (file: File): Promise<string | null> => {
    if (!user) return null;
    if (isDemo) {
      // In demo mode, use a data URL
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target?.result as string);
        reader.readAsDataURL(file);
      });
    }
    const ext = file.name.split('.').pop() || 'jpg';
    const path = `${user.id}/homepage-${Date.now()}.${ext}`;
    const { error } = await supabase.storage
      .from('moment-photos')
      .upload(path, file, { upsert: true, contentType: file.type || undefined });
    if (error) { console.error('Upload failed:', error); return null; }
    return path;
  }, [user, isDemo]);

  return { profile, loading, updateProfile, updateSettings, uploadHomepageImage, refetch };
}
