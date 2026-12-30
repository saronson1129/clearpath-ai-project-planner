/** Send a ClearPath plan to Jira Cloud as issues. Server only. */
import type { Workspace } from "./types";
import {
  buildJiraIssuePayload,
  jiraIssueUrl,
  jiraProjectUrl,
  pickJiraTaskIssueType,
  type JiraLabelSet,
} from "./jiraMapping";
import {
  createJiraIssue,
  getJiraProject,
  jiraStep,
  JiraApiError,
  type JiraConfig,
} from "./jiraApi";

export type JiraExportResult = {
  projectKey: string;
  projectUrl: string;
  issueKeys: string[];
  firstIssueKey?: string;
  firstIssueUrl?: string;
  issues: number;
};

/**
 * Create one Jira issue per ClearPath task in plan order.
 *
 * Steps and their names in error messages:
 * - "issue type": read the project and find its "Task" issue type (GET /rest/api/3/project/<KEY>).
 * - "issue": create each issue (POST /rest/api/3/issue).
 *
 * Each issue has project key, summary, an Atlassian Document Format description,
 * issue type "Task", labels (clearpath, phase-..., priority) and duedate when the task has a finish date.
 */
export async function exportWorkspaceToJira(
  cfg: JiraConfig,
  ws: Workspace,
  projectKey: string,
  labels: JiraLabelSet,
): Promise<JiraExportResult> {
  const key = projectKey.trim();
  if (!key) {
    throw new JiraApiError(400, "Choose a Jira project first.", "issue type");
  }

  const issueTypeName = await jiraStep("issue type", async () => {
    const project = await getJiraProject(cfg, key);
    const type = pickJiraTaskIssueType(project.issueTypes);
    if (!type) {
      const available = project.issueTypes.map((t) => t.name).join(", ") || "none";
      throw new JiraApiError(
        400,
        `Jira project ${key} has no "Task" issue type. Available issue types: ${available}. Add a Task issue type to the project or choose another project.`,
      );
    }
    return type;
  });

  const tasks = Array.isArray(ws.tasks) ? ws.tasks : [];
  const issueKeys: string[] = [];
  for (const task of tasks) {
    const payload = buildJiraIssuePayload(task, key, issueTypeName, labels);
    const created = await jiraStep("issue", () => createJiraIssue(cfg, payload.fields));
    issueKeys.push(created.key);
  }

  const projectUrl = jiraProjectUrl(cfg.siteUrl, key);
  const firstIssueKey = issueKeys[0];
  const firstIssueUrl = firstIssueKey ? jiraIssueUrl(cfg.siteUrl, firstIssueKey) : undefined;
  return { projectKey: key, projectUrl, issueKeys, firstIssueKey, firstIssueUrl, issues: issueKeys.length };
}
