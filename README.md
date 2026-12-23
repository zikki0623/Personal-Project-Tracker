# Project log

A minimal daily project tracker. Choose or type a project, write what you did, attach files, submit. English and Chinese. 中文设置步骤见 [设置步骤.md](设置步骤.md)。

There is no build step and no server of its own. It works in two ways:

- **Without an account.** Leave `config.js` as it is. Everything stays in the browser you use.
- **With Google sign-in and sync.** Fill in `config.js` with your own free Firebase project. Each account can read only its own data.

## Set up sync

1. Create a project at https://console.firebase.google.com.
2. In **Authentication → Sign-in method**, turn on **Google**.
3. In **Firestore**, create a database (Standard edition, production mode). Paste `firestore.rules` into **Rules** and publish.
4. In **Project settings → Your apps**, register a web app and copy its values into `config.js`.
5. Upload this folder to a GitHub repository, then turn on **Settings → Pages → Deploy from a branch**.
6. Add `<user>.github.io` under **Authentication → Settings → Authorized domains**.
7. For sign-in from an iPhone home screen: in Google Cloud, open the auto-created web client under **Credentials**, add the full page address (with the final `/`) to **Authorized redirect URIs**, and copy the client ID into `googleClientId`.

The values in `config.js` identify the project and are meant to be public; `firestore.rules` protects the data. Never commit a client secret or a backup file.

Files are stored in Firestore in parts, so no billing account is needed. The free quota is 1 GiB in total.

`vendor/` holds the Firebase JavaScript SDK 13.4.0 by Google, Apache License 2.0.
