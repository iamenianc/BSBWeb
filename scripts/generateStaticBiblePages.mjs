import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_BIBLE_DIR = path.join(ROOT_DIR, 'public', 'bible');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const SITE_ORIGIN = 'https://www.studentsbible.com';

const POETRY_STYLES = new Set(['q1', 'q2', 'qr', 'li1', 'li2']);

function slugifyBookName(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function chapterLabel(book, chapterNum) {
  return book.id === 19 ? `Psalm ${chapterNum}` : `${book.name} ${chapterNum}`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateDescription(text, maxLen = 158) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).replace(/[.,;:\s]+$/, '')}…`;
}

/**
 * Renders a scripture block's text with superscript verse numbers placed at the exact
 * startChar of each verse's first segment (segmentIndex === 0).
 */
function renderBlockHtml(block, segments) {
  const text = block.text ?? '';
  if (!segments || segments.length === 0) {
    return escapeHtml(text);
  }

  const starts = segments
    .filter((s) => s.segmentIndex === 0)
    .sort((a, b) => a.startChar - b.startChar);

  if (starts.length === 0) {
    return escapeHtml(text);
  }

  let out = '';
  let cursor = 0;
  for (const seg of starts) {
    const pos = Math.max(cursor, Math.min(text.length, seg.startChar));
    if (pos > cursor) {
      out += escapeHtml(text.slice(cursor, pos));
    }
    out += `<sup class="vnum" id="v${seg.verseNumber}">${seg.verseNumber}</sup>`;
    cursor = pos;
  }
  if (cursor < text.length) {
    out += escapeHtml(text.slice(cursor));
  }
  return out;
}

const STATIC_READER_CSS = `:root {
  color-scheme: dark;
  --paper: #131a24;
  --desk: #0b1017;
  --surface: #1b2432;
  --surface-subtle: #17202c;
  --ink: #e2e6ec;
  --ink-secondary: #9aa7b8;
  --ink-muted: #707d8f;
  --hairline: #2a3648;
  --accent: #dc8675;
  --accent-subtle: rgba(220, 134, 117, 0.15);
  --font-serif: "BSB Source Serif 4", Georgia, serif;
}
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: var(--desk);
  color: var(--ink);
  font-family: var(--font-serif);
  -webkit-font-smoothing: antialiased;
}
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; text-underline-offset: 3px; }
.sheet {
  max-width: 820px;
  min-height: 100dvh;
  margin: 0 auto;
  background: var(--paper);
  border-inline: 1px solid var(--hairline);
  display: flex;
  flex-direction: column;
}
.topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  padding: 12px clamp(16px, 4vw, 32px);
  background: color-mix(in srgb, var(--surface-subtle) 95%, transparent);
  border-bottom: 1px solid var(--hairline);
}
.crumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 0.84rem;
  letter-spacing: 0.04em;
  color: var(--ink-secondary);
}
.crumb a { color: var(--ink); font-weight: 600; }
.crumb__sep { color: var(--ink-muted); }
.cta-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 13px;
  border: 1px solid var(--accent);
  border-radius: 6px;
  background: var(--accent);
  color: #faf8f3;
  font-size: 0.82rem;
  font-weight: 600;
  letter-spacing: 0.03em;
  white-space: nowrap;
}
.cta-btn:hover { text-decoration: none; filter: brightness(1.06); }
.content {
  flex: 1;
  padding: clamp(24px, 5vw, 44px) clamp(18px, 5vw, 48px) 36px;
}
.eyebrow {
  margin: 0 0 6px;
  font-size: 0.72rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--accent);
  font-weight: 600;
}
h1 {
  margin: 0 0 22px;
  font-size: clamp(1.65rem, 4vw, 2.3rem);
  font-weight: 500;
  line-height: 1.2;
}
.meta {
  margin: -14px 0 24px;
  font-size: 0.9rem;
  color: var(--ink-muted);
}
.scripture {
  font-size: clamp(1.06rem, 2.2vw, 1.1875rem);
  line-height: 1.72;
}
.scripture h2 {
  margin: 1.5em 0 0.45em;
  font-size: 1.05em;
  font-weight: 600;
  color: var(--ink);
  letter-spacing: 0.01em;
}
.scripture p { margin: 0 0 0.75em; }
.scripture p.is-poetry { margin-bottom: 0.18em; }
.scripture p.style-q1, .scripture p.style-li1 { padding-left: 1.5em; text-indent: -0.6em; }
.scripture p.style-q2, .scripture p.style-li2 { padding-left: 2.6em; text-indent: -0.6em; }
.scripture p.style-qr { text-align: right; font-style: italic; }
.scripture p.style-qa {
  margin-top: 1em;
  font-size: 0.85em;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--accent);
  font-weight: 600;
}
.scripture p.style-b { height: 0.65em; margin: 0; }
.vnum {
  font-size: 0.64em;
  color: var(--ink-muted);
  margin-right: 0.32em;
  vertical-align: super;
  line-height: 0;
  user-select: none;
}
.pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 34px;
  padding-top: 20px;
  border-top: 1px solid var(--hairline);
}
.pager-btn {
  display: inline-flex;
  align-items: center;
  padding: 8px 13px;
  border: 1px solid var(--hairline);
  border-radius: 6px;
  background: var(--surface-subtle);
  color: var(--ink);
  font-size: 0.88rem;
}
.pager-btn:hover { background: var(--surface); text-decoration: none; }
.chapter-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(58px, 1fr));
  gap: 8px;
  margin-top: 18px;
}
.chapter-link {
  display: grid;
  place-items: center;
  height: 46px;
  border: 1px solid var(--hairline);
  border-radius: 6px;
  background: var(--surface-subtle);
  color: var(--ink);
  font-size: 0.96rem;
}
.chapter-link:hover {
  background: var(--surface);
  border-color: var(--accent);
  text-decoration: none;
}
.footer {
  padding: 18px clamp(18px, 5vw, 48px) 26px;
  border-top: 1px solid var(--hairline);
  background: var(--surface-subtle);
  font-size: 0.82rem;
  color: var(--ink-muted);
  line-height: 1.55;
}
.footer p { margin: 0 0 6px; }
.footer p:last-child { margin-bottom: 0; }
.footer strong { color: var(--ink-secondary); font-weight: 600; }
@media (max-width: 680px) {
  .sheet { border-inline: none; }
}
`;

function renderFooterHtml() {
  return `<footer class="footer">
      <p><strong>The Student’s Bible Web App</strong></p>
      <p>Berean Standard Bible (BSB) · Public Domain</p>
      <p>Any feedback or suggestions can be sent to <a href="mailto:info@studentsbible.com">info@studentsbible.com</a>.</p>
    </footer>`;
}

function renderChapterPage({ book, slug, chapterNum, blocks, segmentsByBlock, prevLink, nextLink }) {
  const label = chapterLabel(book, chapterNum);
  const title = `${label} — Berean Standard Bible (BSB) | Student's Bible`;
  const canonical = `${SITE_ORIGIN}/${slug}/${chapterNum}/`;
  const appHref = `../../#${book.code}/${chapterNum}/1`;

  const plainPieces = [];
  for (const b of blocks) {
    if (b.isHeading || b.isParallelRef || b.style === 'b' || b.style === 'ms' || b.style === 'mr') {
      continue;
    }
    if (b.text && b.text.trim()) {
      plainPieces.push(b.text.trim());
      if (plainPieces.join(' ').length > 220) break;
    }
  }
  const description = truncateDescription(
    plainPieces.length > 0
      ? `${label} (BSB): ${plainPieces.join(' ')}`
      : `Read ${label} in the Berean Standard Bible (BSB) free online on Student's Bible.`,
  );

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: "Student's Bible", item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: book.name, item: `${SITE_ORIGIN}/${slug}/` },
      { '@type': 'ListItem', position: 3, name: label, item: canonical },
    ],
  });

  const bodyHtmlParts = [];
  for (const b of blocks) {
    if (b.isParallelRef) continue;
    if (b.style === 'b') {
      bodyHtmlParts.push('<p class="style-b" aria-hidden="true"></p>');
      continue;
    }
    if (b.isHeading || b.style === 'ms' || b.style === 'mr') {
      if (b.text && b.text.trim()) {
        bodyHtmlParts.push(`<h2>${escapeHtml(b.text.trim())}</h2>`);
      }
      continue;
    }
    const segs = segmentsByBlock.get(b.id) ?? [];
    const cls = [
      POETRY_STYLES.has(b.style) ? 'is-poetry' : '',
      b.style ? `style-${b.style}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    bodyHtmlParts.push(`<p${cls ? ` class="${cls}"` : ''}>${renderBlockHtml(b, segs)}</p>`);
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="color-scheme" content="dark" />
  <meta name="theme-color" content="#131A24" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="Student's Bible" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${SITE_ORIGIN}/icons/icon-512.png" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <link rel="stylesheet" href="../../fonts/fonts.css" />
  <link rel="stylesheet" href="../../static-reader.css" />
  <script type="application/ld+json">${jsonLd}</script>
</head>
<body>
  <div class="sheet">
    <header class="topbar">
      <nav class="crumb" aria-label="Breadcrumb">
        <a href="../../">The Student’s Bible Web App</a>
        <span class="crumb__sep" aria-hidden="true">/</span>
        <a href="../">${escapeHtml(book.name)}</a>
        <span class="crumb__sep" aria-hidden="true">/</span>
        <span aria-current="page">${escapeHtml(label)}</span>
      </nav>
      <a class="cta-btn" href="${escapeHtml(appHref)}">Open in Web App →</a>
    </header>
    <main class="content">
      <article>
        <p class="eyebrow">Berean Standard Bible (BSB)</p>
        <h1>${escapeHtml(label)}</h1>
        <div class="scripture">
          ${bodyHtmlParts.join('\n          ')}
        </div>
      </article>
      <nav class="pager" aria-label="Chapter navigation">
        ${prevLink ? `<a class="pager-btn" href="${escapeHtml(prevLink.href)}">← ${escapeHtml(prevLink.label)}</a>` : '<span></span>'}
        <a class="pager-btn" href="../">All ${escapeHtml(book.name)} Chapters</a>
        ${nextLink ? `<a class="pager-btn" href="${escapeHtml(nextLink.href)}">${escapeHtml(nextLink.label)} →</a>` : '<span></span>'}
      </nav>
    </main>
    ${renderFooterHtml()}
  </div>
</body>
</html>
`;
}

function renderBookIndexPage({ book, slug, prevBook, nextBook }) {
  const title = `${book.name} — Berean Standard Bible (BSB) | Student's Bible`;
  const canonical = `${SITE_ORIGIN}/${slug}/`;
  const appHref = `../#${book.code}/1/1`;
  const testamentLabel = book.testament === 'OT' ? 'Old Testament' : 'New Testament';
  const description = `Read all ${book.chapterCount} chapters of ${book.name} (${testamentLabel} · ${book.genre}) in the Berean Standard Bible (BSB) free online on Student's Bible.`;

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: "Student's Bible", item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: book.name, item: canonical },
    ],
  });

  const chapterLinks = [];
  for (let ch = 1; ch <= book.chapterCount; ch++) {
    chapterLinks.push(
      `<a class="chapter-link" href="./${ch}/" aria-label="${escapeHtml(chapterLabel(book, ch))}">${ch}</a>`,
    );
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="color-scheme" content="dark" />
  <meta name="theme-color" content="#131A24" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Student's Bible" />
  <meta property="og:url" content="${escapeHtml(canonical)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${SITE_ORIGIN}/icons/icon-512.png" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <link rel="stylesheet" href="../fonts/fonts.css" />
  <link rel="stylesheet" href="../static-reader.css" />
  <script type="application/ld+json">${jsonLd}</script>
</head>
<body>
  <div class="sheet">
    <header class="topbar">
      <nav class="crumb" aria-label="Breadcrumb">
        <a href="../">The Student’s Bible Web App</a>
        <span class="crumb__sep" aria-hidden="true">/</span>
        <span aria-current="page">${escapeHtml(book.name)}</span>
      </nav>
      <a class="cta-btn" href="${escapeHtml(appHref)}">Open in Web App →</a>
    </header>
    <main class="content">
      <p class="eyebrow">${escapeHtml(testamentLabel)} · ${escapeHtml(book.genre)}</p>
      <h1>${escapeHtml(book.name)}</h1>
      <p class="meta">${book.chapterCount} ${book.chapterCount === 1 ? 'chapter' : 'chapters'} · ${book.verseCount.toLocaleString('en-US')} verses · Berean Standard Bible (BSB)</p>
      <nav class="chapter-grid" aria-label="${escapeHtml(book.name)} chapters">
        ${chapterLinks.join('\n        ')}
      </nav>
      <nav class="pager" aria-label="Book navigation">
        ${prevBook ? `<a class="pager-btn" href="../${escapeHtml(prevBook.slug)}/">← ${escapeHtml(prevBook.name)}</a>` : '<span></span>'}
        <a class="pager-btn" href="../">Home</a>
        ${nextBook ? `<a class="pager-btn" href="../${escapeHtml(nextBook.slug)}/">${escapeHtml(nextBook.name)} →</a>` : '<span></span>'}
      </nav>
    </main>
    ${renderFooterHtml()}
  </div>
</body>
</html>
`;
}

async function main() {
  const startedAt = Date.now();
  const booksRaw = await fs.readFile(path.join(PUBLIC_BIBLE_DIR, 'books.json'), 'utf8');
  const books = JSON.parse(booksRaw).sort((a, b) => a.protestantOrder - b.protestantOrder);
  const booksWithSlugs = books.map((b) => ({ ...b, slug: slugifyBookName(b.name) }));

  await fs.writeFile(path.join(DIST_DIR, 'static-reader.css'), STATIC_READER_CSS, 'utf8');

  const sitemapUrls = [
    { loc: `${SITE_ORIGIN}/`, changefreq: 'weekly', priority: '1.0' },
  ];

  let chapterPagesCount = 0;

  for (let bi = 0; bi < booksWithSlugs.length; bi++) {
    const book = booksWithSlugs[bi];
    const prevBook = bi > 0 ? booksWithSlugs[bi - 1] : null;
    const nextBook = bi < booksWithSlugs.length - 1 ? booksWithSlugs[bi + 1] : null;

    const bookDir = path.join(DIST_DIR, book.slug);
    await fs.mkdir(bookDir, { recursive: true });
    await fs.writeFile(
      path.join(bookDir, 'index.html'),
      renderBookIndexPage({ book, slug: book.slug, prevBook, nextBook }),
      'utf8',
    );
    sitemapUrls.push({
      loc: `${SITE_ORIGIN}/${book.slug}/`,
      changefreq: 'monthly',
      priority: '0.8',
    });

    const bundleRaw = await fs.readFile(
      path.join(PUBLIC_BIBLE_DIR, 'books', `${book.id}.json`),
      'utf8',
    );
    const bundle = JSON.parse(bundleRaw);

    const blocksByChapter = new Map();
    for (const block of bundle.blocks) {
      let arr = blocksByChapter.get(block.chapterNumber);
      if (!arr) {
        arr = [];
        blocksByChapter.set(block.chapterNumber, arr);
      }
      arr.push(block);
    }

    const segmentsByBlock = new Map();
    for (const seg of bundle.segments) {
      let arr = segmentsByBlock.get(seg.blockId);
      if (!arr) {
        arr = [];
        segmentsByBlock.set(seg.blockId, arr);
      }
      arr.push(seg);
    }

    const writePromises = [];
    for (let ch = 1; ch <= book.chapterCount; ch++) {
      const chDir = path.join(bookDir, String(ch));
      const chBlocks = blocksByChapter.get(ch) ?? [];

      const prevLink =
        ch > 1
          ? { href: `../${ch - 1}/`, label: chapterLabel(book, ch - 1) }
          : prevBook
            ? {
                href: `../../${prevBook.slug}/${prevBook.chapterCount}/`,
                label: chapterLabel(prevBook, prevBook.chapterCount),
              }
            : null;

      const nextLink =
        ch < book.chapterCount
          ? { href: `../${ch + 1}/`, label: chapterLabel(book, ch + 1) }
          : nextBook
            ? { href: `../../${nextBook.slug}/1/`, label: chapterLabel(nextBook, 1) }
            : null;

      const html = renderChapterPage({
        book,
        slug: book.slug,
        chapterNum: ch,
        blocks: chBlocks,
        segmentsByBlock,
        prevLink,
        nextLink,
      });

      writePromises.push(
        fs
          .mkdir(chDir, { recursive: true })
          .then(() => fs.writeFile(path.join(chDir, 'index.html'), html, 'utf8')),
      );

      sitemapUrls.push({
        loc: `${SITE_ORIGIN}/${book.slug}/${ch}/`,
        changefreq: 'monthly',
        priority: '0.7',
      });
      chapterPagesCount++;
    }
    await Promise.all(writePromises);
  }

  const sitemapXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...sitemapUrls.map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
    ),
    '</urlset>',
    '',
  ].join('\n');

  await fs.writeFile(path.join(DIST_DIR, 'sitemap.xml'), sitemapXml, 'utf8');

  const elapsedMs = Date.now() - startedAt;
  console.log(
    `Generated ${booksWithSlugs.length} book pages, ${chapterPagesCount} chapter pages, and sitemap.xml (${sitemapUrls.length} URLs) in ${elapsedMs}ms`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
