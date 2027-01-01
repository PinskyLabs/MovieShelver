# MovieShelver

**MovieShelver** is a calm, offline-first personal log of every movie, TV series, and book you have watched or read, organized by year. All of your entries stay privately on your device inside IndexedDB — there is no backend, no account, and no login.

This guide walks you through everything step by step, even if you have never used GitHub or a terminal before.

---

## 1. How to get a free OMDb API key (and where it goes)

MovieShelver uses **OMDb** (free with an API key) for movie and TV series suggestions, posters, and full details, and **Open Library** (free, no key needed) for book suggestions, covers, and details. You can still add any title manually without a key.

1. Go to [https://www.omdbapi.com/apikey.aspx](https://www.omdbapi.com/apikey.aspx).
2. Under **Account Type**, select **FREE! (1,000 daily limit)**.
3. Enter your email address, name, and a short use description (for example: `Personal movie log app`), then click **Submit**.
4. Open your email inbox and click the **activation link** sent by OMDb. **Your key will not work until you activate it.**
5. Copy the key from the email.

### Where to put the key

The app reads **only** this exact environment variable name: **`VITE_OMDB_API_KEY`**

- **On your computer (local testing):** Copy `.env.example`, rename the copy to `.env`, and paste your activated OMDb key:
  ```env
  VITE_OMDB_API_KEY="paste_your_omdb_key_here"
  ```
- **In AI Studio:** Add `VITE_OMDB_API_KEY` in AI Studio's environment settings / Secrets panel.
- **On GitHub (for building your Android APK):** Do **not** upload your `.env` file. Instead, open your repository on GitHub and go to:
  **Settings → Secrets and variables → Actions → New repository secret**
  - Name: `VITE_OMDB_API_KEY`
  - Secret: paste your activated OMDb key
  - Click **Add secret**.

### How search & caching work

- **Movies & TV series (OMDb):** Suggestions appear after you type **3 or more characters**. You can add a trailing 4-digit year to narrow results (for example, `Dune 2021`). Full title details are cached locally in IndexedDB by IMDb ID to save your daily OMDb request quota.
- **Books (Open Library):** Works out of the box with no API key required.

### Optional: How to enable the in-app Feedback forms (Web3Forms)

Under **Settings → Feedback**, users can tap **Spotted a bug?** or **Got an idea?** to send feedback straight to your email using **Web3Forms** (free, no backend required, no email address stored in the app).

1. Go to [https://web3forms.com](https://web3forms.com).
2. Enter the email address where you want to receive bug reports and suggestions, then click **Create Access Key**.
3. Open your email inbox and copy your **Access Key**.
4. Configure it using the exact name **`VITE_WEB3FORMS_KEY`**:
   - **On your computer (local testing):** Add `VITE_WEB3FORMS_KEY="paste_your_access_key_here"` to your `.env` file.
   - **In AI Studio:** Add `VITE_WEB3FORMS_KEY` in AI Studio's environment settings / Secrets panel.
   - **On GitHub (for building your Android APK):** Open **Settings → Secrets and variables → Actions → New repository secret**, set Name to `VITE_WEB3FORMS_KEY`, paste your access key, and click **Add secret**.

If `VITE_WEB3FORMS_KEY` is not set, the app still works normally and displays *"Feedback is not set up in this build."* inside the form. You can check whether the key is detected (yes/no only) in **Settings → Developer → Test connections**.

---

## 2. How to test in a browser on your computer

1. Make sure [Node.js 20 or newer](https://nodejs.org) is installed on your computer.
2. Open a terminal (Command Prompt / PowerShell on Windows, or Terminal on Mac) inside the project folder.
3. Install the packages:
   ```bash
   npm install
   ```
4. Start the local preview server:
   ```bash
   npm run dev
   ```
5. Open the link shown in the terminal (usually `http://localhost:3000`) in Chrome or another browser. MovieShelver automatically appears inside a centered phone-width frame on desktop screens.
6. **Tip — Chrome phone preview:** Press **F12** (or `Cmd + Option + I` on Mac), then click the little **phone/tablet icon** in the top-left corner of the developer panel (Device Toolbar). Choose a phone size like `Pixel 7` or `390 x 844` to test exactly how it feels on a phone.

### Useful commands

- `npm run dev` — Run locally for testing
- `npm run build` — Build the production web app into the `dist` folder
- `npm run preview` — Preview the finished `dist` build locally

---

## 3. How to try MovieShelver on a real phone (no APK needed)

If you want to use it on your phone right away without building an APK:

1. Run `npm run build` on your computer (this creates a `dist` folder).
2. Open [https://app.netlify.com/drop](https://app.netlify.com/drop) in your browser.
3. Drag and drop the **`dist` folder** onto the page.
4. Netlify gives you a live `https://...` link immediately.
5. Open that link on your phone:
   - **Android (Chrome):** Tap the three dots menu **⋮** → **Add to Home screen** / **Install app**.
   - **iPhone (Safari):** Tap the **Share** button → **Add to Home Screen**.

Once added, MovieShelver opens full-screen like a normal app and works offline (except for searching new titles online).

---

## 4. How to upload this project to GitHub (website only)

You do **not** need Android Studio, Git, or a terminal to build the Android APK.

1. Create a free account at [https://github.com](https://github.com).
2. Click the **+** icon in the top-right corner and select **New repository**.
3. Give it a name (for example `MovieShelver`).
4. Choose **Private** (recommended for a personal app) or **Public**.
5. Do **not** check "Add a README file". Click **Create repository**.
6. On the next page, click the small link that says **uploading an existing file**.
7. Drag and drop all project files and folders into the upload box — **make sure the hidden `.github` folder is included**, because that contains the Android build recipe (`.github/workflows/build-apk.yml`).
   - *Tip:* On Windows File Explorer, turn on **View → Show → Hidden items** if you don't see `.github`. On Mac Finder, press **`Cmd + Shift + .`** to show hidden files and folders.
   - Do **not** upload `node_modules`, `dist`, `android`, or `.env`.
8. Scroll down and click **Commit changes**.
9. Add your OMDb API key secret now (**Settings → Secrets and variables → Actions → New repository secret**):
   - Name: `VITE_OMDB_API_KEY` (used for movie and TV search and details)

---

## 5. How to build the Android APK on GitHub Actions

1. Open your repository on GitHub and click the **Actions** tab at the top.
2. In the left sidebar, click **Build Android APK**.
3. Click the **Run workflow** button on the right, then click the green **Run workflow** button inside the dropdown. (It also runs automatically every time you push changes to `main`.)
4. Wait about **5–10 minutes** for the build to finish and show a green checkmark.
5. Click the finished workflow run to open it.
6. Scroll down to the **Artifacts** section and click **`MovieShelver-debug-apk`** to download it (GitHub saves it as a `.zip` file).
7. Unzip the downloaded `.zip` file on your computer or phone — inside is **`app-debug.apk`**.

---

## 6. How to install the APK on your Android phone

1. Transfer `app-debug.apk` to your phone using a USB cable, Google Drive, or email.
2. On your phone, open your **Files** app (or Drive/email) and tap `app-debug.apk`.
3. Android will ask you to allow **"Install unknown apps"** for the app you opened it from (for example, Files or Chrome). Tap **Settings**, toggle **Allow from this source** on, and press back.
4. Tap **Install**. (If Google Play Protect mentions an unrecognized developer, that is normal for a personal debug APK — tap **More details → Install anyway**.)
5. Open **MovieShelver** from your home screen or app drawer.

---

## 7. Troubleshooting failed builds

If a run in the **Actions** tab shows a red **X**:

1. Click the failed run.
2. Click the failed job (**Build Debug APK**).
3. Click the step with a red **X** to expand its log and read the error lines near the bottom.

### Most common issues

- **Missing or wrong API key secret:** If the app builds fine, you can still add entries manually and use Open Library for books. For OMDb movie and TV search, double-check the secret name is spelled exactly **`VITE_OMDB_API_KEY`** under **Settings → Secrets and variables → Actions**, and confirm your OMDb key was activated via email.
- **Java version errors:** The workflow installs **Java 21 (Temurin)**, which matches modern Android Gradle plugins and Capacitor. Make sure you did not change `java-version: 21` in `.github/workflows/build-apk.yml`.
- **Gradle or Capacitor sync errors:** Re-check that `package.json` and `capacitor.config.ts` were uploaded intact to the top level of your repository, and that the `.github/workflows/build-apk.yml` file is inside `.github/workflows/`.
- **Icon generation warning:** The `capacitor-assets generate --android` step uses `continue-on-error: true`, so even if it warns on an optional asset, the APK still finishes building cleanly.
- **`Missing .github folder`:** If the **Actions** tab doesn't list **Build Android APK**, the `.github` folder was skipped during drag-and-drop. Show hidden files (see Section 4) and upload `.github/workflows/build-apk.yml`.

---

## 8. Important note about your data

Your MovieShelver data is stored separately inside each app:

- The browser / installed PWA has its own IndexedDB storage.
- The installed Android APK has its own IndexedDB storage.

To move or copy your log between them (or onto a new phone), open **Settings → Data → Export backup** to save a JSON file, then use **Settings → Data → Import backup** on the other copy. Importing merges cleanly and skips duplicate entries automatically.

---

## 9. Testing tips inside the app

Open **Settings → Developer** to try out features right away:

- **Test connections:** Checks OMDb details (`tt0111161` — The Shawshank Redemption), Open Library `"dune"` search, Open Library works (`/works/OL893415W.json`), Open Library ratings (`/works/OL893415W/ratings.json`), one OMDb poster image (`m.media-amazon.com`), and one Open Library cover image (`covers.openlibrary.org`). It also shows whether `VITE_OMDB_API_KEY` is detected (never the key value), the active providers (**OMDb** for Movies & TV, **Open Library** for Books), and whether you are running on Web or Android.
- **Fix missing posters:** Resolves missing posters and full rich details (plot/description, runtime, seasons, pages, cast, crew, genres, subjects, ratings, and languages) via OMDb for movies/TV and Open Library for books, with a live progress bar.
- **Load sample data:** Adds about 40 realistic movies, TV series, and books spread across the current year and the past 3 years, complete with plots/descriptions, directors, writers, actors, genres, IMDb IDs/ratings, publishers, ISBNs, subjects, Open Library ratings, and languages so you can test every detail sheet offline.
- **Optional IMDb logo:** Drop the official IMDb brand SVG at `src/assets/imdb-logo.svg` to show the logo inside the detail sheet's IMDb button. When that file is absent, the button cleanly renders as `"View on IMDb"` with an external-link icon.
- **Simulate today's date:** Pick any future or past date (for example, `2027-01-05`) to preview how the year rolls over and moves entries from **This year** to **Timeline**.
- **Reset:** Returns the app to your phone's real date.

---

## 10. Optional later step: Release signing

The default workflow builds a **debug APK**, which is completely fine for personal use. If you later want a signed **release APK** (smaller file, official signing key for long-term updates):

1. On a computer with Java installed (`keytool` comes with Java), run:
   ```bash
   keytool -genkeypair -v -storetype PKCS12 -keystore movieshelver-release.jks -alias movieshelver -keyalg RSA -keysize 2048 -validity 10000
   ```
   Choose a strong keystore password and remember it. Keep a safe backup of `movieshelver-release.jks` — **never commit it to GitHub**.
2. Encode the keystore file to base64 text:
   - **Mac / Linux:** `base64 -i movieshelver-release.jks | pbcopy` (or redirect to a file)
   - **Windows PowerShell:** `[Convert]::ToBase64String([IO.File]::ReadAllBytes("movieshelver-release.jks")) | Set-Clipboard`
3. Add these four secrets in **GitHub → Settings → Secrets and variables → Actions**:
   - `ANDROID_KEYSTORE_BASE64` — the base64 text from step 2
   - `ANDROID_KEYSTORE_PASSWORD` — your keystore password
   - `ANDROID_KEY_ALIAS` — `movieshelver`
   - `ANDROID_KEY_PASSWORD` — your key password
4. Replace the **Assemble debug APK** and **Upload** steps in `.github/workflows/build-apk.yml` with:
   ```yaml
      - name: Decode release keystore
        run: echo "${{ secrets.ANDROID_KEYSTORE_BASE64 }}" | base64 --decode > android/app/movieshelver-release.jks

      - name: Assemble signed release APK
        run: |
          cd android
          ./gradlew assembleRelease \
            -Pandroid.injected.signing.store.file=movieshelver-release.jks \
            -Pandroid.injected.signing.store.password="${{ secrets.ANDROID_KEYSTORE_PASSWORD }}" \
            -Pandroid.injected.signing.key.alias="${{ secrets.ANDROID_KEY_ALIAS }}" \
            -Pandroid.injected.signing.key.password="${{ secrets.ANDROID_KEY_PASSWORD }}"

      - name: Upload signed release APK
        uses: actions/upload-artifact@v4
        with:
          name: MovieShelver-release-apk
          path: android/app/build/outputs/apk/release/app-release.apk
   ```

---

## Credits & Attribution

- Movie and TV series metadata and posters are provided by the [OMDb API](https://www.omdbapi.com).
- Book search metadata and cover images are provided by [Open Library](https://openlibrary.org).
