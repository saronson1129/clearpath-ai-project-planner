import { redirect } from "next/navigation";
import { SetupScreen } from "@/components/SetupScreen";
import { setupRequired } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function SetupPage() {
  if (!setupRequired()) redirect("/dashboard");
  return <SetupScreen />;
}
