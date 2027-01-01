// NCC#590 — the last step of setup (i18n/lazyStrings.ts).
import { registerLazyStrings } from '../lazyStrings';
import STRINGS from './setup.json';

registerLazyStrings(STRINGS);
