# <img src="docs/lighthouse-icon.png" width="44" align="absmiddle" alt="Lighthouse app icon"> Lighthouse app

A distraction-free presenter for preaching from a laptop, tablet or phone. It shows one part of the sermon at a time in very large type, counts down the time planned for each part, and keeps your full notes one tap away.

The whole app is a single HTML file. It runs entirely in your browser: no server, no account, no tracking.

**[Open the app](https://lighthouseapp.online/app)** · [See the example sermon](https://lighthouseapp.online/app/#/exemplo) · [Generate slides with AI](https://lighthouseapp.online/app/#/prompt) · [Landing page](https://lighthouseapp.online) · [Resumo em português](#resumo-em-português)

![Demo: presenting the example sermon with its timers and notes, copying the prompt, pasting a chatbot's JSON reply, presenting the new sermon, editing a slide in the editor, and switching to the light theme](docs/screenshots/demo.png)

## Quick start

1. **Generate the prompt.** Open the app, click **+ Novo sermão** at the top right of the cover and then **Gerar slides do sermão com IA**. Optionally type how many minutes the sermon should last, then click **Copiar prompt**.
2. **Ask any chatbot.** Paste the prompt into the chatbot you use (ChatGPT, Claude, Gemini, Copilot and so on), then paste your sermon text right after it, or attach the file if the chatbot accepts files. It replies with a block of JSON.
3. **Paste the reply back.** Paste the chatbot's reply into **Resposta do chatbot (JSON)** and click **Gerar slides**. Then click **Ir para a apresentação** and **Start**.

Before Sunday, save a copy: open the **☰** menu (**Sermões salvos**) → **Salvar arquivo no computador** (or **Salvar no Google Drive**). See [your data](#your-data-stays-in-your-browser) for why.

## Screenshots

| | |
|---|---|
| ![Cover of the example sermon with the action bar: menu, language, theme switch and new sermon, dark theme](docs/screenshots/home-en-dark-desktop.png) | ![An item slide with its countdown and the total timer, with the notes panel pinned beside it](docs/screenshots/slide-pinned-dark.png) |
| Cover with the action bar, dark theme | Notes panel pinned beside the slide |
| ![The same app in the light theme, with a blue accent and the Charter font; the item timer has turned yellow](docs/screenshots/slide-light-custom.png) | ![The prompt generator, with a 30-minute total](docs/screenshots/prompt.png) |
| Light theme, blue accent, Charter font | Prompt generator |
| ![The slide editor: numbered thumbnails on the left, the selected slide edited in place, its time in the slide bar and its notes below](docs/screenshots/editor.png) | ![The editor's Design popover: the sermon's accent color and font, and the device theme](docs/screenshots/appearance.png) |
| Slide editor | Design: this sermon's color and font |
| ![Human-readable import errors that name the slide and the field](docs/screenshots/import-errors.png) | ![The Saved sermons side panel in the light theme, with the storage notice and two saved sermons](docs/screenshots/panel-en-light-desktop.png) |
| Import errors name the slide and the field | Saved sermons side panel, light theme |
| <img src="docs/screenshots/editor-mobile.png" alt="The editor on a phone: a horizontal strip of slides above the slide being edited" width="260"> | |
| The editor on a phone | |
| <img src="docs/screenshots/home-pt-light-mobile.png" alt="The cover on a phone, in Portuguese and the light theme, with the action bar" width="260"> | <img src="docs/screenshots/panel-pt-dark-mobile.png" alt="The Sermões salvos side panel on a phone, in Portuguese and the dark theme" width="260"> |
| The cover on a phone | The saved sermons panel on a phone |
| <img src="docs/screenshots/mobile-slide.png" alt="An item slide on a phone" width="260"> | ![The reading slide with Tiago 2.1-13 in the Bíblia Livre Para Todos](docs/screenshots/reading-dark.png) |
| On a phone | Reading slide, with the text of the Bíblia Livre Para Todos |

## Features

The app speaks **Portuguese and English**. It follows the browser's language (Portuguese for `pt`, English otherwise); the globe button (**🌐 PT** / **🌐 EN**) at the top right of the cover and in the editor's top bar switches and remembers the choice on that device, and `?lang=en` or `?lang=pt` in a link picks one. The chatbot prompt comes in the same language as the app, and the chatbot always writes the slides in the sermon's own language.

### While preaching
- One sermon part per screen: a short title you can read at a glance and up to three reminders.
- A countdown for each part that shows the **warn** colour (yellow) in its last 20% (adjustable) and the **late** colour (red) when time runs out, then counts the overrun (`+00:42`). Count-up timers use the same colours against their plan (the slide's minutes, or the estimated total).
- A total timer for the whole sermon, counting up or (optionally) down from the sermon's estimated time. Click it or press `T` to pause and resume both timers.
- Timer options per sermon. See [Timer options](#timer-options).
- Full notes in a side panel (`D`). On wide screens you can pin it beside the slide (`F`).
- A reading slide for the Bible passage, with the text in a comfortable serif font. Paste the text from your Bible app on the slide itself.
- Full screen, and the screen stays awake (where the browser supports it).
- If the page reloads or the device crashes, the sermon resumes on the same slide with the timers intact.

### Preparing
- **Prompt generator** for any chatbot: plain text, no plugins, no special syntax.
- **JSON import** that tolerates chatbot habits (code fences, text around the JSON, `"2,5"` minutes) and explains every problem in plain language, naming the slide and the field.
- **Slide editor** to write a sermon from scratch or adjust an imported one. See [The slide editor](#the-slide-editor).
- **Saved sermons** in the browser, in a side panel opened with **☰** on the cover (save, open, rename, delete), plus **Salvar arquivo** and **Abrir arquivo** to keep real `.srm` files, and optional **Google Drive** save and open.
- A **Sermão de exemplo** that is always available, so the app is never empty.

### The slide editor
Open it with **Editar** on the cover. It works like a presentation program, not a form:

- **Thumbnails on the left** (a horizontal strip on phones), numbered, with each slide's title and time. Click one to select it.
- **The selected slide in the middle**, drawn exactly as it looks when presenting, in this sermon's color and font. Click any text to edit it in place: the small label, the title, each reminder, the passage on the cover, the reference and verses on a reading slide. `*italic*` and `**bold**` show as typed while you edit and as formatted text afterwards.
- **Reminders:** `Enter` starts the next one, `Backspace` in an empty one removes it, and the **+** under the list adds one.
- **Time:** the slide bar above the slide shows the planned minutes with **−**/**+** (half-minute steps); you can also type `2,5`. The total time of the sermon updates live in the top bar.
- **Notes** (what the presenter's side panel shows) are under the slide, like speaker notes: a heading and a list, a paragraph or several paragraphs per note.
- **Slides:** add one with **+** (after the selected slide, or between two thumbnails), duplicate it, change its layout (item or Bible reading), or delete it. Deleting never asks: a message offers **Desfazer**.
- **Reorder** by dragging a thumbnail (mouse, or a long press on touch screens), or from the keyboard with `Alt`+`↑`/`↓` on a selected thumbnail. The thumbnail's **⋯** menu (or `Shift`+`F10`) has the same actions.
- **Undo and redo** every change: `Ctrl`/`Cmd`+`Z` and `Ctrl`/`Cmd`+`Shift`+`Z` (or the arrows in the top bar).
- Text pasted from anywhere arrives as plain text. Every change is saved in the browser at once, so switching between **Apresentar** and the editor loses nothing.

### Making it yours
Open **Design** in the editor's top bar:

- **Accent color and font belong to the sermon.** Each sermon keeps its own, and they travel in its `.srm` file. Choose one of five presets or any custom color; it is adjusted automatically so labels keep a contrast of at least 4.5:1. Six sermon fonts suited to reading from the pulpit are available: five system fonts and OpenDyslexic (SIL Open Font License 1.1, files in `app/fonts/`). The system fonts work everywhere; OpenDyslexic is downloaded from the site the first time a sermon uses it and then works offline. A copy of `app/index.html` opened from disk shows Verdana in its place. The reset icon next to the **Design** title (**Usar padrão**, shown only once the sermon has its own color or font) goes back to the default.
- **Mostrar o contador de slides** (**Show the slide counter**), also in **Design**, hides the `1 / 10` counter in the presentation. The cover preview in the editor shows the change at once.
- **Light and dark themes belong to the device.** The app follows your device's setting until you choose one. The sun/moon switch at the top right of the cover (and in the editor) picks light or dark for this device.

### Timer options
The **Cronômetro** (**Timer**) button, next to **Design** in the editor's top bar, opens a dialog that sets how this sermon's timers behave. The settings belong to the sermon: they are saved with it in the browser and in its `.srm` file, and the presentation applies them right away. While the dialog is open the editor shows the cover, with a preview of the presenter's top bar (item timer, slide counter, general timer) that shows and hides each part as you change the settings. The same preview sits at the top of the dialog itself (and of **Design**), so it stays in view on any screen size. Closing the dialog returns to the slide you were on.

- **Usar cronômetros** (**Use timers**): a switch that turns the timers on or off. When off, no timer appears in the presentation, `T` does nothing, and the other options are greyed out but keep their values.
- **Mostrar** (**Show**): a checkbox for the **general timer** and one for the **item timer**. `T` still pauses and resumes when a timer is hidden, and when the general timer is hidden, a click or tap on the item timer pauses and resumes.
- **Modo do cronômetro geral** (**General timer mode**): **Progressivo** (count up, the default) or **Regressivo** (countdown from the sermon's estimated total). A sermon with no planned minutes always counts up.
- **Modo do cronômetro do item** (**Item timer mode**): **Regressivo** (countdown from the slide's minutes, the default) or **Progressivo** (the time spent on the slide, shown even on slides without minutes).
- **Cores** (**Colours**): a small grid with one row per timer and two columns, **Aviso (amarelo)** (**Warn (yellow)**) and **Atraso (vermelho)** (**Late (red)**). Each checkbox turns that colour on or off for that timer. A timer that is hidden has its checkboxes greyed out (they keep their values). With **Atraso** off, a late countdown still shows its `+mm:ss` overrun, just not in red (and stays yellow if **Aviso** is on); with **Aviso** off, the timer never turns yellow.
- **Aviso nos últimos (%)** (**Warn in the last (%)**): how much of the plan must be left before a timer shows the warn colour, from 5% to 50% (default 20%). It applies to both timers. A countdown turns red (late) with a `+` overrun once time is over. A count-up timer uses the same thresholds measured on elapsed time against its plan (the slide's minutes for the item timer, the estimated total for the general one): warn from 80% of the plan with the default setting, late once the plan is exceeded, and the text stays the plain elapsed time, without a `+`. With no plan (a slide without minutes, or a sermon without planned minutes) a count-up timer has no colours. When no visible timer uses the warn colour, this field and the gradual option are greyed out and a note says so.
- **Transição gradual para a cor de aviso** (**Gradual fade to the warn colour**): the timer fades to the warn colour smoothly instead of switching at once, for countdowns and count-ups alike. The amount of colour is the share of the plan already used: for a 10-minute plan, 20% after 2 minutes, 50% at 5, 80% at 8 and 100% at 10. Only the background fades; the digits switch to dark ink once the colour is light enough, so they stay readable in both themes. The late colour once time is over is unchanged. In this mode the threshold has no effect, so its field is disabled and a note says so.
- The reset icon next to the dialog's title (**Usar padrão**) goes back to the defaults.

### Keyboard and touch

| Keys | Action |
|---|---|
| `→` `PageDown` `Space` `Enter` | Next slide (on the cover: Start) |
| `←` `PageUp` `Backspace` | Previous slide |
| `Home` / `End` | First / last slide |
| `D` | Show or hide the notes panel |
| `T` | Pause or resume the timers |
| `F` | Pin or unpin the notes panel (screens 1100 px or wider) |
| `Esc` | Close the notes panel |

On touch screens, tap the left or right edge, or swipe sideways, to change slides. Swipe left from the right edge to open the notes.

## Your data stays in your browser

- There is no server and no account, and nothing is tracked. A strict Content Security Policy (`default-src 'none'`) blocks every request except Google Drive's API (`connect-src https://www.googleapis.com`), and the tests check it. The page makes no request at all unless you click a Google Drive button.
- Your sermons, settings and timers are stored in this browser's `localStorage`.
- **`localStorage` is not a backup.** Clearing browsing data, using a private window, or switching browser or device can erase it. Use **Salvar arquivo no computador** and keep the files in a folder that is easy to find, or use **Salvar no Google Drive**.
- Your sermon only leaves your device when you paste it into a chatbot yourself, or save it to your own Google Drive.

## Google Drive (optional)

In the **Sermões salvos** panel (**☰**), **Salvar no Google Drive** saves the current sermon as `<title>.srm` in a **Lighthouse app** folder in your Drive. Saving again replaces that file. **Abrir do Google Drive** lists those files as cards with the sermon's title, passage, number of slides and total time, plus the file name. The open button loads a sermon through the same checks as a local file; the trash button moves the file to Drive's trash after asking, where it can be restored for 30 days. The card details are saved with the file as Drive `appProperties`, so files saved before this existed show only their file name until saved again.

- The first click sends you to Google's sign-in page and back. No Google script runs inside the app.
- The app asks only for the `drive.file` permission, so it sees just the files it created. It cannot read the rest of your Drive.
- The access token stays in this tab's `sessionStorage` and is never written to `localStorage`. It expires after about an hour. **Desconectar do Google Drive** forgets it right away; to revoke the app's access fully, use your [Google account's third-party connections page](https://myaccount.google.com/connections).

### Setting it up (for whoever hosts the app)

The Drive section stays hidden until the app has an OAuth Client ID:

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project and enable the **Google Drive API**.
2. Set up the **OAuth consent screen** (External) and add the `https://www.googleapis.com/auth/drive.file` scope.
3. Create an OAuth client ID of type **Web application**:
   - Authorized JavaScript origins: `https://thalesgsn.github.io` and `http://127.0.0.1:4173`.
   - Authorized redirect URIs: the exact app addresses, `https://thalesgsn.github.io/lighthouse-app/app/`, `https://thalesgsn.github.io/lighthouse-app/app/index.html`, `http://127.0.0.1:4173/app/` and `http://127.0.0.1:4173/app/index.html`. The app sends the address of the page it is on, so each way of opening it needs its own entry.
4. Put the client ID in `DRIVE.clientId` in [`app/js/core/constants.js`](app/js/core/constants.js) (`DRIVE`). This repository already has its own; a fork needs its own client.

The app needs the page served over `http(s)` (it uses ES modules): use the hosted page, `npm run serve`, or the desktop app. Opening `app/index.html` straight from disk does not work.

## Using it offline

The app is one self-contained file. Download [`app/index.html`](app/index.html) and open it in any modern browser: it works from disk, without internet (only the OpenDyslexic font needs the site; from disk it shows Verdana instead). On an iPad or iPhone, open the live site in Safari and choose **Share → Add to Home Screen** to get a full-screen app.

## Desktop app (Windows, macOS, Linux)

**Lighthouse Sermons** is the same app packaged with Electron. It uses the same `app/index.html`, so it has the same features, but sermons are saved as real files on your computer.

### Download and install

Get the installer for your computer from the [download section of the site](https://thalesgsn.github.io/lighthouse-app/#download) or from [GitHub Releases](https://github.com/ThalesGSN/lighthouse-app/releases/latest).

| System | File | First launch |
|---|---|---|
| macOS (Apple silicon) | `Lighthouse-Sermons-mac-arm64.dmg` | The app is not signed yet. Drag it to Applications, then **right-click → Open → Open**. On macOS 15 and later: **System Settings → Privacy & Security → Open Anyway**. |
| macOS (Intel) | `Lighthouse-Sermons-mac-x64.dmg` | Same as above. |
| Windows | `Lighthouse-Sermons-win-x64.exe` | SmartScreen may say "Windows protected your PC": **More info → Run anyway**. |
| Linux | `Lighthouse-Sermons-linux-x86_64.AppImage` (or the `.deb`) | `chmod +x` the AppImage and run it. |

### Where your sermons are saved

- On first launch the app creates a **Lighthouse Sermons** folder in your **Documents** folder.
- Every sermon is saved there as a `.srm` file automatically, less than a second after you stop typing. The saved sermons panel (**☰**) shows the folder's path and an **Abrir pasta** (Open folder) button.
- The panel lists the `.srm` files in that folder and updates when files change, even when you change them in Finder or Explorer. Files you copy into the folder appear there.
- **Renomear** (Rename) renames the file. **Excluir** (Delete) moves it to the system Trash or Recycle Bin.
- **Salvar arquivo** and **Abrir arquivo** still save and open a `.srm` file anywhere else.
- Files are written safely: to a temporary file first, then renamed into place. Names come from the sermon title with unsafe characters removed, and an existing file is never overwritten; a new name gets ` (2)`, ` (3)` and so on.
- If the folder is missing or cannot be written to, the panel says so and offers **Tentar novamente** (Try again). **Salvar arquivo** keeps working in the meantime.
- **Coming from the web app?** The desktop app cannot read a browser's storage. In the browser, open **☰ → Salvar arquivo no computador** for each sermon, then put the files in the **Lighthouse Sermons** folder. If the desktop app finds sermons in its own older storage, it offers a one-time import.

You can sync the folder with any cloud client, such as Google Drive for desktop, OneDrive, iCloud Drive or Dropbox.

### Updates

- The app checks GitHub Releases shortly after it starts and then every 6 hours.
- When a new version is available, it shows a small banner. Nothing is downloaded until you click.
- Offline or failed checks are ignored silently.
- No banner appears while you are presenting; it waits until the presentation ends.
- The current version is shown at the bottom of the saved sermons panel.

| System | What happens |
|---|---|
| Windows | **Baixar** (Download) downloads the update, then **Reiniciar para instalar** (Restart to install) installs it. |
| Linux AppImage | Same as Windows. |
| Linux `.deb` | The banner links to the Release, so you download it yourself (`.deb` packages cannot update themselves). |
| macOS | The banner links to the Release, so you download the new `.dmg` yourself. macOS only installs an update automatically when the app is signed with an Apple Developer ID and notarized, and these builds are not signed yet. Once signing is set up in the release workflow, macOS updates install automatically too. |

### While presenting

When a presentation starts, the app:
- keeps the display awake and prevents the screen from locking (Electron's `powerSaveBlocker`), and asks for full screen, as the web app does;
- shows no update banners or other notices of its own.

Everything is restored when the presentation ends or when you quit. If the app crashes or is killed, the power block ends with the process, and a change to GNOME's notification banners is undone the next time the app starts.

**Do Not Disturb.** Electron has no official API for the system's Do Not Disturb, so the app only changes it where that can be done safely:

| System | System Do Not Disturb |
|---|---|
| Linux (GNOME) | Turned on automatically by hiding notification banners (`org.gnome.desktop.notifications show-banners`), and restored afterwards. If you changed it yourself in the meantime, your setting is kept. |
| macOS | No public API exists for Focus. The app shows a one-time tip: turn on **Focus → Do Not Disturb** in Control Center before preaching. |
| Windows | No public API exists for Focus Assist or Do Not Disturb. The app shows a one-time tip: turn on Focus Assist (Do Not Disturb on Windows 11) before you start. Windows' automatic rule **"When using an app in full screen mode"** also covers the presentation, if that rule is on. |
| Other Linux desktops (KDE and others) | One-time tip. |

A normal exit never leaves your system settings changed. After a crash or a forced kill on GNOME, they are restored at the next launch.

### Google Drive on desktop

The desktop app signs in to Google in your normal browser and returns to the app through a temporary address on `127.0.0.1`, using PKCE. It needs its own OAuth client of type **Desktop app**, which is separate from the web client:

1. In the Google Cloud project used for the web app, create an OAuth client ID of type **Desktop app**.
2. Add two repository secrets (**Settings → Secrets and variables → Actions**): `DRIVE_DESKTOP_CLIENT_ID` and `DRIVE_DESKTOP_CLIENT_SECRET`.
3. The release workflow runs [`scripts/write-drive-config.js`](scripts/write-drive-config.js) before packaging. That script writes the client to `desktop/drive-client.json`, which is git-ignored and shipped inside the app.

The client never goes into git. Google says an installed app cannot keep a desktop client's secret confidential, so anyone with the app could extract it; keeping it out of the repository still avoids leaking it in the source.

- **In development:** set `LIGHTHOUSE_DRIVE_CLIENT_ID` and `LIGHTHOUSE_DRIVE_CLIENT_SECRET` when you run `npm run desktop:dev`.
- **Local installer:** run the script with the `DRIVE_DESKTOP_CLIENT_*` variables before `npm run desktop:dist`.

Without a client, the Drive section stays hidden on desktop. As on the web, the access token is kept only for the session, and no refresh token is saved.

### Security

The desktop app runs with these protections:
- **Isolated page:** the window uses `contextIsolation`, `sandbox` and no Node integration. The page only gets a small API through `contextBridge` (see [`desktop/api.d.ts`](desktop/api.d.ts)).
- **Restricted file access:** the main process checks every request from the page. The page can reach only files inside the Lighthouse Sermons folder, plus files you pick in an Open or Save dialog. File contents are validated like any imported file.
- **Strict CSP:** a Content Security Policy that allows only the app's own scripts (by hash). Inline styles are still allowed, because the app's single-file design uses them.
- **Locked navigation:** the page cannot navigate away. Only the GitHub Releases page and Google sign-in can be opened, and they open in your browser.

### Building it yourself

See [docs/HOW-TO-TEST-desktop.md](docs/HOW-TO-TEST-desktop.md).

## Sermon file format (schema v1)

A sermon is one JSON object, saved with the `.srm` extension. **Abrir arquivo** also opens older `.json` files. The file you get from **Salvar arquivo** looks like this (shortened: two verses of the BLT text and a few slides):

```json
{
  "schemaVersion": 1,
  "id": "sermao-exemplo",
  "title": "Sem área VIP na casa do Rei",
  "passage": "Tiago 2.1-13",
  "reading": {
    "reference": "Tiago 2.1-13",
    "version": "BLT",
    "verses": [
      { "n": 1, "text": "Meus amigos, como irmãos na fé em nosso glorioso Senhor Jesus Cristo, vocês não devem demonstrar favoritismo." },
      { "n": 2, "text": "Imaginem que um homem entre em sua sinagoga usando anéis de ouro e roupas finas e, logo em seguida, entre um homem pobre, vestido com trapos." }
    ]
  },
  "slides": [
    { "type": "cover" },
    { "type": "item", "label": "", "title": "Oração inicial", "minutes": 2, "points": [] },
    { "type": "reading", "label": "Leitura", "title": "Tiago 2.1-13", "minutes": 2 },
    {
      "type": "item",
      "label": "Tese",
      "title": "Na mesa do Senhor não há espaço para parcialidade",
      "minutes": 1,
      "points": ["Por isso, devemos amar sem favoritismo", "Tiago nos dá *três razões*"],
      "details": [
        { "label": "Anunciar", "text": "Na casa do Senhor não há espaço para parcialidade." },
        { "label": "As três razões", "items": ["Deus honra quem o mundo despreza (vv. 1-7)", "O Rei ordena um amor sem exceções (vv. 8-11)", "A **misericórdia** triunfa sobre o juízo (vv. 12-13)"] }
      ]
    }
  ]
}
```

A complete example is in [`app/assets/examples/pt-BR.json`](app/assets/examples/pt-BR.json).

### Sermon

| Field | Type | Required | Notes |
|---|---|---|---|
| `schemaVersion` | number | yes¹ | Always `1`. Files with version 2 or higher are refused. |
| `id` | string | no | Short identifier: lowercase letters, digits and hyphens. Generated from the title when missing, and made unique when it clashes with another sermon. |
| `title` | string | **yes** | Shown on the cover. |
| `passage` | string | no | Main Bible reference, shown on the cover. |
| `reading` | object | no | The passage read on the reading slide. See below. |
| `appearance` | object | no | This sermon's look: `accent` (a `#rrggbb` color), `font` (`padrao`, `charter`, `georgia`, `humanista` or `verdana`) and `hideCounter` (`true` hides the slide counter; written only when `true`), all optional. Invalid values are dropped with a warning. Without it, the default look is used. |
| `timers` | object | no | This sermon's timer options. See below. Written only when something differs from the defaults; files without it load with the defaults. |
| `slides` | array | **yes** | In preaching order. Up to 200, cover included. |

¹ When `schemaVersion` is missing, the importer assumes `1` and shows a warning.

### `timers`

Optional, and still schema version 1: older files without it open with the defaults (a file from before the colour toggles, with seven keys, opens with the four toggles on), and the file stays readable by the same importer.

```json
"timers": { "enabled": true, "showTotal": false, "showItem": true, "totalMode": "up", "itemMode": "up", "totalWarn": false, "totalLate": true, "itemWarn": true, "itemLate": false, "warnPercent": 30, "colorMode": "gradual" }
```

| Field | Values | Default | Notes |
|---|---|---|---|
| `enabled` | `true`, `false` | `true` | `false` hides every timer, whatever the other fields say. |
| `showTotal` | `true`, `false` | `true` | Show the general timer. |
| `showItem` | `true`, `false` | `true` | Show the item timer. |
| `totalMode` | `"up"`, `"down"` | `"up"` | The general timer counts up, or down from the estimated total. |
| `itemMode` | `"up"`, `"down"` | `"down"` | The item timer counts down from the slide's minutes, or up from when the slide was shown. |
| `totalWarn` | `true`, `false` | `true` | The general timer uses the warn colour (yellow). |
| `totalLate` | `true`, `false` | `true` | The general timer uses the late colour (red) once the plan is exceeded. |
| `itemWarn` | `true`, `false` | `true` | The item timer uses the warn colour. |
| `itemLate` | `true`, `false` | `true` | The item timer uses the late colour. |
| `warnPercent` | integer from 5 to 50 | `20` | Share of the plan left at which a timer shows the warn colour (count-up timers: elapsed time against the plan). Ignored when `colorMode` is `"gradual"`. |
| `colorMode` | `"abrupt"`, `"gradual"` | `"abrupt"` | Switch to the warn colour at once, or fade in proportion to the time used. |

When any field differs from its default, all eleven are written, in this order, just before `slides`. An invalid value (an unknown option, or a percentage that is not a whole number from 5 to 50) is dropped with a warning and that field takes its default; the other fields are kept. Unknown keys inside `timers` are reported too.

### `reading`

| Field | Type | Notes |
|---|---|---|
| `reference` | string | Shown as the reading slide's heading. |
| `version` | string | Translation abbreviation, e.g. `BLT` (the example sermon's version) or `NVI`. |
| `verses` | array of `{ "n": integer, "text": string }` | Can be `[]`: the reading slide then shows a **Colar texto** button, so you can paste the passage from your Bible app (or use the editor). |

### Slides

Every slide has a `type`.

| `type` | Fields | Notes |
|---|---|---|
| `cover` | `details` (optional) | Always the first slide, and only once. Added automatically when missing. It shows the title, the passage and the estimated total time. |
| `item` | `label`, `title`, `minutes`, `points`, `details` | A part of the sermon. `title` is the large text; `points` are up to 3 short reminders (more are allowed, with a warning). |
| `reading` | `label`, `title`, `minutes`, `details` | Shows `reading.reference` and the verses. `title` is used as the notes panel heading. |

| Field | Type | Notes |
|---|---|---|
| `label` | string | Small line above the title, e.g. `Introdução` or `I · vv. 1-7`. The planned time is appended automatically. |
| `title` | string | Short, readable at a glance. |
| `minutes` | number | Planned minutes, decimals allowed (`2.5`). Drives the countdown. `0` or missing means no countdown. Maximum 600. |
| `points` | array of strings | Reminders under the title. |
| `details` | array of blocks | Notes for the side panel. |

A **details block** has a `label` (its heading) and exactly one of:

- `items`: an array of strings, shown as a list lettered a), b), c);
- `text`: one paragraph;
- `paragraphs`: an array of paragraphs.

Text fields accept `*italic*` and `**bold**`. Nothing else is interpreted: HTML shows up as plain text.

### What the importer accepts, and what it reports

The importer treats every file as untrusted. It never runs or renders HTML from it, and it ignores unknown fields. It is forgiving with common chatbot habits:

- the JSON may be wrapped in a code fence or surrounded by text;
- a missing cover is added, and extra covers are removed;
- a slide without `type` is treated as `item`;
- `"minutes": "2,5"` becomes `2.5`;
- `null` counts as a missing optional field.

Everything it changes is reported as a warning. Problems it cannot fix are errors that name the slide and the field, for example:

```
JSON inválido na linha 3, coluna 3: caractere inesperado “"”.
Campo "title": é obrigatório.
Slide 2 (“Ok”), campo "points[1]": deve ser um texto (recebido: número).
Slide 4 (“Tempo”), campo "minutes": deve estar entre 0 e 600 (recebido: -1).
```

Limits: 1 MB per file, 200 slides (cover included), 20 reminders and 50 notes blocks per slide. [`PLAN.md`](PLAN.md) §2 has the complete rules.

## Running the tests

```bash
npm install
npx playwright install chromium
npm test
```

- `npm run test:unit` runs the unit tests for the app's pure logic with Node's built-in `node:test`. They need no browser.
- `npm run test:e2e` runs the end-to-end tests with Playwright, on desktop and mobile Chromium.
- `PW_WEBKIT=1 npx playwright test --project=webkit` runs an optional smoke test on WebKit, the engine behind Safari. Install it once with `npx playwright install webkit`.
- `npm run serve` serves the landing page at http://127.0.0.1:4173/ and the app at http://127.0.0.1:4173/app/ for manual testing.
- `npm run test:desktop:unit` and `npm run test:desktop:e2e` test the desktop app (see [docs/HOW-TO-TEST-desktop.md](docs/HOW-TO-TEST-desktop.md)); `npm run test:all` runs everything.
- `npm run screenshots` regenerates the images and the animated demo in `docs/screenshots/`.

## How it is built

- [`app/`](app/) is the whole web app, with no build step: `index.html` (markup), `css/index.css`, `i18n/en.json` and `i18n/pt-BR.json`, `assets/examples/` (the example sermons), and `js/` (ES modules). The pure logic (`js/core`: validation, parsing, storage, colors, the prompt) never touches the page, so Node can test it directly. `js/boot.js` applies the theme before the first paint and starts `js/main.js`; the editor, library, Drive, desktop and prompt code are lazy chunks loaded on first use. [`app/CLAUDE.md`](app/CLAUDE.md) maps every feature to its files.
- There is no build step and there are no dependencies at run time.
- [`index.html`](index.html) at the root is the landing page (Portuguese, with an English switch). It was designed with the [Taste Skill](https://www.tasteskill.dev/) kit, whose CSS and scripts it loads from [`assets/`](assets); its fonts are self-hosted, so it makes no request to another site. Its buttons open the app, the example sermon (`app/#/exemplo`, a deep link that makes the example current and shows its cover, asking first if there are unsaved changes) and **Sermões salvos** (`app/#/biblioteca`, which opens the cover with the **Sermões salvos** panel open) to open a `.srm` file.
- The interface is in Portuguese and English. The JSON field names are always in English.
- It was developed test-first. [`PLAN.md`](PLAN.md) is the specification, and [`lighthouse-app-requirements.md`](lighthouse-app-requirements.md) lists every requirement. The tests were written from those documents before the implementation, and each test names the requirements it covers.

```
index.html                         the landing page
assets/                            the landing page's design kit (Taste Skill) and fonts
app/index.html                     the app
app/assets/examples/             the example sermons (pt-BR.json, en.json)
test/unit/                         node:test unit tests for the core (app/js/core) and the static checks
test/e2e/                          Playwright end-to-end tests
test/fixtures/                     sermons used by the tests
desktop/                           Electron main process, preload and storage/update/presentation modules
test/desktop/                      desktop unit (node:test) and Electron e2e tests
.github/workflows/desktop-release.yml  builds and publishes the installers on a v* tag
scripts/serve.mjs                  zero-dependency static server
scripts/screenshots.mjs            README screenshots and demo
PLAN.md                            specification
lighthouse-app-requirements.md   requirements (R-x existing, N-x new)
```

## Contributing

Issues and pull requests are welcome. For a larger change, open an issue first to discuss it.

- Keep the app free of a build step and of dependencies (plain files under `app/`; new files go in the service worker's list and in `js/lazy.js` or the preload list, see `app/CLAUDE.md`), with no dependencies and no network access beyond the opt-in Google Drive calls in `driveFetch`.
- Never use `innerHTML` or similar APIs. Build elements with `createElement` and set text with `textContent`. A test scans for forbidden APIs.
- Interface strings are semantic keys (e.g. `edit.customColor.invalid`) with a text in both `app/i18n/pt-BR.json` and `app/i18n/en.json`; a test checks both files.
- Work test-first: add or update the tests for the requirement, then the code. `npm test` must pass.
- When behavior changes, update `PLAN.md` and the requirements file too.

## About the example sermon

The built-in example (“Sem área VIP na casa do Rei”, Tiago 2.1-13) shows the passage in the **[Bíblia Livre Para Todos (BLT)](https://ebible.org/porblt/)**, a modern Brazilian Portuguese translation that is free to share:

> Tiago 2.1-13 na Bíblia Livre Para Todos (BLT), © 2022 Free Bible Ministry, Inc. Used without changes under the [Creative Commons Attribution-ShareAlike 4.0 International license](https://creativecommons.org/licenses/by-sa/4.0/). Source: [ebible.org/porblt](https://ebible.org/porblt/JAS02.htm).

The same credit appears in the notes panel of the example's reading slide. The BLT is used because it is openly licensed; most other modern translations (NAA, NVI, ARA…) are copyrighted and can't be bundled. For your own sermons, leave `verses` empty, then click **Colar texto** on the reading slide and paste the passage from your Bible app. The text stays in your browser.

## License

The code is under the [MIT license](LICENSE). The Bible text in the example sermon ([`app/assets/examples/pt-BR.json`](app/assets/examples/pt-BR.json), and the test copy in `test/fixtures/blt-tiago-2.json`) belongs to Free Bible Ministry, Inc. and keeps its own license, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

---

## Resumo em português

O **Lighthouse app** mostra o sermão na tela, uma parte por vez, em letras grandes. Ele tem um cronômetro para cada parte e as anotações completas num painel lateral. É uma página que funciona no navegador, até sem internet. Não usa servidor, conta nem rastreamento.

**Como usar com qualquer chatbot de IA:**

1. Abra o [app](https://thalesgsn.github.io/lighthouse-app/app/) (ou comece pelo [sermão de exemplo](https://thalesgsn.github.io/lighthouse-app/app/#/exemplo)), clique em **+ Novo sermão** (no alto, à direita), depois em **Gerar slides do sermão com IA** e em **Copiar prompt**.
2. Cole o prompt no chatbot (ChatGPT, Claude, Gemini…) e, logo depois, o texto do seu sermão, ou anexe o arquivo.
3. Copie a resposta do chatbot, cole em **Resposta do chatbot (JSON)** e clique em **Gerar slides**.

Também é possível criar ou ajustar o sermão no **editor de slides**, que funciona como um programa de apresentações: miniaturas à esquerda, o slide editado no próprio lugar, arrastar para reordenar, desfazer e refazer. Cada sermão tem a sua cor de destaque e a sua fonte (em **Design**, no editor); o tema claro ou escuro vale para o aparelho. Em **Design** também dá para esconder o contador de slides. O botão **Cronômetro**, ao lado de **Design**, abre um painel próprio: uma chave liga ou desliga os cronômetros; caixas de seleção escolhem quais aparecem (o geral e o do item); cada um pode ser progressivo ou regressivo; e uma pequena grade escolhe, para cada cronômetro, se ele usa a cor de aviso (amarela) e a cor de atraso (vermelha). Os progressivos também usam as cores, medindo o tempo decorrido contra o planejado. Há ainda a porcentagem do planejado em que a cor de aviso começa (padrão 20%) e a transição gradual para a cor de aviso. Enquanto o painel está aberto, a capa no editor mostra uma prévia da barra da apresentação, que muda na hora. Essas opções ficam salvas no sermão e no arquivo `.srm`, nos campos `timers` e `appearance.hideCounter`.

O sermão de exemplo traz Tiago 2.1-13 na **Bíblia Livre Para Todos (BLT)**, © 2022 Free Bible Ministry, Inc., licença [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Nos seus sermões, cole o texto da sua versão preferida no slide de leitura.

**Atenção:** os sermões salvos ficam só neste navegador. Limpar os dados de navegação ou usar uma janela anônima pode apagá-los. O menu **☰** abre **Sermões salvos**. Use **Salvar arquivo no computador** (arquivos `.srm`) e guarde os arquivos numa pasta fácil de encontrar, ou **Salvar no Google Drive**.
