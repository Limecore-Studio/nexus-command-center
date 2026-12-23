// v1.15 (Item 13) — Settings › Appearance. The instrument theme and Rack,
// picked by looking rather than by reading. Both are free for everyone
// (v2, NCC#452).
//
// LimeLog's ThemeCard shape on purpose (and the lesson of StudyDesk Item 14):
// a flat grid of swatch + name.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  THEMES,
  preferredTheme,
  setPreferredTheme,
  useActiveTheme,
  type ThemeId,
} from '../lib/theme';

// Literal values, not tokens: a preview that followed the theme currently
// applied would show what you already have rather than what you would get.
// Four stops each — ground, panel, ink, signal.
const PREVIEW: Record<ThemeId, [string, string, string, string]> = {
  instrument: ['#0B0C0E', '#141618', '#E8E6E1', '#E8A33D'],
  rack: ['#1C1D1F', '#2A2C2F', '#E4DCC4', '#E4553A'],
};

export default function ThemePicker() {
  const { t } = useTranslation();
  const active = useActiveTheme();
  const [chosen, setChosen] = useState<ThemeId>(() => preferredTheme());

  return (
    <div className="py-2">
      <div className="grid grid-cols-3 gap-2 max-w-[360px]">
        {THEMES.map((id) => {
          const on = chosen === id && active === id;
          const name = t(`settings.themeName.${id}`);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setPreferredTheme(id);
                setChosen(id);
              }}
              className={`panel-2 p-1.5 flex flex-col gap-1.5 text-start transition-colors ${
                on ? 'border-text' : 'hover:border-text-faint'
              }`}
            >
              <span className="flex h-6 overflow-hidden border border-border" aria-hidden="true">
                {PREVIEW[id].map((c) => (
                  <span key={c} className="flex-1" style={{ background: c }} />
                ))}
              </span>
              <span className="flex items-center justify-between gap-1 text-xs font-medium">
                {name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
