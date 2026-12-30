/**
 * Small Trello REST API client. Runs only on the server.
 * The app API key comes from TRELLO_API_KEY. The user token comes from the token store.
 */

const TRELLO_API = "https://api.trello.com/1";

export class TrelloApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "TrelloApiError";
    this.status = status;
  }
}

type ParamValue = string | number | boolean | undefined;

async function trelloRequest<T>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  token: string,
  params: Record<string, ParamValue> = {},
): Promise<T> {
  const key = process.env.TRELLO_API_KEY;
  if (!key) throw new TrelloApiError(0, "Trello is not set up. Add TRELLO_API_KEY.");
  if (!token) throw new TrelloApiError(401, "Trello is not connected.");

  const search = new URLSearchParams();
  search.set("key", key);
  search.set("token", token);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(name, String(value));
  }

  let url = `${TRELLO_API}${path}`;
  const init: RequestInit = { method, headers: { Accept: "application/json" } };
  if (method === "POST") {
    init.body = search;
    init.headers = { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" };
  } else {
    url += `?${search.toString()}`;
  }

  const res = await fetch(url, { ...init, cache: "no-store" });
  const text = await res.text();
  if (!res.ok) {
    let detail = text.slice(0, 200);
    try {
      const parsed = JSON.parse(text) as { message?: string };
      if (parsed.message) detail = parsed.message;
    } catch {
      // keep the raw text
    }
    throw new TrelloApiError(res.status, `Trello API error (${res.status}): ${detail || res.statusText}`);
  }
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined as T;
  }
}

export type TrelloMember = { id: string; username: string; fullName?: string };

/** Check a user token and get the Trello member behind it. */
export async function getTrelloMember(token: string): Promise<TrelloMember> {
  const member = await trelloRequest<TrelloMember>("GET", "/members/me", token, { fields: "id,username,fullName" });
  if (!member?.id || !member?.username) throw new TrelloApiError(401, "Trello token is not valid.");
  return { id: member.id, username: member.username, fullName: member.fullName };
}

export async function createTrelloBoard(
  token: string,
  opts: { name: string; desc?: string; defaultLists?: boolean },
): Promise<{ id: string; name: string; url: string }> {
  const board = await trelloRequest<{ id: string; name?: string; url?: string; shortUrl?: string }>("POST", "/boards", token, {
    name: opts.name,
    desc: opts.desc,
    defaultLists: opts.defaultLists ? "true" : "false",
  });
  if (!board?.id) throw new TrelloApiError(502, "Trello did not return a new board.");
  return {
    id: board.id,
    name: board.name || opts.name,
    url: board.url || board.shortUrl || `https://trello.com/b/${board.id}`,
  };
}

export async function createTrelloList(
  token: string,
  boardId: string,
  name: string,
  pos: number,
): Promise<{ id: string; name: string }> {
  const list = await trelloRequest<{ id: string; name?: string }>("POST", "/lists", token, { idBoard: boardId, name, pos });
  if (!list?.id) throw new TrelloApiError(502, "Trello did not return a new list.");
  return { id: list.id, name: list.name || name };
}

export async function createTrelloLabel(
  token: string,
  boardId: string,
  name: string,
  color: string,
): Promise<{ id: string; name: string }> {
  const label = await trelloRequest<{ id: string; name?: string }>("POST", `/boards/${boardId}/labels`, token, { name, color });
  if (!label?.id) throw new TrelloApiError(502, "Trello did not return a new label.");
  return { id: label.id, name: label.name || name };
}

export async function createTrelloCard(
  token: string,
  listId: string,
  card: { name: string; desc?: string; due?: string; pos?: number; idLabels?: string },
): Promise<{ id: string; url?: string }> {
  const created = await trelloRequest<{ id: string; url?: string; shortUrl?: string }>("POST", "/cards", token, {
    idList: listId,
    name: card.name,
    desc: card.desc,
    due: card.due,
    pos: card.pos,
    idLabels: card.idLabels,
  });
  if (!created?.id) throw new TrelloApiError(502, "Trello did not return a new card.");
  return { id: created.id, url: created.url || created.shortUrl };
}

export async function createTrelloChecklist(token: string, cardId: string, name: string): Promise<{ id: string }> {
  const checklist = await trelloRequest<{ id: string }>("POST", "/checklists", token, { idCard: cardId, name });
  if (!checklist?.id) throw new TrelloApiError(502, "Trello did not return a new checklist.");
  return { id: checklist.id };
}

export async function addTrelloCheckItem(
  token: string,
  checklistId: string,
  name: string,
  complete?: boolean,
): Promise<{ id: string }> {
  const item = await trelloRequest<{ id: string }>("POST", `/checklists/${checklistId}/checkItems`, token, {
    name,
    checked: complete ? "true" : "false",
  });
  if (!item?.id) throw new TrelloApiError(502, "Trello did not add a checklist item.");
  return { id: item.id };
}
