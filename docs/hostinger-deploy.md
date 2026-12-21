# Hosting StreamSphere on Hostinger (step by step)

The app is a Next.js 16 site with a Supabase database. Hostinger runs it as a **Node.js Web App**.

## What the app needs

| Item | Value |
|---|---|
| Node.js version | 22 or newer (the project is developed on 24) |
| Install command | `npm ci` |
| Build command | `npm run build` (it also copies the opencv file into `public/vendor`) |
| Start command | `npm run start` |
| Port | Hostinger sets the `PORT` variable; `next start` uses it automatically |

**Environment variables** (set in Hostinger, not in the code). Only these are read by the app:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | your Supabase project URL, `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | your Supabase **publishable** key (starts with `sb_publishable_`) |
| `NEXT_PUBLIC_SITE_URL` | your live address, for example `https://your-domain.com` |

These values are read when the site is **built**, so set them **before** the first build, and rebuild after changing them.

**Never** add a service-role key, a database password, `ADMIN_SETUP_CODE` or `.env.local` to Hostinger. The app does not use them, and they must not reach the browser or the repository.

---

## Step 1 — Save the code in a Git repository (you do this)

Hostinger deploys from GitHub most easily. The project has **uncommitted changes** (the print studio, the gallery and the new room photos in `public/scenes`), so they must be committed first.

1. Ask me to commit the work, or run these yourself in the project folder:

```powershell
git add -A
git status
git commit -m "Print studio, gallery and room photos"
```

2. Create an empty **private** repository on GitHub, then push:

```powershell
git remote add origin https://github.com/<your-user>/<repo>.git
git push -u origin streamsphere
```

Check that `.env.local` does **not** appear in `git status` (the `.gitignore` already excludes it).

## Step 2 — Prepare Supabase for the new domain (in the Supabase dashboard)

1. Open your project → **Authentication → URL Configuration**.
2. Set **Site URL** to `https://your-domain.com`.
3. Add `https://your-domain.com/**` to **Redirect URLs**. Keep `http://localhost:3000/**` for local work.

## Step 3 — Create the Node.js web app on Hostinger

1. Log in to **hPanel** → **Websites** → **Add Website** → **Node.js Web App** (or the equivalent "Node.js" option on your plan).
2. Connect your GitHub account and pick the repository and the `streamsphere` branch. (Alternatively, upload a zip of the project without `node_modules` and `.next`.)
3. Settings:
   - Framework: Next.js (or "Other" if it is not listed)
   - Node.js version: **22** or newer
   - Root directory: the folder that contains `package.json` (the repository root)
   - Install command: `npm ci`
   - Build command: `npm run build`
   - Start command: `npm run start`
4. Open **Environment variables**, add the three `NEXT_PUBLIC_*` values from the table above, and save.
5. Click **Deploy**. The first build takes a few minutes.

## Step 4 — Connect your domain

1. In hPanel open the app's **Domains** section and add your domain (or use the free `*.hostingersite.com` address first).
2. If the domain is registered elsewhere, point its DNS record to the address Hostinger shows.
3. Wait for HTTPS to become active, then check `NEXT_PUBLIC_SITE_URL` matches this address exactly. If not, change it and **redeploy** (the value is baked in at build time).

## Step 5 — Check the live site

1. Open the home page and the shop. Products and pictures should load.
2. Open `https://your-domain.com/admin/login` and sign in with your admin account. Do not use the setup page again.
3. Open one product, for example "better call saul", and check the shop pictures show.

## Step 6 — Later updates

1. Make changes locally, commit, and push to the `streamsphere` branch.
2. Hostinger rebuilds automatically (or click **Redeploy**).

---

## Troubleshooting

- **Build fails with "missing environment variable" or blank pages:** the `NEXT_PUBLIC_*` values were missing at build time. Add them, then redeploy.
- **Pictures do not load:** check `NEXT_PUBLIC_SUPABASE_URL` is the exact project URL.
- **Admin sign-in bounces back:** check the Supabase redirect URLs (Step 2) and that the server clock is correct.
- **Node version error:** set Node.js to 22 or newer in the app settings.
- **Out of memory during build:** ask Hostinger to increase the build resources, or build locally and upload the `.next` folder with the same settings.

## Before you go live

- Confirm the Supabase database has row-level security on (the `npm run db:check` script reports this).
- The `/admin/setup` page is for the first owner account only; once it is done it should be closed to new users.
- Keep the publishable key public and the service-role key secret.
