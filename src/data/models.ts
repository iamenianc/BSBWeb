export function verseIdOf(bookId: number, chapter: number, verse: number): number {
  return bookId * 1_000_000 + chapter * 1_000 + verse;
}

export interface BookEntity {
  id: number;
  code: string;
  name: string;
  shortName: string;
  toc1: string;
  toc2: string;
  toc3: string;
  mt1: string;
  mt2: string;
  testament: 'OT' | 'NT' | string;
  genre: string;
  protestantOrder: number;
  tanakhOrder: number;
  tanakhSection: string;
  chapterCount: number;
  verseCount: number;
}

export interface ChapterEntity {
  id: number;
  bookId: number;
  chapterNumber: number;
  verseCount: number;
  continuesFromPrev: number;
  firstBlockId: number;
}

export interface BlockEntity {
  id: number;
  bookId: number;
  chapterNumber: number;
  blockIndex: number;
  style: string;
  text: string;
  startVerse?: number | null;
  endVerse?: number | null;
  continuesFromPrevChapter: number;
  isHeading: number;
  isParallelRef: number;
  hasFootnotes: number;
  hasCrossRefs: number;
}

export interface VerseSegmentEntity {
  id: number;
  bookId: number;
  chapterNumber: number;
  verseNumber: number;
  blockId: number;
  segmentIndex: number;
  startChar: number;
  endChar: number;
}

export interface InlineSpanEntity {
  id: number;
  blockId: number;
  verseNumber?: number | null;
  startChar: number;
  endChar: number;
  style: string;
}

export interface FootnoteSpanItem {
  t: string;
  s: string;
  refId?: number | null;
}

export interface FootnoteEntity {
  id: number;
  bookId: number;
  chapterNumber: number;
  verseNumber: number;
  blockId: number;
  anchorChar: number;
  caller: string;
  refLabel: string;
  bodyPlain: string;
  bodySpansJson: string;
  omittedVerseNumber?: number | null;
}

export interface CrossRefEntity {
  id: number;
  sourceBookId: number;
  sourceChapter: number;
  sourceVerse: number;
  sourceBlockId: number;
  sourceType: string;
  footnoteId?: number | null;
  displayText: string;
  rawLoc: string;
  targetBookId?: number | null;
  targetStartChapter?: number | null;
  targetStartVerse?: number | null;
  targetEndChapter?: number | null;
  targetEndVerse?: number | null;
}

export interface OmittedVerseEntity {
  id: number;
  bookId: number;
  chapterNumber: number;
  verseNumber: number;
  anchorVerse: number;
  footnoteId: number;
}

export interface BookBundle {
  book: BookEntity;
  chapters: ChapterEntity[];
  blocks: BlockEntity[];
  segments: VerseSegmentEntity[];
  spans: InlineSpanEntity[];
  footnotes: FootnoteEntity[];
  crossRefs: CrossRefEntity[];
  omittedVerses: OmittedVerseEntity[];
}

export interface BookSectionItem {
  blockId: number;
  chapterNumber: number;
  verseNumber: number;
  title: string;
}

export interface BookContent {
  book: BookEntity;
  chapters: ChapterEntity[];
  blocks: BlockEntity[];
  segmentsByBlock: Map<number, VerseSegmentEntity[]>;
  spansByBlock: Map<number, InlineSpanEntity[]>;
  footnotesByBlock: Map<number, FootnoteEntity[]>;
  footnotesByVerse: Map<string, FootnoteEntity[]>;
  crossRefsByBlock: Map<number, CrossRefEntity[]>;
  crossRefsByVerse: Map<string, CrossRefEntity[]>;
  omittedByVerse: Map<string, OmittedVerseEntity>;
  firstContentBlockIdByVerse: Map<string, number>;
  lastContentBlockIdByVerse: Map<string, number>;
  segmentWordOffset: Map<string, number>;
  blocksForChapter: (chapter: number) => BlockEntity[];
  verseText: (chapter: number, verse: number) => string;
  wordCountForVerse: (chapter: number, verse: number) => number;
  maxVerseForChapter: (chapter: number) => number;
  extractWordRangeQuote: (
    chapter: number,
    startVerse: number,
    startWordIdx: number,
    endVerse: number,
    endWordIdx: number,
  ) => string;
  wordOffsetForSegment: (seg: VerseSegmentEntity) => number;
}

export interface SearchVerseRow {
  bookId: number;
  chapter: number;
  verse: number;
  firstBlockId: number;
  text: string;
}

export interface SearchResultItem {
  bookId: number;
  bookName: string;
  shortName: string;
  chapterNumber: number;
  verseNumber: number;
  firstBlockId: number;
  text: string;
  referenceLabel: string;
}

export interface CrossRefSummary {
  context: string;
  summary: string;
}

export interface CrossRefSummariesPayload {
  version: number;
  byTarget: Record<string, CrossRefSummary>;
}

