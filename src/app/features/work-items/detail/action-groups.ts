import { WorkItemAction } from '../data/work-item.models';

const PRIMARY_ORDER: readonly WorkItemAction[] = ['approve_closure', 'start', 'resume', 'close', 'reopen', 'unarchive'];
const SECONDARY: readonly WorkItemAction[] = ['post_update', 'edit', 'hold'];
const MORE: readonly WorkItemAction[] = ['manage_people', 'change_confidentiality', 'transfer', 'request_update', 'withdraw_closure', 'cancel', 'archive', 'delete'];

export interface ActionGroups { primary: WorkItemAction | null; secondary: WorkItemAction[]; more: WorkItemAction[]; }

/**
 * Splits the server's allowedActions into the header buttons: one main button, a few outlined ones and the "more" menu.
 * Only actions the server allows show, and none of them is dropped; "people and access" covers "who can see it" when both are allowed.
 */
export function groupActions(allowed: ReadonlySet<string>): ActionGroups {
  const main = PRIMARY_ORDER.filter((a) => allowed.has(a));
  return {
    primary: main[0] ?? null,
    // The other main steps (e.g. "Close" on an item not started yet) stay one click away.
    secondary: [...main.slice(1), ...SECONDARY.filter((a) => allowed.has(a))],
    more: MORE.filter((a) => allowed.has(a) && !(a === 'change_confidentiality' && allowed.has('manage_people'))),
  };
}
