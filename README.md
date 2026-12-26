# Mess Space

A web app for running a shared mess: meals with cut-off times, guest meals, duty turns,
bazar and expense approval, deposits, monthly hisab, cook and maid leave, and a payment QR.

Built with React, Vite and Supabase. Installable from the browser on a phone.

## Run your own copy

1. Create a free Supabase project.
2. Run the files in `supabase/migrations` in the SQL Editor, one at a time, in name order.
3. In Authentication > Sign In / Providers > Email, turn **Confirm email** off
   (people join a mess with invite codes).
4. For password reset, set up custom SMTP and put your app's address in
   Authentication > URL Configuration.
5. Copy `.env.example` to `.env` and fill in your project URL and publishable key.
   Never put a secret or service_role key there.
6. `npm install`, then `npm run dev`. For hosting, `npm run build` and upload `dist`.

Before using it for others, change the contact, name and legal text in `src/Legal.jsx`.

## Known limits

- Notifications only work while the app is open or in the background.
- At most 10 members per mess.
