/** Send a mapped Monday board draft to the Monday.com API. Server only. */
import type { Workspace } from "./types";
import { buildMondayBoard, type MondayLabelSet } from "./mondayMapping";
import {
  createMondayBoard,
  createMondayColumn,
  createMondayGroup,
  createMondayItem,
  getMondayMe,
  listMondayWorkspaces,
} from "./mondayApi";

export type MondayExportResult = {
  boardId: string;
  boardUrl: string;
  boardName: string;
  groups: number;
  items: number;
  columns: number;
};

/** Build the board URL from the account slug when Monday does not return one. */
export function mondayBoardUrl(boardId: string, accountSlug?: string, returnedUrl?: string): string {
  if (returnedUrl) return returnedUrl;
  if (accountSlug) return `https://${accountSlug}.monday.com/boards/${boardId}`;
  return `https://monday.com/boards/${boardId}`;
}

/**
 * Create a new Monday board with a group per phase, columns and one item per task.
 * The board goes in the first workspace the user has, or in the default workspace when there is none.
 */
export async function exportWorkspaceToMonday(
  token: string,
  ws: Workspace,
  labels: MondayLabelSet,
): Promise<MondayExportResult> {
  const me = await getMondayMe(token);
  const workspaces = await listMondayWorkspaces(token);
  const workspaceId = workspaces[0]?.id;

  const draft = buildMondayBoard(ws, labels);
  const board = await createMondayBoard(token, { name: draft.name, workspaceId });

  // Create the columns once and remember their real ids for the item values.
  const columnIds = new Map<string, string>();
  for (const column of draft.columns) {
    const created = await createMondayColumn(token, board.id, {
      title: column.title,
      type: column.type,
      defaults: column.defaults,
    });
    columnIds.set(column.key, created.id);
  }

  let itemCount = 0;
  for (const groupDraft of draft.groups) {
    const group = await createMondayGroup(token, board.id, groupDraft.name);
    for (const itemDraft of groupDraft.items) {
      const columnValues: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(itemDraft.columnValues)) {
        const columnId = columnIds.get(key);
        if (columnId && value !== undefined) columnValues[columnId] = value;
      }
      await createMondayItem(token, board.id, group.id, {
        name: itemDraft.name,
        columnValues,
      });
      itemCount++;
    }
  }

  return {
    boardId: board.id,
    boardUrl: mondayBoardUrl(board.id, me.accountSlug, board.url),
    boardName: board.name,
    groups: draft.groups.length,
    items: itemCount,
    columns: draft.columns.length,
  };
}
