export interface CuratedPassageRef {
  bookId: number;
  chapter: number;
  startVerse: number;
  endVerse: number;
  label: string;
  theme: string;
}

/**
 * Canon-spanning selection of passages for the Home frontispiece daily reading.
 * Actual scripture text is loaded live from `public/bible/books/{bookId}.json`
 * so the rendered wording is always verbatim Berean Standard Bible.
 */
export const DAILY_PASSAGES: readonly CuratedPassageRef[] = [
  { bookId: 19, chapter: 23, startVerse: 1, endVerse: 3, label: 'Psalm 23:1–3', theme: 'The Good Shepherd' },
  { bookId: 43, chapter: 1, startVerse: 1, endVerse: 5, label: 'John 1:1–5', theme: 'The Beginning' },
  { bookId: 23, chapter: 40, startVerse: 28, endVerse: 31, label: 'Isaiah 40:28–31', theme: 'Renewed Strength' },
  { bookId: 45, chapter: 8, startVerse: 38, endVerse: 39, label: 'Romans 8:38–39', theme: 'Nothing Can Separate' },
  { bookId: 20, chapter: 3, startVerse: 5, endVerse: 6, label: 'Proverbs 3:5–6', theme: 'Trust & Wisdom' },
  { bookId: 40, chapter: 5, startVerse: 3, endVerse: 8, label: 'Matthew 5:3–8', theme: 'The Beatitudes' },
  { bookId: 19, chapter: 46, startVerse: 1, endVerse: 3, label: 'Psalm 46:1–3', theme: 'Refuge & Strength' },
  { bookId: 50, chapter: 4, startVerse: 6, endVerse: 7, label: 'Philippians 4:6–7', theme: 'Peace Beyond Understanding' },
  { bookId: 25, chapter: 3, startVerse: 22, endVerse: 24, label: 'Lamentations 3:22–24', theme: 'New Every Morning' },
  { bookId: 1, chapter: 1, startVerse: 1, endVerse: 3, label: 'Genesis 1:1–3', theme: 'Creation' },
  { bookId: 19, chapter: 121, startVerse: 1, endVerse: 4, label: 'Psalm 121:1–4', theme: 'Keeper of Israel' },
  { bookId: 43, chapter: 15, startVerse: 4, endVerse: 5, label: 'John 15:4–5', theme: 'The True Vine' },
  { bookId: 33, chapter: 6, startVerse: 8, endVerse: 8, label: 'Micah 6:8', theme: 'Justice, Mercy, Humility' },
  { bookId: 46, chapter: 13, startVerse: 4, endVerse: 7, label: '1 Corinthians 13:4–7', theme: 'The Way of Love' },
  { bookId: 19, chapter: 91, startVerse: 1, endVerse: 2, label: 'Psalm 91:1–2', theme: 'Under His Wings' },
  { bookId: 40, chapter: 11, startVerse: 28, endVerse: 30, label: 'Matthew 11:28–30', theme: 'Rest for the Weary' },
  { bookId: 23, chapter: 55, startVerse: 8, endVerse: 9, label: 'Isaiah 55:8–9', theme: 'Higher Ways' },
  { bookId: 58, chapter: 11, startVerse: 1, endVerse: 3, label: 'Hebrews 11:1–3', theme: 'By Faith' },
  { bookId: 19, chapter: 19, startVerse: 1, endVerse: 4, label: 'Psalm 19:1–4', theme: 'The Heavens Declare' },
  { bookId: 49, chapter: 2, startVerse: 8, endVerse: 10, label: 'Ephesians 2:8–10', theme: 'Saved by Grace' },
  { bookId: 21, chapter: 3, startVerse: 1, endVerse: 4, label: 'Ecclesiastes 3:1–4', theme: 'A Time for Everything' },
  { bookId: 43, chapter: 14, startVerse: 27, endVerse: 27, label: 'John 14:27', theme: 'Peace I Leave with You' },
  { bookId: 19, chapter: 27, startVerse: 1, endVerse: 1, label: 'Psalm 27:1', theme: 'Light & Salvation' },
  { bookId: 45, chapter: 12, startVerse: 1, endVerse: 2, label: 'Romans 12:1–2', theme: 'A Living Sacrifice' },
  { bookId: 6, chapter: 1, startVerse: 9, endVerse: 9, label: 'Joshua 1:9', theme: 'Strong & Courageous' },
  { bookId: 48, chapter: 5, startVerse: 22, endVerse: 23, label: 'Galatians 5:22–23', theme: 'Fruit of the Spirit' },
  { bookId: 19, chapter: 103, startVerse: 8, endVerse: 12, label: 'Psalm 103:8–12', theme: 'Steadfast Love' },
  { bookId: 59, chapter: 1, startVerse: 5, endVerse: 6, label: 'James 1:5–6', theme: 'Asking for Wisdom' },
  { bookId: 23, chapter: 26, startVerse: 3, endVerse: 4, label: 'Isaiah 26:3–4', theme: 'Perfect Peace' },
  { bookId: 66, chapter: 21, startVerse: 3, endVerse: 5, label: 'Revelation 21:3–5', theme: 'All Things New' },
  { bookId: 19, chapter: 139, startVerse: 1, endVerse: 4, label: 'Psalm 139:1–4', theme: 'Fully Known' },
  { bookId: 47, chapter: 4, startVerse: 16, endVerse: 18, label: '2 Corinthians 4:16–18', theme: 'Unseen & Eternal' },
];

