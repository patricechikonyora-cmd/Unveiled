# Making the Google Play build

Two editions come from the same code in `apps/android`:

- **Unveiled Preview**: the whole app with fictional people and no server. The newest one is always on the
  `android-preview` branch as `unveiled-preview.apk`. Never upload it to a store.
- **Unveiled**: the real app. It needs a live server and refuses to build without one.

## Once, before the first store build

1. **Choose the server address** (for example `https://app.evervowweddings.com`) and set the server up with
   `APP_ENV=production`. It will not start until these are filled in: `LEGAL_ENTITY`, `LEGAL_ADDRESS`, `CONTACT_EMAIL`,
   `SAFETY_CONTACT_NAME`, `SAFETY_CONTACT_EMAIL`, `LEGAL_REVIEWED=yes`, and `POSTMARK_SERVER_TOKEN` with `MAIL_FROM`.
2. **Make the upload key** on your own computer (Java includes `keytool`):
   `keytool -genkeypair -keystore upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000`
   Keep the file and its password somewhere safe. **Never send them in a chat or put them in this repository.**
3. **Add four secrets** in GitHub, under Settings, Secrets and variables, Actions: `UPLOAD_KEYSTORE_BASE64` (the output
   of `base64 -w0 upload.jks`), `UPLOAD_KEYSTORE_PASSWORD`, `UPLOAD_KEY_ALIAS` (`upload`), `UPLOAD_KEY_PASSWORD`.

The app's permanent name on Google Play is `com.evervowweddings.unveiled`. It cannot change after the first upload.

## Each store build

In GitHub: Actions, **Android store build**, Run workflow, enter the server address. It first checks that the server is
live, is not a test version and has finished legal pages. Download `unveiled-google-play` and upload the `.aab` file
inside it in Play Console yourself. Nothing is uploaded automatically.

## What is tested automatically

Every change to the app runs on a virtual Android 15 phone: all main screens in the preview, the back button, real
sign-in against the server software, staying signed in, deleting an account, and the no-connection screen.
Not yet tested: physical phones, older Android versions, TalkBack (screen reader), and phone notifications, which are
not built. Until they are, members see updates only inside the app.
