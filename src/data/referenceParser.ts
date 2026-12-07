import type { BookEntity } from './models';

export const REF_PATTERN = /^([1-3]?\s*[A-Za-z. ]+?)\s+(\d+)(?:\s*[:.\s]\s*(\d+))?$/;

const BOOK_ALIASES: Record<string, string> = {
  gn: 'GEN', ge: 'GEN', gen: 'GEN',
  ex: 'EXO', exo: 'EXO', exod: 'EXO',
  lv: 'LEV', le: 'LEV', lev: 'LEV',
  nm: 'NUM', nu: 'NUM', num: 'NUM', numb: 'NUM',
  dt: 'DEU', de: 'DEU', deu: 'DEU', deut: 'DEU',
  jos: 'JOS', josh: 'JOS',
  jdg: 'JDG', jg: 'JDG', judg: 'JDG',
  ru: 'RUT', rut: 'RUT',
  '1sa': '1SA', '1sm': '1SA', '1sam': '1SA',
  '2sa': '2SA', '2sm': '2SA', '2sam': '2SA',
  '1ki': '1KI', '1kg': '1KI', '1kgs': '1KI',
  '2ki': '2KI', '2kg': '2KI', '2kgs': '2KI',
  '1ch': '1CH', '1chr': '1CH', '1chron': '1CH',
  '2ch': '2CH', '2chr': '2CH', '2chron': '2CH',
  ezr: 'EZR', ne: 'NEH', neh: 'NEH',
  es: 'EST', est: 'EST', esth: 'EST',
  jb: 'JOB',
  ps: 'PSA', psa: 'PSA', psalm: 'PSA', psalms: 'PSA',
  pr: 'PRO', pro: 'PRO', prv: 'PRO', prov: 'PRO',
  ec: 'ECC', ecc: 'ECC', eccl: 'ECC', eccles: 'ECC', qoheleth: 'ECC',
  song: 'SNG', sng: 'SNG', sos: 'SNG', 'song of songs': 'SNG', canticles: 'SNG', cant: 'SNG',
  is: 'ISA', isa: 'ISA',
  je: 'JER', jer: 'JER',
  la: 'LAM', lam: 'LAM',
  ez: 'EZK', eze: 'EZK', ezk: 'EZK', ezek: 'EZK',
  da: 'DAN', dn: 'DAN', dan: 'DAN',
  ho: 'HOS', hos: 'HOS',
  jl: 'JOL', jol: 'JOL',
  am: 'AMO', amo: 'AMO',
  ob: 'OBA', oba: 'OBA', obad: 'OBA',
  jnh: 'JON', jon: 'JON',
  mi: 'MIC', mic: 'MIC',
  na: 'NAM', nam: 'NAM', nah: 'NAM',
  hab: 'HAB',
  zp: 'ZEP', zep: 'ZEP', zeph: 'ZEP',
  hg: 'HAG', hag: 'HAG',
  zc: 'ZEC', zec: 'ZEC', zech: 'ZEC',
  ml: 'MAL', mal: 'MAL',
  mt: 'MAT', mat: 'MAT', matt: 'MAT',
  mk: 'MRK', mrk: 'MRK', mar: 'MRK',
  lk: 'LUK', lu: 'LUK', luk: 'LUK',
  jn: 'JHN', jh: 'JHN', jhn: 'JHN', joh: 'JHN',
  ac: 'ACT', act: 'ACT', acts: 'ACT',
  rm: 'ROM', ro: 'ROM', rom: 'ROM',
  '1co': '1CO', '1cor': '1CO',
  '2co': '2CO', '2cor': '2CO',
  ga: 'GAL', gal: 'GAL',
  ep: 'EPH', eph: 'EPH',
  php: 'PHP', phil: 'PHP', pp: 'PHP',
  co: 'COL', col: 'COL',
  '1th': '1TH', '1thes': '1TH', '1thess': '1TH',
  '2th': '2TH', '2thes': '2TH', '2thess': '2TH',
  '1ti': '1TI', '1tm': '1TI', '1tim': '1TI',
  '2ti': '2TI', '2tm': '2TI', '2tim': '2TI',
  ti: 'TIT', tit: 'TIT',
  phm: 'PHM', phlm: 'PHM', pm: 'PHM',
  heb: 'HEB',
  ja: 'JAS', jm: 'JAS', jas: 'JAS',
  '1pe': '1PE', '1pt': '1PE', '1pet': '1PE',
  '2pe': '2PE', '2pt': '2PE', '2pet': '2PE',
  '1jn': '1JN', '1jh': '1JN', '1jhn': '1JN', '1jo': '1JN',
  '2jn': '2JN', '2jh': '2JN', '2jhn': '2JN', '2jo': '2JN',
  '3jn': '3JN', '3jh': '3JN', '3jhn': '3JN', '3jo': '3JN',
  jd: 'JUD', jud: 'JUD', jude: 'JUD',
  re: 'REV', rv: 'REV', rev: 'REV', apoc: 'REV', apocalypse: 'REV',
};

