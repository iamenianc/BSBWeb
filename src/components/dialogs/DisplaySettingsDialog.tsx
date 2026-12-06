import type { ChapterNumeralStyle, CopyFormat, ReaderSettings, ReadingMode } from '../../data/models';
import { FONT_LIST, THEME_LIST } from '../../theme/palettes';
import { useViewportFlags } from '../../utils/viewport';
import { ModalDialog, useMediaMatches } from './ModalDialog';

/* ---------------- Display & Settings Dialog ---------------- */

interface DisplaySettingsDialogProps {
  open: boolean;
  settings: ReaderSettings;
  onUpdate: (updater: (prev: ReaderSettings) => ReaderSettings) => void;
  onExportJson: () => void;
  onExportMarkdown: () => void;
  onImportJson: (raw: string) => void;
  onClose: () => void;
}

export function DisplaySettingsDialog({
  open,
  settings,
  onUpdate,
  onExportJson,
  onExportMarkdown,
  onImportJson,
  onClose,
}: DisplaySettingsDialogProps) {
  const isPaginated = settings.readingMode === 'PAGINATED';
  const isTouch = useMediaMatches('(pointer: coarse)');
  const { isPhonePortrait } = useViewportFlags();
  const reducedMotion = useMediaMatches('(prefers-reduced-motion: reduce)');
  const isLargePrint = settings.fontSizeSp >= 24;

  return (
    <ModalDialog open={open} title="Display & Typography" onClose={onClose} wide>
      <div className="display-settings-single">
        <div className="settings-section">
          <h2 className="settings-label">Typeface</h2>
          <div className="font-grid">
            {FONT_LIST.map((f) => (
              <button
                key={f.choice}
                type="button"
                className={`font-tile ${settings.fontChoice === f.choice ? 'is-active' : ''}`}
                style={{ fontFamily: f.cssFamily }}
                onClick={() => onUpdate((s) => ({ ...s, fontChoice: f.choice }))}
              >
                <strong>{f.label}</strong>
                <small>{f.subtitle}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="settings-section settings-sliders">
          <div className="slider-control">
            <div className="slider-control__head">
              <span>
                Type Size
                {isLargePrint && <em className="large-print-tag">Large-Print</em>}
              </span>
              <span className="slider-control__val">{settings.fontSizeSp} sp</span>
            </div>
            <div className="slider-control__track">
              <button
                type="button"
                className="editorial-btn editorial-btn--compact stepper-btn"
                aria-label="Decrease type size"
                onClick={() =>
                  onUpdate((s) => ({ ...s, fontSizeSp: Math.max(11, s.fontSizeSp - 1) }))
                }
              >
                −
              </button>
              <input
                type="range"
                min={11}
                max={38}
                step={1}
                value={settings.fontSizeSp}
                onChange={(e) => onUpdate((s) => ({ ...s, fontSizeSp: Number(e.target.value) }))}
              />
              <button
                type="button"
                className="editorial-btn editorial-btn--compact stepper-btn"
                aria-label="Increase type size"
                onClick={() =>
                  onUpdate((s) => ({ ...s, fontSizeSp: Math.min(38, s.fontSizeSp + 1) }))
                }
              >
                +
              </button>
            </div>
          </div>

          <div className="slider-control">
            <div className="slider-control__head">
              <span>Line Spacing</span>
              <span className="slider-control__val">{settings.lineHeightMultiplier.toFixed(2)}×</span>
            </div>
            <div className="slider-control__track">
              <button
                type="button"
                className="editorial-btn editorial-btn--compact stepper-btn"
                aria-label="Decrease line spacing"
                onClick={() =>
                  onUpdate((s) => ({
                    ...s,
                    lineHeightMultiplier: Math.max(1.15, Number((s.lineHeightMultiplier - 0.05).toFixed(2))),
                  }))
                }
              >
                −
              </button>
              <input
                type="range"
                min={1.15}
                max={2.25}
                step={0.05}
                value={settings.lineHeightMultiplier}
                onChange={(e) =>
                  onUpdate((s) => ({ ...s, lineHeightMultiplier: Number(e.target.value) }))
                }
              />
              <button
                type="button"
                className="editorial-btn editorial-btn--compact stepper-btn"
                aria-label="Increase line spacing"
                onClick={() =>
                  onUpdate((s) => ({
                    ...s,
                    lineHeightMultiplier: Math.min(2.25, Number((s.lineHeightMultiplier + 0.05).toFixed(2))),
                  }))
                }
              >
                +
              </button>
            </div>
          </div>

          <div className="slider-control">
            <div className="slider-control__head">
              <span>{isPaginated ? 'Page Margins' : 'Column Margins'}</span>
              <span className="slider-control__val">{Math.round(settings.marginScale * 100)}%</span>
            </div>
            <div className="slider-control__track">
              <button
                type="button"
                className="editorial-btn editorial-btn--compact stepper-btn"
                aria-label="Decrease margins"
                onClick={() =>
                  onUpdate((s) => ({
                    ...s,
                    marginScale: Math.max(0, Number((s.marginScale - 0.1).toFixed(2))),
                  }))
                }
              >
                −
              </button>
              <input
                type="range"
                min={0}
                max={2.25}
                step={0.05}
                value={settings.marginScale}
                onChange={(e) => onUpdate((s) => ({ ...s, marginScale: Number(e.target.value) }))}
              />
              <button
                type="button"
                className="editorial-btn editorial-btn--compact stepper-btn"
                aria-label="Increase margins"
                onClick={() =>
                  onUpdate((s) => ({
                    ...s,
                    marginScale: Math.min(2.25, Number((s.marginScale + 0.1).toFixed(2))),
                  }))
                }
              >
                +
              </button>
            </div>
          </div>

          {!isPhonePortrait && (
            <div className="slider-control">
              <div className="slider-control__head">
                <span>Window Width</span>
                <span className="slider-control__val">{settings.windowWidthPercent}%</span>
              </div>
              <div className="slider-control__track">
                <button
                  type="button"
                  className="editorial-btn editorial-btn--compact stepper-btn"
                  aria-label="Decrease window width"
                  onClick={() =>
                    onUpdate((s) => ({
                      ...s,
                      windowWidthPercent: Math.max(40, s.windowWidthPercent - 5),
                    }))
                  }
                >
                  −
                </button>
                <input
                  type="range"
                  aria-label="Window Width percentage"
                  min={40}
                  max={100}
                  step={5}
                  value={settings.windowWidthPercent}
                  onChange={(e) =>
                    onUpdate((s) => ({ ...s, windowWidthPercent: Number(e.target.value) }))
                  }
                />
                <button
                  type="button"
                  className="editorial-btn editorial-btn--compact stepper-btn"
                  aria-label="Increase window width"
                  onClick={() =>
                    onUpdate((s) => ({
                      ...s,
                      windowWidthPercent: Math.min(100, s.windowWidthPercent + 5),
                    }))
                  }
                >
                  +
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="settings-section settings-toggles">
          <label className="toggle-row">
            <input
              type="checkbox"
              checked={settings.justifyText}
              onChange={(e) => onUpdate((s) => ({ ...s, justifyText: e.target.checked }))}
            />
            <span>{isPaginated ? 'Justify prose columns' : 'Justify prose paragraphs'}</span>
          </label>
        </div>

        <div className="settings-section">
          <h2 className="settings-label">Paper Palette</h2>
            <div className="theme-grid">
              {THEME_LIST.map((t) => (
                <button
                  key={t.theme}
                  type="button"
                  className={`theme-tile ${!settings.followSystemTheme && settings.theme === t.theme ? 'is-active' : ''}`}
                  style={{
                    backgroundColor: t.paper,
                    color: t.ink,
                    borderColor: !settings.followSystemTheme && settings.theme === t.theme ? t.accent : t.hairline,
                  }}
                  onClick={() =>
                    onUpdate((s) => ({
                      ...s,
                      theme: t.theme,
                      followSystemTheme: false,
                      preferredLightTheme: t.isDark ? s.preferredLightTheme : t.theme,
                      preferredDarkTheme: t.isDark ? t.theme : s.preferredDarkTheme,
                    }))
                  }
                >
                  <span className="theme-tile__dot" style={{ borderColor: t.hairline }}>
                    <span style={{ backgroundColor: t.desk }} />
                    <span style={{ backgroundColor: t.accent }} />
                  </span>
                  <span>{t.shortLabel}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="settings-section settings-toggles">
            <label className="toggle-row">
              <input
                type="checkbox"
                checked={settings.followSystemTheme}
                onChange={(e) => onUpdate((s) => ({ ...s, followSystemTheme: e.target.checked }))}
              />
              <span>Follow system light / dark</span>
            </label>

            {settings.followSystemTheme && (
              <div className="preferred-theme-pair">
                <div>
                  <h3 className="settings-label">Preferred Light Paper</h3>
                  <div className="segmented-group">
                    {THEME_LIST.filter((t) => !t.isDark).map((opt) => (
                      <button
                        key={opt.theme}
                        type="button"
                        className={`editorial-btn editorial-btn--compact ${settings.preferredLightTheme === opt.theme ? 'is-active' : ''}`}
                        onClick={() =>
                          onUpdate((s) => ({ ...s, preferredLightTheme: opt.theme }))
                        }
                      >
                        {opt.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <h3 className="settings-label">Preferred Dark Paper</h3>
                  <div className="segmented-group">
                    {THEME_LIST.filter((t) => t.isDark).map((opt) => (
                      <button
                        key={opt.theme}
                        type="button"
                        className={`editorial-btn editorial-btn--compact ${settings.preferredDarkTheme === opt.theme ? 'is-active' : ''}`}
                        onClick={() =>
                          onUpdate((s) => ({ ...s, preferredDarkTheme: opt.theme }))
                        }
                      >
                        {opt.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <label className="toggle-row">
              <input
                type="checkbox"
                checked={settings.pageTurnAnimations}
                onChange={(e) => onUpdate((s) => ({ ...s, pageTurnAnimations: e.target.checked }))}
              />
              <span>
                {isPaginated
                  ? '3D transition animations (page turn, sweep & chapter ripple)'
                  : '3D transition animations (chapter turn, sweep & ripple)'}
              </span>
            </label>

            <label className="toggle-row">
              <input
                type="checkbox"
                checked={settings.ambientAtmosphere}
                onChange={(e) => onUpdate((s) => ({ ...s, ambientAtmosphere: e.target.checked }))}
              />
              <span>Ambient rag-paper light &amp; subtle atmosphere</span>
            </label>

            {reducedMotion && (
              <p className="settings-note">
                Your system’s Reduced Motion preference is active, so 3D motion is paused.
              </p>
            )}
          </div>
          <div className="settings-section">
            <h2 className="settings-label">Reading Mode</h2>
            <div className="segmented-group">
              {(
                [
                  ['SCROLL', 'Continuous Scroll'],
                  ['PAGINATED', 'Paginated Pages'],
                ] as Array<[ReadingMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={`editorial-btn editorial-btn--compact ${settings.readingMode === mode ? 'is-active' : ''}`}
                  onClick={() => onUpdate((s) => ({ ...s, readingMode: mode }))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-section">
            <h2 className="settings-label">Chapter Numerals</h2>
            <div className="segmented-group">
              {(
                [
                  ['MARGIN', 'Margin'],
                  ['DROP', 'Drop Cap'],
                ] as Array<[ChapterNumeralStyle, string]>
              ).map(([st, label]) => (
                <button
                  key={st}
                  type="button"
                  className={`editorial-btn editorial-btn--compact ${settings.chapterNumeralStyle === st ? 'is-active' : ''}`}
                  onClick={() => onUpdate((s) => ({ ...s, chapterNumeralStyle: st }))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-section settings-toggles">
            <label className="toggle-row">
              <input
                type="checkbox"
                checked={settings.showVerseNumbers}
                onChange={(e) => onUpdate((s) => ({ ...s, showVerseNumbers: e.target.checked }))}
              />
              <span>Inline Verse Numbers</span>
            </label>

            <label className="toggle-row">
              <input
                type="checkbox"
                checked={settings.showSectionHeadings}
                onChange={(e) => onUpdate((s) => ({ ...s, showSectionHeadings: e.target.checked }))}
              />
              <span>Editorial Section Headings</span>
            </label>

            <label className="toggle-row">
              <input
                type="checkbox"
                checked={settings.redLetterEnabled}
                onChange={(e) => onUpdate((s) => ({ ...s, redLetterEnabled: e.target.checked }))}
              />
              <span>Words of Jesus (Red-Letter)</span>
            </label>
          </div>

          <div className="settings-section">
            <h2 className="settings-label">Copy Format</h2>
            <div className="segmented-group">
              {(
                [
                  ['WITH_CITATION', 'With Citation'],
                  ['PLAIN_PROSE', 'Plain Prose'],
                  ['WITH_VERSE_NUMBERS', 'Numbered'],
                ] as Array<[CopyFormat, string]>
              ).map(([fmt, label]) => (
                <button
                  key={fmt}
                  type="button"
                  className={`editorial-btn editorial-btn--compact ${settings.copyFormat === fmt ? 'is-active' : ''}`}
                  onClick={() => onUpdate((s) => ({ ...s, copyFormat: fmt }))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-section">
            <h2 className="settings-label">Offline Study Backup</h2>
            <div className="backup-actions">
              <button type="button" className="editorial-btn" onClick={onExportJson}>
                Export JSON
              </button>
              <button type="button" className="editorial-btn" onClick={onExportMarkdown}>
                Export Markdown
              </button>
              <label className="editorial-btn file-import-label">
                <span>Restore JSON</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    file
                      .text()
                      .then((txt) => onImportJson(txt))
                      .catch(() => onImportJson(''));
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          <div className="settings-section">
            <h2 className="settings-label">
              {isTouch
                ? isPaginated
                  ? 'Touch Controls (Pages)'
                  : 'Touch Controls (Scroll)'
                : isPaginated
                  ? 'Controls & Shortcuts (Pages)'
                  : 'Controls & Shortcuts (Scroll)'}
            </h2>
            {isTouch ? (
              <p className="shortcuts-hint">
                {isPaginated
                  ? 'Swipe left or right (or tap page edges) to turn pages · Pinch to resize text · Tap any word to highlight, note, bookmark, or copy.'
                  : 'Scroll continuously across chapters & books · Pinch to resize text · Tap any word to highlight, note, bookmark, or copy.'}
              </p>
            ) : isPaginated ? (
              <p className="shortcuts-hint">
                <code>←</code> / <code>→</code>, <code>Space</code>, or wheel turns pages ·{' '}
                <code>[</code> / <code>]</code> chapters · <code>+</code> / <code>-</code> /{' '}
                <code>0</code> text size · <code>/</code> or <code>Ctrl+K</code> search ·{' '}
                <code>B</code> books · <code>A</code> archive · <code>M</code> switch to Scroll ·{' '}
                <code>T</code> settings.
              </p>
            ) : (
              <p className="shortcuts-hint">
                Scroll continuously across chapters &amp; books · <code>←</code> / <code>→</code> or{' '}
                <code>[</code> / <code>]</code> steps chapters · <code>+</code> / <code>-</code> /{' '}
                <code>0</code> text size · <code>/</code> or <code>Ctrl+K</code> search ·{' '}
                <code>B</code> books · <code>A</code> archive · <code>M</code> switch to Pages ·{' '}
                <code>T</code> settings.
              </p>
            )}
          </div>
      </div>
    </ModalDialog>
  );
}