export interface SectionSummary {
  range: string;
  summary: string;
}

export interface SectionSummariesPayload {
  version: number;
  byBlockId: Record<string, SectionSummary>;
}

export interface TocSectionEntry {
  b: number;
  v: number;
  r: string;
  t: string;
  lv: 1 | 2;
  m: string;
}

export interface TocChapterEntry {
  c: number;
  s: TocSectionEntry[];
}

export interface TocBookEntry {
  id: number;
  name: string;
  testament: string;
  chapters: TocChapterEntry[];
}

export interface BibleTocPayload {
  version: number;
  books: TocBookEntry[];
}

export function crossRefTargetKey(xr: CrossRefEntity): string | null {
  if (xr.targetBookId == null || xr.targetStartChapter == null) return null;
  const sc = xr.targetStartChapter;
  const sv = xr.targetStartVerse ?? 1;
  const ec = xr.targetEndChapter ?? sc;
  const ev = xr.targetEndVerse ?? sv;
  return `${xr.targetBookId}:${sc}:${sv}-${ec}:${ev}`;
}

export interface CrossRefPreview {
  crossRef: CrossRefEntity;
  targetBookName: string;
  previewText: string;
  summary?: CrossRefSummary;
}

export interface NavigationHistoryItem {
  bookId: number;
  bookShortName: string;
  chapterNumber: number;
  verseNumber: number;
  label: string;
}

export interface CrossRefReturnOrigin {
  bookId: number;
  bookShortName: string;
  chapterNumber: number;
  verseNumber: number;
  label: string;
}

export interface XrefArrivalFlash {
  bookId: number;
  chapterNumber: number;
  startVerse: number;
  endVerse: number;
  nonce: number;
}

export type ReadingTheme =
  | 'WARM_CREAM'
  | 'MUTED_STONE'
  | 'SAGE_GREEN'
  | 'SOFT_CHARCOAL'
  | 'DARK_BLUE'
  | 'AMOLED_DARK'
  | 'HIGH_CONTRAST_LIGHT'
  | 'HIGH_CONTRAST_DARK'
  | 'TERMINAL_GREEN';

export type FontCategory = 'SERIF' | 'SANS';

export type FontChoice =
  | 'LITERATA'
  | 'EB_GARAMOND'
  | 'SOURCE_SERIF_4'
  | 'SPECTRAL'
  | 'ALEGREYA'
  | 'ATKINSON_HYPERLEGIBLE'
  | 'SYSTEM_SANS'
  | 'HUMANIST_SANS'
  | 'GEOMETRIC_SANS'
  | 'TERMINAL_MONO';

export type ReadingMode = 'PAGINATED' | 'SCROLL';
export type CanonOrder = 'PROTESTANT';
export type CopyFormat = 'WITH_CITATION' | 'PLAIN_PROSE' | 'WITH_VERSE_NUMBERS';
export type PageAnimationStyle = 'WORD_FADE' | 'BOOK' | 'TERMINAL';
export type SearchScopeFilter = 'ALL' | 'OT' | 'NT' | 'BOTH' | 'CURRENT_BOOK';
export type HighlightColorKey = 'OCHRE' | 'SAGE' | 'SLATE' | 'ROSE';
export type HighlightStyleKey = 'WASH' | 'UNDERLINE' | 'LEFT_BAR';

export type ArchiveTab = 'HIGHLIGHTS' | 'NOTES' | 'BOOKMARKS' | 'HISTORY';
export type TestamentFilter = 'ALL' | 'OT' | 'NT';

export interface LastReadPosition {
  bookId: number;
  bookName: string;
  chapterNumber: number;
  verseNumber: number;
  spreadIndex?: number;
  portraitSide?: 'left' | 'right';
  scrollRatio?: number;
}

export interface ReaderSettings {
  theme: ReadingTheme;
  followSystemTheme: boolean;
  preferredLightTheme: ReadingTheme;
  preferredDarkTheme: ReadingTheme;
  fontChoice: FontChoice;
  fontSizeSp: number;
  lineHeightMultiplier: number;
  marginScale: number;
  windowWidthPercent: number;
  readingMode: ReadingMode;
  redLetterEnabled: boolean;
  justifyText: boolean;
  showVerseNumbers: boolean;
  showSectionHeadings: boolean;
  lastHighlightStyle: HighlightStyleKey;
  canonOrder: CanonOrder;
  copyFormat: CopyFormat;
  codexZoom: number;
  pageTurnAnimations: boolean;
  pageAnimationStyle: PageAnimationStyle;
  wordFadeSpeed: number;
  terminalTypingSpeed: number;
  pickerTestamentFilter: TestamentFilter;
  searchScope: SearchScopeFilter;
  archiveTab: ArchiveTab;
  lastRead: LastReadPosition;
}

