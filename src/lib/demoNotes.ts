import type { StickyNote } from '@/hooks/useStickyNotes';

/**
 * Synthetic notes for the backend-free public demo, so Notes is not empty on
 * first open. Categories match DEFAULT_CATEGORIES ids. Only read in isDemo
 * branches; never written to storage or sent anywhere.
 */
export const isDemoNoteId = (id: string) => id.startsWith('demo-note-');

export function buildDemoNotes(): StickyNote[] {
  const created_at = new Date().toISOString();
  const item = (id: string, text: string, done = false) => ({ id, text, done, links: [], images: [] });
  return [
    {
      id: 'demo-note-weekend',
      category: 'free-time',
      title: 'Weekend',
      created_at,
      items: [
        item('demo-item-walk', 'Sunset walk by the river'),
        item('demo-item-ramen', 'Try the new ramen place'),
        item('demo-item-book', 'Finish the paperback on the shelf'),
      ],
    },
    {
      id: 'demo-note-week',
      category: 'reminder',
      title: 'This week',
      created_at,
      items: [
        item('demo-item-library', 'Renew library card', true),
        item('demo-item-plants', 'Water the plants on Sunday'),
        item('demo-item-call', 'Call Grandma'),
      ],
    },
  ];
}