export interface QuickStartPassage {
  bookId: number;
  chapter: number;
  verse?: number;
  label: string;
  subtitle: string;
}

export const QUICK_START_PASSAGES: readonly QuickStartPassage[] = [
  { bookId: 1, chapter: 1, label: 'Genesis 1', subtitle: 'In the Beginning' },
  { bookId: 19, chapter: 23, label: 'Psalm 23', subtitle: 'The Lord Is My Shepherd' },
  { bookId: 20, chapter: 3, label: 'Proverbs 3', subtitle: 'Trust in the Lord' },
  { bookId: 40, chapter: 5, label: 'Matthew 5', subtitle: 'Sermon on the Mount' },
  { bookId: 43, chapter: 1, label: 'John 1', subtitle: 'The Word Became Flesh' },
  { bookId: 45, chapter: 8, label: 'Romans 8', subtitle: 'Life in the Spirit' },
];

/** Deterministic day-of-year index so the daily passage rotates cleanly once per calendar day. */
export function getDayOfYearIndex(date = new Date()): number {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - start.getTime();
  const day = Math.floor(diff / 86_400_000);
  return ((day % DAILY_PASSAGES.length) + DAILY_PASSAGES.length) % DAILY_PASSAGES.length;
}

/** Literary division display order matching the Protestant canon in books.json. */
export const CANON_GENRE_ORDER: ReadonlyArray<{ testament: 'OT' | 'NT'; genre: string; subtitle: string }> = [
  { testament: 'OT', genre: 'Pentateuch', subtitle: 'Books of the Law' },
  { testament: 'OT', genre: 'History', subtitle: 'Historical Books' },
  { testament: 'OT', genre: 'Poetry & Wisdom', subtitle: 'Wisdom & Song' },
  { testament: 'OT', genre: 'Major Prophets', subtitle: 'Major Prophetic Books' },
  { testament: 'OT', genre: 'Minor Prophets', subtitle: 'The Twelve' },
  { testament: 'NT', genre: 'Gospels', subtitle: 'Life of Christ' },
  { testament: 'NT', genre: 'Acts', subtitle: 'Early Church' },
  { testament: 'NT', genre: 'Epistles', subtitle: 'Apostolic Letters' },
  { testament: 'NT', genre: 'Revelation', subtitle: 'Apocalypse' },
];
