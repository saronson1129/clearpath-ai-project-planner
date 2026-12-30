/**
 * Friendly setup screen for a hosted copy of the app (for example on Vercel)
 * when the Supabase keys are not set yet. It makes no API calls.
 */
export function SetupScreen() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="card space-y-3">
        <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">Setup needed</span>
        <h1 className="text-2xl font-bold text-slate-900">ClearPath needs its free database to run online</h1>
        <p className="text-sm text-slate-700">
          This web address is live, but it cannot save projects yet. Online copies use a free Supabase database. The two
          Supabase settings are not in this site yet, so the app stopped safely here instead of crashing.
        </p>
        <p className="text-sm text-slate-700">
          Nothing is lost. Projects stay safe on your computer in demo mode. To turn the online copy on, follow the short
          steps below, then deploy again.
        </p>
      </div>

      <div className="card space-y-4">
        <h2 className="text-lg font-bold text-slate-900">What to do (about 10 minutes, all free)</h2>
        <ol className="space-y-3 text-sm text-slate-700">
          <li>
            <span className="font-semibold">1. Make a free Supabase project.</span> Go to{" "}
            <a href="https://supabase.com" target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline">
              supabase.com
            </a>
            , sign up, and click <span className="font-medium">New project</span>.
          </li>
          <li>
            <span className="font-semibold">2. Create the tables.</span> Open <span className="font-medium">SQL Editor → New query</span>,
            paste the file <code className="rounded bg-slate-100 px-1">supabase/schema.sql</code> from the project, and click{" "}
            <span className="font-medium">Run</span>.
          </li>
          <li>
            <span className="font-semibold">3. Copy two values.</span> Open <span className="font-medium">Project Settings → API</span> and
            copy the <span className="font-medium">Project URL</span> and the <span className="font-medium">anon public</span> key.
          </li>
          <li>
            <span className="font-semibold">4. Add them to Vercel.</span> In your Vercel project open{" "}
            <span className="font-medium">Settings → Environment Variables</span> and add:
            <div className="mt-2 space-y-1 rounded-lg bg-slate-50 p-3 font-mono text-xs text-slate-800">
              <div>NEXT_PUBLIC_SUPABASE_URL = your Project URL</div>
              <div>NEXT_PUBLIC_SUPABASE_ANON_KEY = your anon public key</div>
            </div>
          </li>
          <li>
            <span className="font-semibold">5. Deploy again.</span> Open <span className="font-medium">Deployments</span>, click the three
            dots on the newest one, and choose <span className="font-medium">Redeploy</span>. Then open this web address again.
          </li>
        </ol>
        <p className="rounded-lg bg-brand-50 p-3 text-xs text-brand-800">
          Full step-by-step guide: open the file <code>DEPLOY.md</code> in the project folder. It is written for a laptop and needs no
          coding.
        </p>
        <p className="text-xs text-slate-500">
          Running ClearPath on your own computer (localhost) works without these keys. That is the local demo mode.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <a href="/setup" className="btn-primary">Reload this page</a>
      </div>
    </div>
  );
}
