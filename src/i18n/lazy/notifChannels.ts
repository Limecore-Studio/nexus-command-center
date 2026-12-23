// Android notification category names and the refusals the user reads
// (lib/notifications.ts). Loaded on first use, not at startup.
import { registerLazyStrings } from '../lazyStrings';
import STRINGS from './notifChannels.json';

registerLazyStrings(STRINGS);