export interface HighlightItem {
  id: number;
  verseId: number;
  bookId: number;
  bookName: string;
  chapterNumber: number;
  verseNumber: number;
  endVerse: number;
  startWordIdx: number;
  endWordIdx: number;
  colorKey: HighlightColorKey;
  styleKey: HighlightStyleKey;
  snippet: string;
  createdAt: number;
}

export interface MarginNoteItem {
  verseId: number;
  bookId: number;
  bookName: string;
  chapterNumber: number;
  verseNumber: number;
  body: string;
  updatedAt: number;
}

export interface BookmarkItem {
  verseId: number;
  bookId: number;
  bookName: string;
  chapterNumber: number;
  verseNumber: number;
  label: string;
  createdAt: number;
}

export interface ReadingHistoryItem {
  bookId: number;
  bookName: string;
  chapterNumber: number;
  verseNumber: number;
  visitedAt: number;
}

export interface WebUserArchive {
  version: number;
  settings: ReaderSettings;
  highlights: HighlightItem[];
  notes: MarginNoteItem[];
  bookmarks: BookmarkItem[];
  history: ReadingHistoryItem[];
  jumpHistory: NavigationHistoryItem[];
  visitedChaptersByBook: Record<number, number[]>;
}

export interface ActiveTextSelection {
  bookId: number;
  bookName: string;
  bookShortName: string;
  chapterNumber: number;
  startVerse: number;
  endVerse: number;
  startWordIdx: number;
  endWordIdx: number;
  exactQuote: string;
  referenceLabel: string;
  existingHighlightId?: number;
}

export const MIN_FONT_SIZE_SP = 11;
export const MAX_FONT_SIZE_SP = 64;

export const DEFAULT_SETTINGS: ReaderSettings = {
  theme: 'DARK_BLUE',
  followSystemTheme: false,
  preferredLightTheme: 'WARM_CREAM',
  preferredDarkTheme: 'DARK_BLUE',
  fontChoice: 'GEOMETRIC_SANS',
  fontSizeSp: 19,
  lineHeightMultiplier: 1.62,
  marginScale: 0.25,
  windowWidthPercent: 90,
  readingMode: 'SCROLL',
  redLetterEnabled: false,
  justifyText: false,
  showVerseNumbers: true,
  showSectionHeadings: true,
  lastHighlightStyle: 'WASH',
  canonOrder: 'PROTESTANT',
  copyFormat: 'WITH_CITATION',
  codexZoom: 1.0,
  pageTurnAnimations: false,
  pageAnimationStyle: 'WORD_FADE',
  wordFadeSpeed: 70,
  terminalTypingSpeed: 100,
  pickerTestamentFilter: 'ALL',
  searchScope: 'ALL',
  archiveTab: 'HIGHLIGHTS',
  lastRead: {
    bookId: 1,
    bookName: 'Genesis',
    chapterNumber: 1,
    verseNumber: 1,
    spreadIndex: 0,
    portraitSide: 'left',
    scrollRatio: 0,
  },
};

/**
 * Behavioral defaults applied whenever a preset theme is chosen. Standard
 * paper themes get distraction-free continuous reading with verse numbers;
 * the retro terminal theme gets its period-correct paginated CRT experience
 * with a typewriter reveal and no verse numbers.
 */
const STANDARD_THEME_OVERRIDES: Partial<ReaderSettings> = {
  readingMode: 'SCROLL',
  showVerseNumbers: true,
  pageTurnAnimations: false,
};

const TERMINAL_THEME_OVERRIDES: Partial<ReaderSettings> = {
  readingMode: 'PAGINATED',
  showVerseNumbers: false,
  pageTurnAnimations: true,
  pageAnimationStyle: 'TERMINAL',
};

export function themePresetOverrides(theme: ReadingTheme): Partial<ReaderSettings> {
  return { ...(theme === 'TERMINAL_GREEN' ? TERMINAL_THEME_OVERRIDES : STANDARD_THEME_OVERRIDES) };
}

export const DEFAULT_ARCHIVE: WebUserArchive = {
  version: 3,
  settings: DEFAULT_SETTINGS,
  highlights: [],
  notes: [],
  bookmarks: [],
  history: [],
  jumpHistory: [],
  visitedChaptersByBook: {},
};

export const POETRY_STYLES = new Set(['q1', 'q2', 'qr', 'li1', 'li2']);

export function verseKey(chapter: number, verse: number): string {
  return `${chapter}:${verse}`;
}

export function highlightWordRangeForVerse(
  hl: HighlightItem,
  verse: number,
): [number, number] | null {
  const ev = Math.max(hl.verseNumber, hl.endVerse ?? hl.verseNumber);
  if (verse < hl.verseNumber || verse > ev) return null;
  const s = verse === hl.verseNumber ? hl.startWordIdx : 0;
  const e = verse === ev ? hl.endWordIdx : 100_000;
  return [s, e];
}
