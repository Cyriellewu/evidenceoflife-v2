/**
 * Client-side "Find a place" over the visited places already loaded on the Map
 * page. Matches place name, city and country; case- and diacritic-insensitive.
 * Pure: no queries, nothing written.
 */

/** Lower-case and strip accents ("Café" → "cafe") so typing never has to match them. */
export function foldSearchText(value: string | null | undefined): string {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export interface SearchableCity<P extends { name: string }> {
  cityName: string;
  country?: string | null;
  places: P[];
}

export interface PlaceSearchHit<P extends { name: string }> {
  cityIndex: number;
  cityName: string;
  country: string | null;
  place: P;
}

/**
 * Every place whose name, city or country contains all the words typed
 * (so "joe new york" finds Joe Coffee in New York). An empty query returns [].
 */
export function searchPlaces<P extends { name: string }>(
  cities: ReadonlyArray<SearchableCity<P>>,
  query: string,
): PlaceSearchHit<P>[] {
  const terms = foldSearchText(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const hits: PlaceSearchHit<P>[] = [];
  cities.forEach((city, cityIndex) => {
    const cityText = `${foldSearchText(city.cityName)} ${foldSearchText(city.country)}`;
    for (const place of city.places) {
      const haystack = `${foldSearchText(place.name)} ${cityText}`;
      if (terms.every((term) => haystack.includes(term))) {
        hits.push({ cityIndex, cityName: city.cityName, country: city.country ?? null, place });
      }
    }
  });
  return hits;
}
