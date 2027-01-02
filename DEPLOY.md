# Put ClearPath on a free public web address

This guide is for a laptop user with no coding skills. It uses only free plans: GitHub Free, Vercel Hobby and Supabase Free. Total cost: $0. You need about 30 minutes.

When you finish, ClearPath opens at a public web address like `https://clearpath-planner.vercel.app` on your laptop and on your iPhone.

> **Before you start:** get a copy of this project folder on your laptop (download it from Freebuff cloud). Do **not** copy `node_modules`, `.next`, `.data` or any `.env.local` file. You do not need Node.js for hosting. Vercel builds the app in the cloud.

---

## Part A: Make a free GitHub account and put the project on GitHub

GitHub stores your code online. Vercel reads the code from GitHub. You can use GitHub Desktop (a free app with buttons, best for non-coders) or the website.

### Option 1: GitHub Desktop (recommended, no typing commands)

1. Go to https://github.com/signup and make a free account. Keep the email and password safe.
2. Go to https://desktop.github.com and download GitHub Desktop. Install it and open it.
3. Click **Sign in to GitHub.com** and sign in with your new account.
4. In GitHub Desktop, click **File → Add local repository**.
5. Click **Choose**, select your ClearPath project folder, and click **Add repository**.
6. If it says the folder is not a Git repository, click **create a repository** on that screen.
7. In the lower-left box type the summary: `ClearPath Project & Benefits Solutions`.
8. Click **Commit to main**.
9. Click **Publish repository** at the top.
10. Keep the name `clearpath-ai-planner`. Untick **Keep this code private** if you want other people to see the code (both choices work with Vercel).
11. Click **Publish repository**. Wait until it finishes.

### Option 2: GitHub website upload (no install)

1. Go to https://github.com/signup and make a free account.
2. Go to https://github.com/new, type the name `clearpath-ai-planner`, and click **Create repository**.
3. On the next page click **uploading an existing file**.
4. Drag these items from your ClearPath folder into the box: `src`, `supabase`, `package.json`, `package-lock.json`, and all other files that start with a dot or end in `.json`, `.ts`, `.mjs`, `.css`, `.md`.
5. Do **not** upload `node_modules`, `.next`, `.data`, `.env.local` or `.env`.
6. Type `Add ClearPath project` in the box at the bottom and click **Commit changes**.
7. If GitHub says there are too many files, use Option 1, or upload the `src` folder in two or three smaller parts.

> **Safety check:** your Supabase keys and Stripe keys are **not** in the project files. Never upload a `.env` or `.env.local` file. Add keys only in Vercel (Part C).

---

## Part B: Make a free Supabase project (the online database)

Supabase stores your projects and user accounts. The free plan is enough. The local `.data/db.json` file does not work on a website, so this step is required for hosting.

1. Go to https://supabase.com and click **Start your project**. Sign up with GitHub or email (free).
2. Click **New project**.
3. Type a name, for example `clearpath`.
4. Type a strong **Database Password** and save it somewhere safe (you will not need it for ClearPath, but Supabase asks for it).
5. Choose the region closest to you and click **Create new project**.
6. Wait about 2 minutes until the project is ready.
7. In the left menu click **SQL Editor**, then click **New query**.
8. Open the file `supabase/schema.sql` from your ClearPath folder in a text editor (Notepad or TextEdit).
9. Select all text in that file, copy it, and paste it into the Supabase query box.
10. Click **Run**. You should see **Success**.
11. If you already ran this file before, run it again. It is safe. It adds any new columns.
12. In the left menu open **Project Settings** (the gear icon), then click **API**.
13. Copy the value next to **Project URL**. It looks like `https://abcdefgh.supabase.co`. This is `NEXT_PUBLIC_SUPABASE_URL`.
14. Copy the value next to **anon public** under **Project API keys**. This is `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
15. In the left menu open **Authentication → Providers → Email** and make sure **Enable Email provider** is on.
16. Optional: open **Authentication → URL Configuration** and later add your Vercel web address to **Site URL** (after Part C, step 9).

> Do **not** copy the `service_role` key. ClearPath only needs the **anon public** key.

---

## Part C: Make a free Vercel account and deploy

Vercel puts your app on the internet for free. It builds the app for you.

1. Go to https://vercel.com/signup and click **Continue with GitHub**. Sign in with GitHub and click **Authorize Vercel**.
2. When asked for a plan, choose **Hobby** (free).
3. On the Vercel dashboard click **Add New → Project**.
4. Find `clearpath-ai-planner` in the list and click **Import**. If you do not see it, click **Adjust GitHub App Permissions** and give Vercel access to the repository.
5. Leave **Framework Preset** on **Next.js** and leave the build settings as they are. Vercel detects Next.js by itself.
6. Open the **Environment Variables** section.
7. Add the first variable: name `NEXT_PUBLIC_SUPABASE_URL`, value = your Supabase **Project URL** from Part B step 13. Click **Add**.
8. Add the second variable: name `NEXT_PUBLIC_SUPABASE_ANON_KEY`, value = your Supabase **anon public** key from Part B step 14. Click **Add**.
9. Optional: add `NEXT_PUBLIC_SITE_URL` with your future web address. You can also skip this and add it later.
10. Click **Deploy**. Wait 2 to 4 minutes. You will see confetti and a link like `https://clearpath-ai-planner.vercel.app`.
11. Click the link. ClearPath opens in your browser.
12. Click **Sign in**, create your free account with email and password, then sign in.
13. If Supabase asks you to confirm your email, open the email from Supabase and click the link, then sign in again.
14. Open the same link on your iPhone in Safari. Sign in with the same account. Projects appear on both devices.
15. On iPhone: tap the **Share** button, then **Add to Home Screen**. ClearPath now has an icon like an app.

