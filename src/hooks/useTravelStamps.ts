import { useEffect, useMemo, useState } from 'react';
import type { CityWithPlaces } from '@/hooks/usePlaces';
import { loadGazetteer } from '@/lib/placeGeo';
import { collectTravelStamps, travelSourcesFromCitiesAndMoments, type TravelStamps } from '@/lib/travelStamps';
import type { Moment } from '@/types';

/**
 * The stamps for everywhere you have been, from data the app already holds: the
 * saved cities (with their visit dates) plus the towns of moment locations no saved
 * city covers, the same places the Map's Visited cities list shows. The public demo
 * has no saved cities, so its stamps come from moments alone. A saved row named
 * "Unknown" is named like the Map list names it, or left out.
 */
export function useTravelStamps(cities: CityWithPlaces[] | undefined, moments: Moment[] | undefined): TravelStamps {
  const [gazetteerReady, setGazetteerReady] = useState(false);
  // The bundled city list names demo towns and saved rows left as "Unknown" (see travelSourcesFromCities).
  useEffect(() => {
    let live = true;
    void loadGazetteer().finally(() => { if (live) setGazetteerReady(true); });
    return () => { live = false; };
  }, []);
  return useMemo(
    () => collectTravelStamps(travelSourcesFromCitiesAndMoments(cities ?? [], moments ?? [])),
    // gazetteerReady re-runs the naming once the bundled city list has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cities, moments, gazetteerReady],
  );
}
