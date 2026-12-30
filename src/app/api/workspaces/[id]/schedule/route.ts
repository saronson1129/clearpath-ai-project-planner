import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { simulateSlip } from "@/lib/engine";
import { scheduleInputFromWorkspace, workspaceSchedule } from "@/lib/schedule";
import { getWorkspace } from "@/lib/store";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/workspaces/:id/schedule
 * Returns the engine result: dates, total float, critical path and variance.
 * Add ?taskId=...&slipDays=5 to simulate a slip on one task.
 */
export async function GET(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id } = await params;
  const ws = await getWorkspace(user.id, id);
  if (!ws) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  const url = new URL(request.url);
  const taskId = url.searchParams.get("taskId");
  const slipDays = Number(url.searchParams.get("slipDays"));
  if (taskId) {
    if (!ws.tasks.some((t) => t.id === taskId)) return NextResponse.json({ error: "Task not found" }, { status: 404 });
    try {
      const result = simulateSlip(scheduleInputFromWorkspace(ws), taskId, Number.isFinite(slipDays) ? Math.round(slipDays) : 5);
      return NextResponse.json({ slip: result });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Slip simulation failed" }, { status: 400 });
    }
  }
  return NextResponse.json({ schedule: workspaceSchedule(ws) });
}
