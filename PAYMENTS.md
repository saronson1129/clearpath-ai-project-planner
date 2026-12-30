# ClearPath AI Project Planner - Live payments setup

This app sells one plan: **Pro**, $49 per month in USD, billed monthly.
It uses Stripe Checkout for payment and the Stripe customer portal to manage or cancel.
A new account starts with a 14-day free trial. When the subscription is active or
trialing, the profile plan is `pro`. When the subscription ends, the profile goes back
to `trial`.

Live site: https://clearpath-ai-project-planner.vercel.app

## 1. Values to add in Vercel

Add these in Vercel: your project -> **Settings -> Environment Variables**.
Add each one to **Production** (and Preview if you want to test there), then **Redeploy**.

| Name | Value | Where it comes from |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | Secret key, starts with `sk_live_...` or `rk_live_...` (restricted key) | Stripe dashboard (live mode) -> Developers -> API keys -> Secret key (or create a restricted key) |
| `STRIPE_PRICE_ID` | Price ID, starts with `price_...` | Stripe dashboard (live mode) -> Product catalog -> the $49/month price you create in step 2 |
| `STRIPE_WEBHOOK_SECRET` | Signing secret, starts with `whsec_...` | Stripe dashboard (live mode) -> Developers -> Webhooks -> your endpoint -> Signing secret |
| `NEXT_PUBLIC_APP_URL` | `https://clearpath-ai-project-planner.vercel.app` | Your live site address. Used for Checkout success, cancel and portal return URLs |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key | Supabase dashboard -> Project Settings -> API -> `service_role` key. It lets the webhook update profiles |

A live secret key starts with `sk_live_` or `rk_live_` (restricted key). The app treats both as live mode. A key that starts with `sk_test_` or `rk_test_` is test mode.

`STRIPE_PRICE_ID` is optional. If it is empty, Checkout builds the price from the
built-in values: $49 USD, monthly. It is better to set it so Stripe reports match one price.
`APP_URL` works as an alias for `NEXT_PUBLIC_APP_URL` if you prefer that name.

Never put real keys in the repo or in `.env.example`.

## 2. Stripe product and price

In the Stripe dashboard with **live mode** on:

1. Open **Product catalog -> Add product**.
2. Name: `ClearPath AI Project Planner Pro`.
3. Price: `$49.00` USD.
4. Billing: **Recurring**, every **month**.
5. Save, open the new price, and copy the Price ID (`price_...`). Put it in `STRIPE_PRICE_ID` in Vercel.

## 3. Stripe customer portal

In the Stripe dashboard (live mode):

1. Open **Settings -> Billing -> Customer portal**.
2. Click **Activate test link** / **Activate** to turn the portal on.
3. Keep the cancel option on (cancel at end of billing period or immediately, your choice).
4. Save.

The **Manage or cancel subscription** button on `/pricing` opens this portal. If the portal
is not activated, Stripe returns an error and the page shows a clear message.

## 4. Stripe webhook

In the Stripe dashboard (live mode): **Developers -> Webhooks -> Add endpoint**.

- Endpoint URL: `https://clearpath-ai-project-planner.vercel.app/api/billing/webhook`
- Events to select:
  - `checkout.session.completed`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`
  - `customer.subscription.created` (optional, helps keep status in sync)
- Save, then open the endpoint and copy **Signing secret** (`whsec_...`). Put it in `STRIPE_WEBHOOK_SECRET` in Vercel.

The webhook checks the Stripe signature with `STRIPE_WEBHOOK_SECRET`. It sets the profile
to `pro` with status `active` while the subscription is `active` or `trialing`, and sets it
back to `trial` when the subscription is canceled, unpaid or otherwise ended.

## 5. Go live checklist

1. Create the product and price (step 2).
2. Create the webhook endpoint and copy its signing secret (step 4).
3. Activate the customer portal (step 3).
4. Add the five Vercel environment variables (step 1).
5. Redeploy the project in Vercel.
6. Open `/pricing`. The **Upgrade to Pro** button should open Stripe Checkout, and the page should show the live payment note (not a setup warning).

## 6. Test with a real card after going live

1. Sign in to https://clearpath-ai-project-planner.vercel.app with a real account.
2. Open **Plans and billing** (`/pricing`).
3. Click **Upgrade to Pro**. Pay with a real card. Stripe charges $49 USD now, then every month.
4. Stripe sends you back to `/pricing`. The page should show "Thank you. Your Pro plan is active." and the plan should be **Pro**.
5. Open **Manage or cancel subscription** and confirm the Stripe portal opens. Cancel there to stop future charges.
6. In the Stripe dashboard (live mode), check **Payments** for the charge and **Webhooks** for a `200` response with `checkout.session.completed`.
7. To test the end of a subscription without waiting a month, cancel the subscription in the portal. After it ends, the profile should go back to `trial`. If you want the money back for this test, refund the charge in the Stripe dashboard (Payments -> the payment -> Refund).

## 7. When Stripe is not set up

If `STRIPE_SECRET_KEY` is not set, `/pricing` shows a clear note that Stripe is not set up.
The Upgrade button returns that note and makes no charge. The app still works on the free
trial.
