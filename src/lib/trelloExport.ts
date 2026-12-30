/** Send a mapped Trello board draft to the Trello API. Server only. */
import type { Workspace } from "./types";
import { buildTrelloBoard, type TrelloLabelSet } from "./trelloMapping";
import {
  addTrelloCheckItem,
  createTrelloBoard,
  createTrelloCard,
  createTrelloChecklist,
  createTrelloLabel,
  createTrelloList,
} from "./trelloApi";

export type TrelloExportResult = {
  boardId: string;
  boardUrl: string;
  boardName: string;
  lists: number;
  cards: number;
  checklists: number;
};

const FALLBACK_COLORS = ["blue", "purple", "orange", "sky", "lime", "pink"];

export function labelColor(name: string, labels: TrelloLabelSet, index: number): string {
  if (name === labels.high) return "red";
  if (name === labels.medium) return "yellow";
  if (name === labels.low) return "green";
  return FALLBACK_COLORS[index % FALLBACK_COLORS.length];
}

/** Create a new Trello board with lists per phase, cards per task, labels and checklists. */
export async function exportWorkspaceToTrello(token: string, ws: Workspace, labels: TrelloLabelSet): Promise<TrelloExportResult> {
  const draft = buildTrelloBoard(ws, labels);
  const board = await createTrelloBoard(token, {
    name: draft.name,
    desc: draft.desc,
    defaultLists: false,
  });

  // Create the labels once per board and reuse them on cards.
  const labelNames = new Set<string>();
  for (const list of draft.lists) {
    for (const card of list.cards) {
      for (const label of card.labels) labelNames.add(label);
    }
  }
  const labelIds = new Map<string, string>();
  let labelIndex = 0;
  for (const name of labelNames) {
    const created = await createTrelloLabel(token, board.id, name, labelColor(name, labels, labelIndex));
    labelIds.set(name, created.id);
    labelIndex++;
  }

  let cardCount = 0;
  let checklistCount = 0;
  for (const listDraft of draft.lists) {
    const list = await createTrelloList(token, board.id, listDraft.name, listDraft.pos);
    for (const cardDraft of listDraft.cards) {
      const idLabels = cardDraft.labels.map((name) => labelIds.get(name)).filter(Boolean).join(",");
      const card = await createTrelloCard(token, list.id, {
        name: cardDraft.name,
        desc: cardDraft.desc,
        // Noon UTC keeps the date on the same day for users in most time zones.
        due: cardDraft.due ? `${cardDraft.due}T12:00:00.000Z` : undefined,
        pos: cardDraft.pos,
        idLabels: idLabels || undefined,
      });
      cardCount++;
      for (const checklistDraft of cardDraft.checklists) {
        const checklist = await createTrelloChecklist(token, card.id, checklistDraft.name);
        checklistCount++;
        for (const item of checklistDraft.items) {
          await addTrelloCheckItem(token, checklist.id, item.name, item.complete);
        }
      }
    }
  }

  return {
    boardId: board.id,
    boardUrl: board.url,
    boardName: board.name,
    lists: draft.lists.length,
    cards: cardCount,
    checklists: checklistCount,
  };
}
