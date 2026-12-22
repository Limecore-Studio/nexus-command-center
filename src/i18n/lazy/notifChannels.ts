// Android notification category names (lib/notifications.ts). Loaded when a
// category is first created, not at startup.
import { registerLazyStrings } from '../lazyStrings';
import STRINGS from './notifChannels.json';

registerLazyStrings(STRINGS);
