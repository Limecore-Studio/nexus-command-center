import { describe, it, expect } from 'vitest';
import { splitQuestion } from './splitQuestion';

describe('splitQuestion', () => {
  it('splits after the first question mark, in every script we use', () => {
    expect(splitQuestion('Wipe all data? This cannot be undone.')).toEqual({ heading: 'Wipe all data?', body: 'This cannot be undone.' });
    expect(splitQuestion('要删除吗？此操作无法撤销。')).toEqual({ heading: '要删除吗？', body: '此操作无法撤销。' });
    expect(splitQuestion('هل تريد المسح؟ لا يمكن التراجع.')).toEqual({ heading: 'هل تريد المسح؟', body: 'لا يمكن التراجع.' });
    expect(splitQuestion('¿Eliminar “Café”?')).toEqual({ heading: '¿Eliminar “Café”?', body: '' });
  });

  it('keeps a text without a question whole', () => {
    expect(splitQuestion('Signed out.')).toEqual({ heading: 'Signed out.', body: '' });
  });
});
