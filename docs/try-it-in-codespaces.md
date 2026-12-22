# Try Unveiled for free in your browser (GitHub Codespaces)

Codespaces runs the **real** Unveiled server and database inside GitHub, with fictional demo members, and
opens the app in your browser. There's nothing to install and no hosting to pay for. Personal GitHub accounts
include free Codespaces time every month (120 core-hours, about 60 hours on the 2-core machine this uses).

## Start it

1. On GitHub, open the Unveiled repository and switch to the **staging** branch.
2. Click **Code → Codespaces → Create codespace on staging**.
3. Wait 2–3 minutes the first time. The demo starts by itself.
4. When the **Ports** tab shows "Unveiled (8080)", click the globe icon, then add **`/app/`** to the
   end of the address. The staff console is at **`/staff/`**.

## Sign in as a demo member

- Every demo account uses the password **`demo password 2026`**.
- Members include `amara@demo.test` and `daniel@demo.test`. The full list is printed in
  `/tmp/unveiled-demo.log` (run `cat /tmp/unveiled-demo.log` in the terminal).
- Staff: `lead@demo.evervow.test`.

## Let someone else look

The address is private to you by default. To let a friend try it while your codespace is running:

1. Right-click the port in the **Ports** tab and choose **Port visibility → Public**.
2. Send them the address.
3. Set it back to **Private** when you're done.

The app only works while your codespace is running.

## Keep it free

- Codespaces stop by themselves after 30 minutes without activity. You can also stop one from
  github.com/codespaces.
- Delete codespaces you no longer need, because stored codespaces use your free storage.
- GitHub doesn't charge for Codespaces unless you add a payment method and raise your spending limit.

## Good to know

- Use fictional details only. This is a demo environment, not the real service.
- Password-reset emails aren't sent here; email needs Postmark, which is set up later.
- Paid hosting (Fly.io, Render) stays ready for later in `render.yaml` and the deploy guide. Nothing there
  costs anything until someone creates those accounts.
