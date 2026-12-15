import { describe, expect, it } from 'vitest';
import { boardMove, moveNeedsInput } from './board-moves';

describe('boardMove', () => {
  it('maps the forward moves', () => {
    expect(boardMove('todo', 'in_progress')).toBe('start');
    expect(boardMove('todo', 'done')).toBe('complete');
    expect(boardMove('in_progress', 'in_review')).toBe('submit_review');
    expect(boardMove('in_progress', 'done')).toBe('complete');
    expect(boardMove('in_review', 'done')).toBe('approve');
  });
  it('maps the backward and side moves', () => {
    expect(boardMove('in_review', 'in_progress')).toBe('back_from_review');
    expect(boardMove('on_hold', 'in_progress')).toBe('resume');
    expect(boardMove('done', 'in_progress')).toBe('reopen');
    expect(boardMove('todo', 'on_hold')).toBe('hold');
    expect(boardMove('in_progress', 'on_hold')).toBe('hold');
  });
  it('refuses moves the board has no action for', () => {
    expect(boardMove('todo', 'todo')).toBeNull();
    expect(boardMove('todo', 'in_review')).toBeNull();
    expect(boardMove('done', 'todo')).toBeNull();
    expect(boardMove('in_review', 'on_hold')).toBeNull();
    expect(boardMove('on_hold', 'done')).toBeNull();
  });
  it('knows which moves ask for text', () => {
    expect(moveNeedsInput('hold')).toBe('reason');
    expect(moveNeedsInput('reopen')).toBe('reason');
    expect(moveNeedsInput('submit_review')).toBe('note');
    expect(moveNeedsInput('start')).toBeNull();
  });
});
