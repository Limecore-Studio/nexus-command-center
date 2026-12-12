// v1.24 polish kit — the kit's own strings (kit.*), loaded with the kit's
// components (src/components/kit/), not at startup. The wording is shared
// with StudyDesk and LimeLog, so the three apps say the same thing.
import { registerLazyStrings } from '../lazyStrings';
import STRINGS from './kit.json';

registerLazyStrings(STRINGS);
