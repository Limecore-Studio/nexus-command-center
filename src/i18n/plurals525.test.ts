// NCC#525 — "1 courses", "1 classes", "Imported 1 transactions."
import { describe, it, expect, beforeAll } from 'vitest';
import i18n, { setLanguage } from '.';

beforeAll(() => setLanguage('en'));

describe('a count of one', () => {
  it.each([
    ['dash.coursesCount', '1 course'],
    ['fin.port.classesCount', '1 class'],
    ['fin.port.sectorsCount', '1 sector'],
    ['fin.imp.doneCount', 'Imported 1 transaction.'],
    ['fin.imp.exportAll', 'Export 1 transaction'],
    ['fin.imp.rowsFound', '1 row found'],
    ['fin.dtg.sessions', '1 session'],
    ['fin.tbl.ofCount', '1 position'],
  ])('%s reads "%s"', (key, text) => {
    expect(i18n.t(key, { count: 1 })).toBe(text);
    expect(i18n.t(key, { count: 2 })).toMatch(/2 (courses|classes|sectors|transactions|rows|sessions|positions)/);
  });
});
