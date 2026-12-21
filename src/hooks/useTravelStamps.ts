import { useEffect, useMemo, useState } from 'react';
import type { CityWithPlaces } from '@/hooks/usePlaces';
import { loadGazetteer } from '@/lib/placeGeo';
import { collectTravelStamps, travelSourcesFromCities, travelSourcesFromMoments, type TravelStamps } from '@/lib/travelStamps';
import type { Moment } from '@/types';

/**
 * The stamps for everywhere you have been, from data the app already holds: the
 * saved cities (with their visit dates) or, when there are none and `momentFallback`
 * is set (the public demo has no backend), the towns your moments' locations fall in.
 * A saved row named "Unknown" is named like the Map list names it, or left out.
 */
export function useTravelStamps(cities: CityWithPlaces[] | undefined, moments: Moment[] | undefined, momentFallback = false): TravelStamps {
  const useMoments = momentFallback && !(cities && cities.length > 0);
  const [gazetteerReady, setGazetteerReady] = useState(false);
  // The bundled city list names demo towns and saved rows left as "Unknown" (see travelSourcesFromCities).
  useEffect(() => {
    let live = true;
    void loadGazetteer().finally(() => { if (live) setGazetteerReady(true); });
    return () => { live = false; };
  }, []);
  return useMemo(
    () => collectTravelStamps(useMoments ? travelSourcesFromMoments(moments ?? []) : travelSourcesFromCities(cities ?? [])),
    // gazetteerReady re-runs the naming once the bundled city list has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cities, moments, useMoments, gazetteerReady],
  );
}
