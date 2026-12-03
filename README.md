# TASK EARNING BD — One-link Vercel backend

## Vercel environment variables
Add all five in Vercel Project > Settings > Environment Variables:
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY` (the `sb_publishable_...` key supplied by the project)
- `SUPABASE_SERVICE_ROLE_KEY` (server-only secret/service-role key; never in Android)
- `TELEGRAM_BOT_TOKEN` (use a newly rotated token; never in Android or GitHub)
- `TELEGRAM_CHAT_ID`

Then redeploy.

## Supabase
1. Open SQL Editor and run `sql/schema.sql`.
2. Enable Email authentication.
3. Register your own account using `/api/auth/register`.
4. In Authentication > Users, copy that account UUID.
5. Promote only your own account with:
   `update public.profiles set role='admin' where id='YOUR_AUTH_USER_UUID';`

## Vercel deploy from Android
1. Extract ZIP.
2. Upload its contents to a new GitHub repository (the root must contain `package.json` and `api/`).
3. Import the repository into Vercel and deploy.
4. Add the five environment variables above and redeploy.
5. Test `https://YOUR-PROJECT.vercel.app/api/health`.

## API routes
- `GET /api/health`
- `POST /api/auth/register` with `{ "email", "password", "display_name" }`
- `POST /api/auth/login` with `{ "email", "password" }`
- `GET /api/tasks`
- `POST /api/submit-task` with Bearer access token and `{ "task_id" }`
- `POST /api/notify` with Bearer access token and `{ "event": "registration|login|task_submission" }`
- `GET /api/admin-submissions` (admin Bearer token)
- `PATCH /api/admin-submissions` (admin Bearer token, `{ "id", "status": "approved|rejected" }`)

## Android
Copy `android/BackendApi.kt` into the same package as `MainActivity.kt`.
Replace `BASE_URL` with the Vercel deployment URL. Add INTERNET permission to AndroidManifest.
Add dependency if missing:
`implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")`

The app uses only the Vercel URL for its backend/Auth API. It still needs to keep the returned Supabase access token after login for protected requests. Store tokens with AndroidX Security/EncryptedSharedPreferences or another secure storage; do not store passwords.

## Safety and current scope
- Telegram and Supabase server secrets are held only in Vercel environment variables.
- Publishable key is not a secret, but this proxy design keeps it on the server.
- `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS; keep it server-side and restrict access.
- This is a sandbox task/review starter. Approval does not issue cash or credit redeemable balances.
- No real bKash/Nagad collection or payouts are implemented.
- Add rate limiting, refresh-token rotation, abuse controls, account deletion, privacy/terms, and a proper audited points ledger before production.
- Never commit `.env` or real keys to GitHub.
