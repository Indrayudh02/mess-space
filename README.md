<div align="center">
<img src="public/icon-192.png" width="96" alt="Mess Space icon">

# Mess Space

**Your mess, organised.** Meals, duties, bazar and hisab in one place.

Open source. On the hosted app a new mess is free for 30 days, then ₹49 a month for up to 7 members (₹10 for each extra one). If you host your own copy, billing stays off.

[**Open the app**](https://basonto-bilap.indrayudh1105.workers.dev) ·
[**Download for Android**](https://github.com/Indrayudh02/mess-space/releases/latest/download/mess-space.apk)
</div>

<p align="center">
<img src="docs/home.png" width="30%" alt="Home screen">
<img src="docs/duties.png" width="30%" alt="Duty turns">
<img src="docs/money.png" width="30%" alt="Expense history">
</p>
<p align="center"><sub>Screenshots use made-up names and amounts.</sub></p>

## No more month-end arguments

- **Meals:** switch lunch or dinner off before the cut-off, add guests, or mark yourself away.
- **Duties:** shuffled turns for cooking, bazar and garbage, with turn swapping.
- **Money:** bazar entries with manager approval, shared bills, deposits and a payment QR.
- **Hisab:** meal rate and each person's dues, carried into the next month.
- **Your mess's rules:** one common pool, or separate meal money, monthly fee and bills.
- **Month closing:** lock a finished month so old entries can't change.
- **Reports:** share the hisab to your mess group or download it as a PDF.
- **Notifications:** cut-off reminders, your duty turn, staff leave and pending approvals.
- **English and বাংলা.**
- **Staff leave:** note when the cook or maid is off, by shift.
- **Phone friendly:** install it like any app. New versions show an **Update** button.

## Start using it

1. Open the app or install the Android APK.
2. Create an account.
3. Create your mess, or join one with an invite code.
4. The admin adds members (up to 10) and shares their codes.

Works offline for viewing saved data and adding bazar, which is sent when you reconnect.

Notifications reach your phone even when the app is closed, once you tap the bell and allow them.

## Host your own copy

Built with React, Vite, Supabase and Cloudflare.

1. Create a free Supabase project and run the files in `supabase/migrations`
   in the SQL Editor, one at a time, in name order.
2. Turn **Confirm email** off (Authentication > Sign In / Providers > Email).
3. For password reset, set up custom SMTP and your Site URL.
4. Copy `.env.example` to `.env` and add your project URL and **publishable** key.
5. `npm install`, then `npm run dev`. `npm run build` creates `dist`.
6. For notifications, deploy `supabase/functions/push` with JWT verification off, and put
   your project address in the scheduled job at the end of the push migration.

Before others use your copy, change the contact and legal text in `src/Legal.jsx`
and the app name in `wrangler.jsonc`.

## Contributing

Issues and pull requests are welcome.

## Licence

[MIT](LICENSE)
