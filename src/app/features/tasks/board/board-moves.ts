import { TaskStatus } from '../data/task.models';

/** What a drop from one board column to another does (06-frontend §4 "board move → action mapping"). */
export type BoardMove =
  | 'start' | 'complete' | 'submit_review' | 'hold' | 'resume' | 'reopen' | 'approve'
  /** In review → in progress: the submitter withdraws, a reviewer asks for changes (decided after reading the task). */
  | 'back_from_review';

/** Maps a drop to its action, or null when the board does not allow it (the server's allowedMoves still judges). */
export function boardMove(from: TaskStatus, to: TaskStatus): BoardMove | null {
  if (from === to) return null;
  if (to === 'on_hold') return from === 'todo' || from === 'in_progress' ? 'hold' : null;
  switch (from) {
    case 'todo': return to === 'in_progress' ? 'start' : to === 'done' ? 'complete' : null;
    case 'in_progress': return to === 'in_review' ? 'submit_review' : to === 'done' ? 'complete' : null;
    case 'in_review': return to === 'done' ? 'approve' : to === 'in_progress' ? 'back_from_review' : null;
    case 'on_hold': return to === 'in_progress' ? 'resume' : null;
    case 'done': return to === 'in_progress' ? 'reopen' : null;
    default: return null;
  }
}

/** Moves that ask for text first: hold and reopen need a reason; a submission takes an optional note. */
export function moveNeedsInput(m: BoardMove): 'reason' | 'note' | null {
  return m === 'hold' || m === 'reopen' ? 'reason' : m === 'submit_review' ? 'note' : null;
}
