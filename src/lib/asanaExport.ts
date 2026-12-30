/** Send a mapped Asana project draft to the Asana API. Server only. */
import type { Workspace } from "./types";
import { buildAsanaProject, type AsanaLabelSet } from "./asanaMapping";
import {
  addAsanaTaskToSection,
  AsanaApiError,
  createAsanaProject,
  createAsanaSection,
  createAsanaTask,
  getAsanaMe,
  listAsanaWorkspaces,
} from "./asanaApi";

export type AsanaExportResult = {
  projectGid: string;
  projectUrl: string;
  projectName: string;
  sections: number;
  tasks: number;
};

/** Project URL in the Asana web app. */
export function asanaProjectUrl(projectGid: string): string {
  return `https://app.asana.com/0/${projectGid}`;
}

/** Run one export step and add the step name to any error, so a failure is easy to read. */
async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AsanaApiError && e.step) throw e;
    const status = e instanceof AsanaApiError ? e.status : 502;
    const detail = e instanceof Error ? e.message : String(e);
    throw new AsanaApiError(status, `Asana export failed at the ${name} step: ${detail}`, name);
  }
}

/**
 * Create a new Asana project in the user's first workspace, with a section per phase
 * and one task per ClearPath task in task order.
 * Tasks are created in the project with `projects: [project gid]`, then each task is
 * added to its section with POST /sections/<section gid>/addTask.
 */
export async function exportWorkspaceToAsana(
  token: string,
  ws: Workspace,
  labels: AsanaLabelSet,
): Promise<AsanaExportResult> {
  const workspaceGid = await step("workspace", async () => {
    await getAsanaMe(token);
    const workspaces = await listAsanaWorkspaces(token);
    const first = workspaces.find((w) => w.gid !== "");
    if (!first) {
      throw new AsanaApiError(400, "No Asana workspace was found for this account. Create a workspace in Asana and try again.");
    }
    return first.gid;
  });

  const draft = buildAsanaProject(ws, labels);
  const project = await step("project", () =>
    createAsanaProject(token, { name: draft.name, workspace: workspaceGid }),
  );

  // Create the sections in order and remember their real gids.
  const sectionGids = new Map<string, string>();
  for (const name of draft.sections) {
    const section = await step("section", () => createAsanaSection(token, { name, project: project.gid }));
    sectionGids.set(name, section.gid);
  }

  let taskCount = 0;
  for (const taskDraft of draft.tasks) {
    const created = await step("task", () =>
      createAsanaTask(token, {
        name: taskDraft.name,
        notes: taskDraft.notes,
        dueOn: taskDraft.dueOn,
        project: project.gid,
      }),
    );
    const sectionGid = sectionGids.get(taskDraft.section);
    if (sectionGid) {
      await step("section", () => addAsanaTaskToSection(token, sectionGid, created.gid));
    }
    taskCount++;
  }

  return {
    projectGid: project.gid,
    projectUrl: asanaProjectUrl(project.gid),
    projectName: project.name,
    sections: draft.sections.length,
    tasks: taskCount,
  };
}
