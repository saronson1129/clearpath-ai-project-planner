import type { WorkspaceAccessInfo } from "@/lib/teamAccess";
import type { Collection, Workspace } from "@/lib/types";

export type TabProps = {
  /** Canonical project data (English source text). Use for edits and API calls. */
  ws: Workspace;
  /** Owner or Team member access for this workspace. */
  access: WorkspaceAccessInfo;
  /** Localized copy of the project for display (output language). Same ids, deps, dates, durations, resources. */
  view: Workspace;
  saveItem: (collection: Collection, item: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  patchItem: (collection: Collection, id: string, patch: Record<string, unknown>) => Promise<void>;
  removeItem: (collection: Collection, id: string) => Promise<void>;
  applyLocal: (collection: Collection, item: Record<string, unknown>) => void;
  setWorkspace: (ws: Workspace) => void;
};
