import type { Metadata } from "next";
import "./globals.css";
import { I18nProvider } from "@/components/I18nProvider";
import { Header } from "@/components/Header";
import { SetupScreen } from "@/components/SetupScreen";
import { setupRequired } from "@/lib/env";

export const metadata: Metadata = {
  title: "ClearPath Project & Benefits Solutions",
  description: "Benefits toolkits and project planning tools. Plan projects from a brief with CRAID, budget, status reports, communications and exports from ClearPath Project & Benefits Solutions.",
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
            <div className="mb-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-slate-500">
              <a href="/pricing" className="underline hover:text-brand-700">
                Pricing
              </a>
              <a href="/proposalpro" className="underline hover:text-brand-700">
                ProposalPro
              </a>
              <a href="/benefits" className="underline hover:text-brand-700">
                Benefits review
              </a>
              <a href="mailto:clearpathsolutions14@gmail.com" className="underline hover:text-brand-700">
                clearpathsolutions14@gmail.com
              </a>
            </div>
            ClearPath Project & Benefits Solutions · Benefits toolkits and project planning tools
          </footer>
        </I18nProvider>
      </body>
    </html>
  );
}
