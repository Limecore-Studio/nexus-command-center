// v1.24 (NCC#423) — the restructured Settings screen's own strings (setx.*):
// group and page names, row summaries, status words. Loaded with Settings,
// not at startup.
import { registerLazyStrings } from '../lazyStrings';
import STRINGS from './settingsNav.json';

registerLazyStrings(STRINGS);
