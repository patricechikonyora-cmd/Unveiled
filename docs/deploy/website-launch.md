# Running the invite-only test from your website

About 30 minutes, on Render's free plan. No card is needed. **Nothing is live until you finish step 2.**
Never put passwords or codes in a chat, an email or this repository: type them only into Render.

## 1. Create a Render account
Go to render.com, choose **Sign up** and use your GitHub account. When asked, allow it to see only the `Unveiled` repository.

## 2. Start the app
1. Choose **New**, then **Blueprint**, and connect `Unveiled`.
2. Set the branch to **staging**.
3. Fill in the three boxes:
   - `INVITE_CODE`: the code testers will type, 8 characters or more.
   - `FIRST_ADMIN_EMAIL`: your email, for your staff login. Use a different email if you also want to join as a tester.
   - `FIRST_ADMIN_PASSWORD`: 12 characters or more. Keep it somewhere safe; there is no reset until email is set up.
4. Check that both items say **Free**, then **Apply**. The first start takes several minutes.
5. Open the service and note its address, which ends in `.onrender.com`.

## 3. Check it (5 minutes)
- `https://YOUR-ADDRESS/app/` shows the welcome screen with "Test version".
- Sign-up refuses a wrong invite code and accepts yours.
- `https://YOUR-ADDRESS/staff/` lets you sign in.

## 4. Connect your own address (optional)
1. In Render, open the service, then **Settings**, **Custom Domains**, and add `unveiled.evervowweddings.com`.
2. Where your domain is managed, add the CNAME record Render shows. **Add it; do not change or remove anything already there.**
3. In Render, under **Environment**, add `PUBLIC_URL` = `https://unveiled.evervowweddings.com`.

## 5. Put the button on your website
Add a button that links to `https://unveiled.evervowweddings.com/app/` (or the `.onrender.com` address and `/app/`).
If your website accepts HTML, paste `docs/deploy/website-button.html`.

## Installing it
- **iPhone (Safari):** Share, then **Add to Home Screen**.
- **Android (Chrome):** menu, then **Install app** or **Add to Home screen**.
The same steps are in the app, under You.

## Running the test
1. Give the code only to people you know. 10 to 20 people in one area works best.
2. In `/staff/`, set a reason for access, then approve new people under **Verification**.
3. When several are approved, open **Matching and jobs** and choose **Run matching**.
4. Tell testers to open the app to see news. There are no phone notifications.
5. **Do not arrange real dates.** Nobody is on safety duty, and date alerts stop while the free app sleeps.

## Limits of the free plan
- The app sleeps after 15 quiet minutes and takes about a minute to wake.
- The database expires 30 days after it is created and is deleted 14 days later. There are no backups.
- Forgotten passwords cannot be reset until an email service (`POSTMARK_SERVER_TOKEN` and `MAIL_FROM`) is added.

## Ending or continuing
- **End:** in Render, delete the database and the service. Everything testers entered is deleted. Tell them.
- **Continue (about $15 a month):** upgrade the database before day 30, then the service, in Render. Tell me first so the settings file matches.
- **Opening to the public** is a separate step: see `docs/store-launch-checklist.md`.
