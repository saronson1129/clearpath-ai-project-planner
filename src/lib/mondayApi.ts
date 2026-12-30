/**
 * Small Monday.com GraphQL client. Runs only on the server.
 * The user's personal API token comes from the token store.
 */

const MONDAY_API = "https://api.monday.com/v2";

/** Monday access header. Requests without it will be rejected in the future. */
const MONDAY_API_VERSION = "2024-10";

export class MondayApiError extends Error {
  status: number;
  /** Name of the export step that failed (workspace, board, column, group, item). */
  step?: string;
  constructor(status: number, message: string, step?: string) {
    super(message);
    this.name = "MondayApiError";
    this.status = status;
    this.step = step;
  }
}

type GraphqlReply<T> = {
  data?: T;
  errors?: { message?: string }[];
  error_message?: string;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function mondayGraphql<T>(token: string, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  if (!token) throw new MondayApiError(401, "Monday is not connected.");

  const init: RequestInit = {
    method: "POST",
    headers: {
      Authorization: token,
      "Content-Type": "application/json",
      Accept: "application/json",
      "API-Version": MONDAY_API_VERSION,
    },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  };

  // Small retry for a dropped connection or a rate limit reply. Other replies are not retried,
  // so a create call is never sent twice after a server error.
  let res: Response | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      res = await fetch(MONDAY_API, init);
      if (res.status === 429 && attempt < 2) {
        await sleep(400 * (attempt + 1));
        continue;
      }
      break;
    } catch (e) {
      if (attempt < 2) {
        await sleep(400 * (attempt + 1));
        continue;
      }
      const detail = e instanceof Error ? e.message : String(e);
      throw new MondayApiError(502, `Could not reach Monday: ${detail}`);
    }
  }
  if (!res) throw new MondayApiError(502, "Monday API request failed.");

  const text = await res.text();
  let parsed: GraphqlReply<T> | null = null;
  try {
    parsed = text ? (JSON.parse(text) as GraphqlReply<T>) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    if (res.status === 401) throw new MondayApiError(401, "Monday token is not valid.");
    const detail = parsed?.errors?.[0]?.message || parsed?.error_message || text.slice(0, 200) || res.statusText;
    throw new MondayApiError(res.status, `Monday API error (${res.status}): ${detail}`);
  }

  if (parsed?.errors?.length) {
    const detail = parsed.errors[0]?.message || "Unknown error";
    if (/not authenticated|invalid token|unauthori[sz]ed|authentication failed/i.test(detail)) {
      throw new MondayApiError(401, "Monday token is not valid.");
    }
    throw new MondayApiError(502, `Monday API error: ${detail}`);
  }

  if (!parsed || !parsed.data) throw new MondayApiError(502, "Monday returned an empty reply.");
  return parsed.data;
}

export type MondayMe = { id: string; name: string; accountSlug?: string };

/** Check a user token and get the Monday user behind it. */
export async function getMondayMe(token: string): Promise<MondayMe> {
  const data = await mondayGraphql<{
    me?: { id?: string | number; name?: string; account?: { slug?: string } | null } | null;
  }>(token, "query { me { id name account { slug } } }");
  const me = data.me;
  if (!me?.id || !me?.name) throw new MondayApiError(401, "Monday token is not valid.");
  return { id: String(me.id), name: me.name, accountSlug: me.account?.slug || undefined };
}

export type MondayWorkspace = { id: string; name: string };

/** List the workspaces the user can see. Empty and 0 ids are dropped. */
export async function listMondayWorkspaces(token: string): Promise<MondayWorkspace[]> {
  const data = await mondayGraphql<{ workspaces?: { id?: string | number; name?: string }[] }>(
    token,
    "query { workspaces { id name } }",
  );
  return (data.workspaces || [])
    .filter((w) => w && w.id !== undefined && w.id !== null)
    .map((w) => ({ id: String(w.id).trim(), name: w.name || "" }))
    .filter((w) => w.id !== "" && w.id !== "0");
}

/**
 * Create a new public board.
 * workspace_id is sent only when there is a real workspace id. Never send 0 or an empty string.
 */
export async function createMondayBoard(
  token: string,
  opts: { name: string; workspaceId?: string },
): Promise<{ id: string; name: string; url?: string }> {
  const rawWorkspaceId = typeof opts.workspaceId === "string" ? opts.workspaceId.trim() : "";
  const workspaceId = rawWorkspaceId !== "" && rawWorkspaceId !== "0" ? rawWorkspaceId : "";
  const hasWorkspace = workspaceId !== "";
  const query = hasWorkspace
    ? "mutation ($name: String!, $workspaceId: ID!) { create_board(board_name: $name, board_kind: public, workspace_id: $workspaceId) { id name url } }"
    : "mutation ($name: String!) { create_board(board_name: $name, board_kind: public) { id name url } }";
  const variables: Record<string, unknown> = { name: opts.name };
  if (hasWorkspace) variables.workspaceId = workspaceId;
  const data = await mondayGraphql<{ create_board?: { id?: string | number; name?: string; url?: string } | null }>(
    token,
    query,
    variables,
  );
  const board = data.create_board;
  if (!board?.id) throw new MondayApiError(502, "Monday did not return a new board.");
  return { id: String(board.id), name: board.name || opts.name, url: board.url || undefined };
}

/** Create a group on a board. */
export async function createMondayGroup(token: string, boardId: string, name: string): Promise<{ id: string; title: string }> {
  const data = await mondayGraphql<{ create_group?: { id?: string; title?: string } | null }>(
    token,
    "mutation ($boardId: ID!, $name: String!) { create_group(board_id: $boardId, group_name: $name) { id title } }",
    { boardId, name },
  );
  const group = data.create_group;
  if (!group?.id) throw new MondayApiError(502, "Monday did not return a new group.");
  return { id: String(group.id), title: group.title || name };
}

/** Create a column on a board. `defaults` is a JSON string for column types that need it. */
export async function createMondayColumn(
  token: string,
  boardId: string,
  column: { title: string; type: string; defaults?: string },
): Promise<{ id: string; title: string }> {
  const query =
    "mutation ($boardId: ID!, $title: String!, $columnType: ColumnType!, $defaults: JSON) { create_column(board_id: $boardId, title: $title, column_type: $columnType, defaults: $defaults) { id title } }";
  const variables: Record<string, unknown> = { boardId, title: column.title, columnType: column.type };
  if (column.defaults) variables.defaults = column.defaults;
  const data = await mondayGraphql<{ create_column?: { id?: string; title?: string } | null }>(token, query, variables);
  const created = data.create_column;
  if (!created?.id) throw new MondayApiError(502, "Monday did not return a new column.");
  return { id: String(created.id), title: created.title || column.title };
}

/** Create an item in a group. `columnValues` is keyed by real Monday column id. */
export async function createMondayItem(
  token: string,
  boardId: string,
  groupId: string,
  item: { name: string; columnValues: Record<string, unknown> },
): Promise<{ id: string; name: string }> {
  const query =
    "mutation ($boardId: ID!, $groupId: String!, $name: String!, $columnValues: JSON) { create_item(board_id: $boardId, group_id: $groupId, item_name: $name, column_values: $columnValues) { id name } }";
  const data = await mondayGraphql<{ create_item?: { id?: string | number; name?: string } | null }>(token, query, {
    boardId,
    groupId,
    name: item.name,
    columnValues: JSON.stringify(item.columnValues),
  });
  const created = data.create_item;
  if (!created?.id) throw new MondayApiError(502, "Monday did not return a new item.");
  return { id: String(created.id), name: created.name || item.name };
}
