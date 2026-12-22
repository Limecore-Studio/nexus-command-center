// Habit reminder texts (lib/habitMessages.ts). Loaded with the reminder code,
// not at startup.
import { registerLazyStrings } from '../lazyStrings';
import STRINGS from './habitNotif.json';

registerLazyStrings(STRINGS);
