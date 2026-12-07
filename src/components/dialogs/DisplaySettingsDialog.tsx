import { useEffect, useId, useState } from 'react';
import {
  MAX_FONT_SIZE_SP,
  MIN_FONT_SIZE_SP,
  type ChapterNumeralStyle,
  type CopyFormat,
  type FontCategory,
  type PageAnimationStyle,
  type ReaderSettings,
  type ReadingMode,
} from '../../data/models';
import {
  DARK_THEMES,
  FONTS,
  LIGHT_THEMES,
  PALETTES,
  SANS_FONTS,
  SERIF_FONTS,
  THEME_LIST,
} from '../../theme/palettes';
import { useViewportFlags } from '../../utils/viewport';
import { IconChevronDown } from '../Icons';
import { ModalDialog, useMediaMatches } from './ModalDialog';

const GENESIS_1_1_SAMPLE = 'In the beginning God created the heavens and the earth.';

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
  const { isPhonePortrait } = useViewportFlags();
  const reducedMotion = useMediaMatches('(prefers-reduced-motion: reduce)');
  const systemPrefersDark = useMediaMatches('(prefers-color-scheme: dark)');
  const [expandedFontCategory, setExpandedFontCategory] = useState<FontCategory | null>(null);
  const [expandedThemeGroup, setExpandedThemeGroup] = useState<'LIGHT' | 'DARK' | null>(null);
  const fontPickerPanelId = useId();
  const themePickerPanelId = useId();

  useEffect(() => {
    if (!open) {
      setExpandedFontCategory(null);
      setExpandedThemeGroup(null);
    }
  }, [open]);

  const activeFont = FONTS[settings.fontChoice] ?? FONTS.GEOMETRIC_SANS;
  const activeCategory = activeFont.category;
  const expandedFonts =
    expandedFontCategory === 'SERIF'
      ? SERIF_FONTS
      : expandedFontCategory === 'SANS'
        ? SANS_FONTS
        : [];

  const effectiveThemeKey = settings.followSystemTheme
    ? systemPrefersDark
      ? settings.preferredDarkTheme
      : settings.preferredLightTheme
    : settings.theme;
  const activePalette = PALETTES[effectiveThemeKey] ?? PALETTES.WARM_CREAM;
  const activeThemeGroup: 'LIGHT' | 'DARK' = activePalette.isDark ? 'DARK' : 'LIGHT';
  const lightPreviewPalette =
    !activePalette.isDark
      ? activePalette
      : (PALETTES[settings.preferredLightTheme] ?? PALETTES.WARM_CREAM);
  const darkPreviewPalette =
    activePalette.isDark
      ? activePalette
      : (PALETTES[settings.preferredDarkTheme] ?? PALETTES.SOFT_CHARCOAL);
  const expandedThemes =
    expandedThemeGroup === 'LIGHT'
      ? LIGHT_THEMES
      : expandedThemeGroup === 'DARK'
        ? DARK_THEMES
        : [];

  const toggleFontCategory = (category: FontCategory) => {
    setExpandedFontCategory((prev) => (prev === category ? null : category));
  };

  const toggleThemeGroup = (group: 'LIGHT' | 'DARK') => {
    setExpandedThemeGroup((prev) => (prev === group ? null : group));
  };

  return (
    <ModalDialog open={open} title="Display & Typography" onClose={onClose} wide>
      <div className="display-settings-single">
        <div className="settings-section">
          <h2 className="settings-label">Typeface</h2>
          <div className="font-category-grid">
            {(
              [
                {
                  category: 'SERIF' as const,
                  label: 'Serif',
                  count: SERIF_FONTS.length,
                  previewFamily:
                    activeCategory === 'SERIF'
                      ? activeFont.cssFamily
                      : FONTS.SOURCE_SERIF_4.cssFamily,
                },
                {
                  category: 'SANS' as const,
                  label: 'Sans Serif',
                  count: SANS_FONTS.length,
                  previewFamily:
                    activeCategory === 'SANS'
                      ? activeFont.cssFamily
                      : FONTS.ATKINSON_HYPERLEGIBLE.cssFamily,
                },
              ]
            ).map((group) => {
              const isSelectedGroup = activeCategory === group.category;
              const isExpanded = expandedFontCategory === group.category;
              return (
                <button
                  key={group.category}
                  type="button"
                  className={`font-category-btn ${isSelectedGroup ? 'is-active' : ''} ${isExpanded ? 'is-expanded' : ''}`}
                  aria-expanded={isExpanded}
                  aria-controls={fontPickerPanelId}
                  onClick={() => toggleFontCategory(group.category)}
                >
                  <span className="font-category-btn__copy">
                    <strong
                      className="font-category-btn__title"
                      style={{ fontFamily: group.previewFamily }}
                    >
                      {group.label}
                    </strong>
                    <span className="font-category-btn__meta">
                      {isSelectedGroup ? activeFont.label : `${group.count} typefaces`}
                    </span>
                  </span>
                  <IconChevronDown size={15} className="font-category-btn__chevron" />
                </button>
              );
            })}
          </div>

          {expandedFontCategory && (
            <div
              id={fontPickerPanelId}
              className="font-picker-panel"
              role="region"
              aria-label={
                expandedFontCategory === 'SERIF' ? 'Serif typefaces' : 'Sans serif typefaces'
              }
            >
              <div className="font-picker-panel__head">
                <span className="font-picker-panel__title">
                  {expandedFontCategory === 'SERIF' ? 'Serif Typefaces' : 'Sans Serif Typefaces'}
                </span>
                <span className="font-picker-panel__ref">Genesis 1:1</span>
              </div>
              <div className="font-option-list">
                {expandedFonts.map((f) => {
                  const isCurrent = settings.fontChoice === f.choice;
                  return (
                    <button
                      key={f.choice}
                      type="button"
                      className={`font-option-card ${isCurrent ? 'is-active' : ''}`}
                      aria-pressed={isCurrent}
                      onClick={() => onUpdate((s) => ({ ...s, fontChoice: f.choice }))}
                    >
                      <span className="font-option-card__head">
                        <span className="font-option-card__identity">
                          <strong
                            className="font-option-card__name"
                            style={{ fontFamily: f.cssFamily }}
                          >
                            {f.label}
                          </strong>
                          <span className="font-option-card__sub">{f.subtitle}</span>
                        </span>
                        {isCurrent && <span className="font-option-card__badge">Selected</span>}
                      </span>
                      <span
                        className="font-option-card__sample"
                        style={{ fontFamily: f.cssFamily }}
                      >
                        {GENESIS_1_1_SAMPLE}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="settings-section settings-sliders">
          <div className="slider-control">
            <div className="slider-control__head">
              <span>Type Size</span>
              <span className="slider-control__val">{settings.fontSizeSp} sp</span>
            </div>
            <div className="slider-control__track">
              <button
                type="button"
                className="editorial-btn editorial-btn--compact stepper-btn"
                aria-label="Decrease type size"
                onClick={() =>
                  onUpdate((s) => ({
                    ...s,
                    fontSizeSp: Math.max(MIN_FONT_SIZE_SP, s.fontSizeSp - 1),
                  }))
                }
              >
                −
              </button>
              <input
                type="range"
                min={MIN_FONT_SIZE_SP}
                max={MAX_FONT_SIZE_SP}
                step={1}
                value={settings.fontSizeSp}
                onChange={(e) => onUpdate((s) => ({ ...s, fontSizeSp: Number(e.target.value) }))}
              />
              <button
                type="button"
                className="editorial-btn editorial-btn--compact stepper-btn"
                aria-label="Increase type size"
                onClick={() =>
                  onUpdate((s) => ({
                    ...s,
                    fontSizeSp: Math.min(MAX_FONT_SIZE_SP, s.fontSizeSp + 1),
                  }))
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
            <span>Justify text</span>
          </label>
        </div>

        <div className="settings-section">
          <h2 className="settings-label">Paper Palette</h2>
          <div className="font-category-grid">
            {(
              [
                {
                  group: 'LIGHT' as const,
                  label: 'Light',
                  count: LIGHT_THEMES.length,
                  palette: lightPreviewPalette,
                },
                {
                  group: 'DARK' as const,
                  label: 'Dark',
                  count: DARK_THEMES.length,
                  palette: darkPreviewPalette,
                },
              ]
            ).map((item) => {
              const isSelectedGroup = activeThemeGroup === item.group;
              const isExpanded = expandedThemeGroup === item.group;
              return (
                <button
                  key={item.group}
                  type="button"
                  className={`font-category-btn theme-category-btn ${isSelectedGroup ? 'is-active' : ''} ${isExpanded ? 'is-expanded' : ''}`}
                  aria-expanded={isExpanded}
                  aria-controls={themePickerPanelId}
                  onClick={() => toggleThemeGroup(item.group)}
                >
                  <span className="theme-category-btn__lead">
                    <span
                      className="theme-category-btn__swatch"
                      style={{
                        backgroundColor: item.palette.paper,
                        borderColor: item.palette.hairline,
                      }}
                      aria-hidden="true"
                    >
                      <span style={{ backgroundColor: item.palette.ink }} />
                      <span style={{ backgroundColor: item.palette.accent }} />
                    </span>
                    <span className="font-category-btn__copy">
                      <strong className="font-category-btn__title">{item.label}</strong>
                      <span className="font-category-btn__meta">
                        {isSelectedGroup ? activePalette.label : `${item.count} themes`}
                      </span>
                    </span>
                  </span>
                  <IconChevronDown size={15} className="font-category-btn__chevron" />
                </button>
              );
            })}
          </div>

          {expandedThemeGroup && (
            <div
              id={themePickerPanelId}
              className="font-picker-panel"
              role="region"
              aria-label={expandedThemeGroup === 'LIGHT' ? 'Light themes' : 'Dark themes'}
            >
              <div className="font-picker-panel__head">
                <span className="font-picker-panel__title">
                  {expandedThemeGroup === 'LIGHT' ? 'Light Paper Themes' : 'Dark Paper Themes'}
                </span>
                <span className="font-picker-panel__ref">Genesis 1:1</span>
              </div>
              <div className="theme-option-list">
                {expandedThemes.map((t) => {
                  const isCurrent = !settings.followSystemTheme && settings.theme === t.theme;
                  return (
                    <button
                      key={t.theme}
                      type="button"
                      className={`theme-option-card ${isCurrent ? 'is-active' : ''}`}
                      aria-pressed={isCurrent}
                      style={{
                        backgroundColor: t.paper,
                        color: t.ink,
                        borderColor: isCurrent ? t.accent : t.hairline,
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
                      <span className="theme-option-card__head">
                        <span className="theme-option-card__identity">
                          <span
                            className="theme-tile__dot"
                            style={{ borderColor: t.hairline }}
                            aria-hidden="true"
                          >
                            <span style={{ backgroundColor: t.desk }} />
                            <span style={{ backgroundColor: t.accent }} />
                          </span>
                          <strong className="theme-option-card__name">{t.label}</strong>
                        </span>
                        {isCurrent && (
                          <span
                            className="font-option-card__badge"
                            style={{ color: t.accent }}
                          >
                            Selected
                          </span>
                        )}
                      </span>
                      <span
                        className="theme-option-card__sample"
                        style={{ color: t.inkSecondary }}
                      >
                        {GENESIS_1_1_SAMPLE}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

          <div className="settings-section settings-toggles">
            <label className="toggle-row">
              <input
                type="checkbox"
                checked={settings.followSystemTheme}
                onChange={(e) => onUpdate((s) => ({ ...s, followSystemTheme: e.target.checked }))}
              />
              <span>Follow system theme</span>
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
              <span>Page animations</span>
            </label>

            {settings.pageTurnAnimations && (
              <div className="preferred-theme-pair">
                <div className="preferred-theme-group">
                  <span className="settings-sublabel">Animation Style</span>
                  <div className="segmented-group" role="group" aria-label="Page animation style">
                    {(
                      [
                        ['WORD_FADE', 'Word Fade'],
                        ['BOOK', 'Page Turn'],
                        ['TERMINAL', 'Typewriter'],
                      ] as Array<[PageAnimationStyle, string]>
                    ).map(([styleKey, label]) => (
                      <button
                        key={styleKey}
                        type="button"
                        aria-pressed={settings.pageAnimationStyle === styleKey}
                        className={`editorial-btn editorial-btn--compact ${settings.pageAnimationStyle === styleKey ? 'is-active' : ''}`}
                        onClick={() =>
                          onUpdate((s) => ({ ...s, pageAnimationStyle: styleKey }))
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {settings.pageAnimationStyle === 'WORD_FADE' && (
                  <div className="slider-control">
                    <div className="slider-control__head">
                      <span>Fade Speed</span>
                      <span className="slider-control__val">
                        {settings.wordFadeSpeed <= 20
                          ? `Slow (${settings.wordFadeSpeed}%)`
                          : settings.wordFadeSpeed >= 95
                            ? `Max (${settings.wordFadeSpeed}%)`
                            : `${settings.wordFadeSpeed}%`}
                      </span>
                    </div>
                    <div className="slider-control__track">
                      <button
                        type="button"
                        className="editorial-btn editorial-btn--compact stepper-btn"
                        aria-label="Decrease fade speed"
                        onClick={() =>
                          onUpdate((s) => ({
                            ...s,
                            wordFadeSpeed: Math.max(1, s.wordFadeSpeed - 5),
                          }))
                        }
                      >
                        −
                      </button>
                      <input
                        type="range"
                        aria-label="Word fade animation speed"
                        min={1}
                        max={100}
                        step={1}
                        value={settings.wordFadeSpeed}
                        onChange={(e) =>
                          onUpdate((s) => ({
                            ...s,
                            wordFadeSpeed: Number(e.target.value),
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="editorial-btn editorial-btn--compact stepper-btn"
                        aria-label="Increase fade speed"
                        onClick={() =>
                          onUpdate((s) => ({
                            ...s,
                            wordFadeSpeed: Math.min(100, s.wordFadeSpeed + 5),
                          }))
                        }
                      >
                        +
                      </button>
                    </div>
                  </div>
                )}

                {settings.pageAnimationStyle === 'TERMINAL' && (
                  <div className="slider-control">
                    <div className="slider-control__head">
                      <span>Typing Speed</span>
                      <span className="slider-control__val">
                        {settings.terminalTypingSpeed <= 20
                          ? `Slow (${settings.terminalTypingSpeed}%)`
                          : settings.terminalTypingSpeed >= 95
                            ? `Max (${settings.terminalTypingSpeed}%)`
                            : `${settings.terminalTypingSpeed}%`}
                      </span>
                    </div>
                    <div className="slider-control__track">
                      <button
                        type="button"
                        className="editorial-btn editorial-btn--compact stepper-btn"
                        aria-label="Decrease typing speed"
                        onClick={() =>
                          onUpdate((s) => ({
                            ...s,
                            terminalTypingSpeed: Math.max(1, s.terminalTypingSpeed - 5),
                          }))
                        }
                      >
                        −
                      </button>
                      <input
                        type="range"
                        aria-label="Terminal typing animation speed"
                        min={1}
                        max={100}
                        step={1}
                        value={settings.terminalTypingSpeed}
                        onChange={(e) =>
                          onUpdate((s) => ({
                            ...s,
                            terminalTypingSpeed: Number(e.target.value),
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="editorial-btn editorial-btn--compact stepper-btn"
                        aria-label="Increase typing speed"
                        onClick={() =>
                          onUpdate((s) => ({
                            ...s,
                            terminalTypingSpeed: Math.min(100, s.terminalTypingSpeed + 5),
                          }))
                        }
                      >
                        +
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {reducedMotion && <p className="settings-note">Reduced motion active</p>}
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
              <span>Verse Numbers</span>
            </label>

            <label className="toggle-row">
              <input
                type="checkbox"
                checked={settings.showSectionHeadings}
                onChange={(e) => onUpdate((s) => ({ ...s, showSectionHeadings: e.target.checked }))}
              />
              <span>Section Headings</span>
            </label>

            <label className="toggle-row">
              <input
                type="checkbox"
                checked={settings.redLetterEnabled}
                onChange={(e) => onUpdate((s) => ({ ...s, redLetterEnabled: e.target.checked }))}
              />
              <span>Red-Letter</span>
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
      </div>
    </ModalDialog>
  );
}