export function normalizePunctuation(input: string): string {
  return input
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2013|\u2014/g, '-');
}

function normalizeBookQuery(input: string): string {
  return normalizePunctuation(input)
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/\b1st\b/g, '1')
    .replace(/\b2nd\b/g, '2')
    .replace(/\b3rd\b/g, '3')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchBooks(
  rawQuery: string,
  books: BookEntity[],
  options: { mode?: 'picker' | 'search' } = {},
): BookEntity[] {
  const mode = options.mode ?? 'picker';
  const norm = normalizeBookQuery(rawQuery);
  const compact = norm.replace(/\s+/g, '');
  if (!compact) return [];

  const aliasCode = BOOK_ALIASES[norm] ?? BOOK_ALIASES[compact];
  const scored: Array<{ book: BookEntity; score: number; idx: number }> = [];

  for (let i = 0; i < books.length; i++) {
    const b = books[i];
    if (!b) continue;
    const name = b.name.toLowerCase();
    const shortName = b.shortName.toLowerCase();
    const code = b.code.toLowerCase();
    const mt1 = b.mt1.toLowerCase().trim();
    const compactName = name.replace(/\s+/g, '');
    const compactShort = shortName.replace(/\s+/g, '');
    const compactMt1 = mt1.replace(/\s+/g, '');

    let score = 0;
    if (
      aliasCode === b.code ||
      name === norm ||
      shortName === norm ||
      code === norm ||
      code === compact ||
      compactName === compact ||
      compactShort === compact ||
      (mt1 && (mt1 === norm || compactMt1 === compact))
    ) {
      score = 100;
    } else if (mode === 'picker' || (compact.length >= 4 && norm !== 'the')) {
      if (
        name.startsWith(norm) ||
        shortName.startsWith(norm) ||
        compactName.startsWith(compact) ||
        compactShort.startsWith(compact) ||
        (mt1 && (mt1.startsWith(norm) || compactMt1.startsWith(compact)))
      ) {
        score = 80;
      } else {
        const words = name.split(/\s+/).filter((w) => !/^[1-3]$/.test(w) && w !== 'of');
        if (words.some((w) => w.startsWith(norm) || w.startsWith(compact))) {
          score = 65;
        } else if (
          name.includes(norm) ||
          shortName.includes(norm) ||
          compactName.includes(compact) ||
          compactShort.includes(compact)
        ) {
          score = 50;
        }
      }
    }

    if (score > 0) {
      scored.push({ book: b, score, idx: i });
    }
  }

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
  return scored.map((s) => s.book);
}

export function extractSearchTerms(normalized: string): string[] {
  const out: string[] = [];
  const regex = /"([^"]+)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(normalized)) !== null) {
    const phrase = (m[1] ?? '').trim();
    const word = (m[2] ?? '').trim().replace(/\*$/, '');
    if (phrase) out.push(phrase);
    else if (word) out.push(word);
  }
  return out;
}

export function parseReferenceWithBooks(
  input: string,
  books: BookEntity[],
): { book: BookEntity; chapter: number; verse: number } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const match = REF_PATTERN.exec(trimmed);
  if (!match || !match[1]) return null;

  const chapter = Number(match[2]) || 1;
  const verse = Number(match[3]) || 1;
  const matched = matchBooks(match[1], books, { mode: 'picker' })[0];

  if (!matched) return null;
  return {
    book: matched,
    chapter: Math.max(1, Math.min(chapter, matched.chapterCount)),
    verse: Math.max(1, verse),
  };
}
