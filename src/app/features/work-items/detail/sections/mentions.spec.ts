import { insertMention, mentionedIds, mentionQuery } from './mentions';

describe('comment mentions', () => {
  it('finds the @word at the caret only after a space or at the start', () => {
    expect(mentionQuery('hi @te', 6)).toEqual({ start: 3, query: 'te' });
    expect(mentionQuery('@', 1)).toEqual({ start: 0, query: '' });
    expect(mentionQuery('mail a@b', 8)).toBeNull();
    expect(mentionQuery('no mention', 10)).toBeNull();
    expect(mentionQuery('@a\nb', 4)).toBeNull();
  });

  it('inserts the name and moves the caret after it', () => {
    expect(insertMention('hi @te!', 3, 6, 'Test User')).toEqual({ text: 'hi @Test User !', caret: 14 });
  });

  it('sends only mentions still in the text', () => {
    const picked = new Map([['u1', 'Test One'], ['u2', 'Test Two']]);
    expect(mentionedIds('thanks @Test One', picked)).toEqual(['u1']);
  });
});
