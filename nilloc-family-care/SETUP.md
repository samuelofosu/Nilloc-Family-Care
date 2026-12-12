# NILLOC Family Care — starter release

A responsive HTML/CSS/JavaScript + Supabase starter for NILLOC Family Care. Bronze is the only selectable tier in this release; registration is free. Silver and Gold are displayed as future tiers only if added later.

## Included
- Email/password member registration and login
- Automatic Bronze profile creation after Supabase Auth signup
- Member dashboard and profile-photo upload
- Personal document upload, rename and download
- Personalised Bronze membership promotional flyer generated in the browser and downloaded/shared as PNG
- Flyer includes the member photo/name, NILLOC identity and the eight Bronze benefits
- **No pricing or payment instructions appear on the flyer**
- Staff/admin member list and individual edit-permission request workflow
- Medical-record database/storage is staff-only under the agreed access decision

## 1. Create a Supabase project
1. Create a project at https://supabase.com/dashboard.
2. Open **SQL Editor** → **New query**.
3. Paste all of `supabase-schema.sql` and run it.
4. In **Project Settings → API**, copy the Project URL and anon/public key.
5. Open `app.js` and replace `YOUR_SUPABASE_PROJECT_URL` and `YOUR_SUPABASE_ANON_KEY`.
6. In **Authentication → URL Configuration**, set your deployed site URL and add the local development URL to Redirect URLs (for example `http://localhost:5500/**`).
7. In **Authentication → Providers → Email**, decide whether email confirmation is required. If enabled, members must confirm their email before login.

## 2. Create the first administrator
1. Register the first account through the website using the intended admin email.
2. In Supabase → SQL Editor, run this query with the real email:

```sql
update public.profiles
set role = 'admin'
where id = (select id from auth.users where email = 'YOUR_ADMIN_EMAIL');
```

Do not expose a service-role key in browser code. Promotion to admin must be done from the Supabase SQL Editor by a trusted project owner.

## 3. Run locally
Use VS Code Live Server or another local static server. Open the served `index.html`; do not open it as a `file://` URL. The app loads Supabase JS v2 from jsDelivr, so an internet connection is needed.

## 4. Deploy
Upload the folder contents to your hosting provider (for example DreamHost). Configure the deployed URL in Supabase Auth URL settings. Keep `supabase-schema.sql` and backups restricted to administrators.

## Important implementation notes
- Never place the Supabase service-role key in `app.js`; only the anon/public key belongs in a browser app.
- This is a development starter and should be tested with dummy accounts/data before real member or patient information is entered.
- The member flyer is a promotional membership asset, not a clinical document or proof of a completed medical assessment.
- Medical records are not displayed to members in this release because the agreed access setting is **staff only**.
- Staff requests permission from the individual member before making a profile edit. The starter includes member approve/decline controls and a database trigger that blocks an administrator from changing a member’s name or WhatsApp number unless an approved edit request exists.
- The flyer benefits reproduce the Bronze list supplied for this project. Confirm clinic operational availability and approved wording before publishing.