### After deploying: finish your Supabase login settings

1. In Supabase open **Authentication → URL Configuration**.
2. Set **Site URL** to your Vercel web address, for example `https://clearpath-ai-planner.vercel.app`.
3. Under **Redirect URLs** add the same address followed by `/auth/callback`, for example `https://clearpath-ai-planner.vercel.app/auth/callback`. Click **Save**.

### When you see a "Setup needed" screen

ClearPath shows a friendly **Setup needed** page when the two Supabase variables are missing on the hosted site. It does not crash and no data is lost.

1. Check **Vercel → your project → Settings → Environment Variables**.
2. Make sure both names are spelled exactly: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
3. Make sure each value has no extra spaces or quotes.
4. Go to **Deployments**, click the three dots on the newest deployment, and click **Redeploy**.
5. Open the web address again.
6. If the page still shows **Setup needed**, click **Try again** after one minute. Vercel needs a moment to apply new variables.

### If the build fails

1. Open the failed deployment in Vercel and read the red error line.
2. Check that `package.json` and `package-lock.json` are in the top folder of the GitHub repository, not inside a subfolder.
3. Check that you did **not** upload `node_modules` or `.next`.
4. Click **Redeploy** and wait again.

---

## Part D: Make new versions later

1. Change the project files in Freebuff.
2. Download the updated project to your laptop.
3. In GitHub Desktop: **Commit to main**, then **Push origin**.
4. Optional, or when you changed an environment variable: in Vercel open **Deployments**, click the three dots, then **Redeploy**.
5. Vercel builds and publishes the new version in 2 to 4 minutes. The web address stays the same.

---

## Part E (optional): Stripe test mode

Skip this if you only want the free planner. Stripe test mode is free and moves no real money.

1. Go to https://stripe.com and make a free account.
2. In the Stripe dashboard switch **Test mode** on (top right).
3. Open **Product catalog → Add product**. Name it `ClearPath Pro`. Set the price to **$49 USD, recurring, monthly**. Save.
4. Open that product's price and copy the **Price ID** (starts with `price_`). This is `STRIPE_PRICE_ID`.
5. Open **Developers → API keys**. Reveal and copy the **Secret key** (starts with `sk_test_`). This is `STRIPE_SECRET_KEY`.
6. Open **Developers → Webhooks → Add endpoint**.
7. Set the endpoint URL to `https://your-vercel-address/api/billing/webhook` (use your own address).
8. Choose the event `checkout.session.completed` and click **Add endpoint**.
9. On the webhook page click **Reveal** under **Signing secret** and copy it (`whsec_...`). This is `STRIPE_WEBHOOK_SECRET`.
10. In Vercel open **Settings → Environment Variables** and add `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET` and `NEXT_PUBLIC_SITE_URL` (your full web address, with `https://`).
11. In Vercel open **Deployments**, click the three dots, then **Redeploy**.
12. Open your site and go to **Pricing**. Click the Pro plan button.
13. Use the Stripe test card `4242 4242 4242 4242`, any future date and any CVC. No real money moves.
14. The billing page shows the test result. To see test payments, open Stripe **Payments** in test mode.

> Stripe is optional. If the Stripe variables are not set, the billing page shows a friendly note instead of a payment button.

---

## Quick checklist

- [ ] Free GitHub account (https://github.com/signup)
- [ ] Project pushed to a GitHub repository (GitHub Desktop or upload)
- [ ] Free Supabase account (https://supabase.com) and project
- [ ] `supabase/schema.sql` run in Supabase SQL Editor
- [ ] Supabase **Project URL** and **anon public** key copied
- [ ] Free Vercel Hobby account (https://vercel.com/signup) with GitHub sign-in
- [ ] Repository imported in Vercel
- [ ] Both Supabase variables added in Vercel
- [ ] Deploy clicked
- [ ] Site opened on laptop and iPhone, account created, and one test project made
- [ ] Supabase **Site URL** and **Redirect URL** set to your Vercel address
