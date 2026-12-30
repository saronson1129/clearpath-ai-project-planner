import type { Metadata } from "next";
import "./globals.css";
import { I18nProvider } from "@/components/I18nProvider";
import { Header } from "@/components/Header";
import { SetupScreen } from "@/components/SetupScreen";
import { setupRequired } from "@/lib/env";

export const metadata: Metadata = {
  title: "ClearPath AI Project Planner",
  description: "Plan projects from a brief. CRAID, budget, status reports, communications and exports for ClearPath Project Solutions.",
};

// Render on each request, so the hosted setup check reads the current environment variables.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const needsSetup = setupRequired();
  return (
    <html lang="en">
      <body>
        <I18nProvider>
          <Header />
          <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">{needsSetup ? <SetupScreen /> : children}</main>
          <footer className="mx-auto max-w-7xl px-4 pb-8 pt-4 text-center text-xs text-slate-400 sm:px-6">
            ClearPath Project Solutions · ClearPath AI Project Planner
          </footer>
        </I18nProvider>
      </body>
    </html>
  );
}
