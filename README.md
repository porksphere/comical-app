<p align="center">
  <img src="apps/mobile/assets/images/logo.svg" alt="Comical logo" width="128" height="128" />
</p>

<h1 align="center">comical</h1>

<p align="center">A cross-platform comic reader for iOS, Android, Desktop, and the web.</p>

<p align="center">
  Comical ships with no sources. You add a registry, install the bridges you want,<br />
  and read from those.
</p>

<p align="center">
  <a href="https://porksphere.github.io/comical-app/">Website</a> ·
  <a href="https://porksphere.github.io/comical-app/getting-started/">Getting started</a> ·
  <a href="https://porksphere.github.io/comical-app/install/">Install</a>
</p>

<p align="center">
  <img src="docs/media/01-browse.png" alt="Browsing featured series" width="240" />
  <img src="docs/media/02-series.png" alt="A series page" width="240" />
  <img src="docs/media/03-reader.png" alt="The reader" width="240" />
</p>

<p align="center">
  <img src="docs/media/04-desktop.png" alt="Browsing on the desktop app" width="744" />
</p>

<p align="center">
  <img src="docs/media/05-duo-folded.png" alt="Home on a folded iPhone Duo" width="240" />
  <img src="docs/media/06-duo-open.png" alt="Home on an open iPhone Duo" width="480" />
</p>

<p align="center">
  <sub>
    Screenshots show sample data: <a href="https://www.peppercarrot.com"><em>Pepper&amp;Carrot</em></a> by David Revoy
    (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, cropped and resized),
    <a href="https://densho810.com/free/"><em>Give My Regards to Black Jack</em></a> by SHUHO SATO,
    and comic books in the United States public domain.
  </sub>
</p>

## Features

- **Paged and long-strip** readers
- **Library**, collections and groups
- **Offline downloads**, with auto-download for new chapters
- **New-chapter feed**, with notifications
- **AniList and MyAnimeList** tracking
- **Sync** between your phones and computer

## Install

### iOS

Install through **[SideStore](https://sidestore.io)** or **[AltStore](https://altstore.io)**.

Add the release channel as a source (**Sources → +**) to get updates:

```
https://github.com/porksphere/comical-app/releases/download/ios-release/apps.json
```

Or install **[comical-unsigned.ipa](https://github.com/porksphere/comical-app/releases/latest)** directly.

### Android

Install
**[comical-android.apk](https://github.com/porksphere/comical-app/releases/download/android-release/comical-android.apk)**
directly.

### Windows & Linux

Install
**[comical-desktop-setup.exe](https://github.com/porksphere/comical-app/releases/download/desktop-release/comical-desktop-setup.exe)**
on Windows. On Linux, use the
**[AppImage](https://github.com/porksphere/comical-app/releases/download/desktop-release/comical-desktop-x86_64.AppImage)**
or the
**[.deb](https://github.com/porksphere/comical-app/releases/download/desktop-release/comical-desktop-amd64.deb)**.

Warning: the installers aren't code-signed, so Windows SmartScreen will warn on first run.

### Web

The frontend and backend can be run as two Docker containers. See
**[docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)** for the compose file and configuration.

A demo on sample data runs at
**[porksphere.github.io/comical-app/demo](https://porksphere.github.io/comical-app/demo/)**.

## How it works

**Registry → bridge → series.**

- A **registry** is a list of bridges you add in Settings. Public ones are listed under the
  **[`comical-registry` topic](https://github.com/topics/comical-registry)** on GitHub, which a
  repository applies to itself: a directory, not an endorsement.
- A **bridge** is an adapter for one source or service, downloaded and verified from a registry.
- **Series** are what a bridge sources, and what you browse and read.

Registries can also carry **trackers**, which sync your reading progress to services like AniList.

On iOS and Android, bridges run on-device and no server is involved. On the web they run in the
backend you host.

Bridges run against [**comical**](https://github.com/porksphere/comical), the TypeScript core,
which is written to embed in any JS environment. For the full picture, see
**[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

### Official registries

**[Your own servers](https://github.com/porksphere/comical-opds-bridges)**: got a Komga, Kavita,
Suwayomi or LANraragi server, or an OPDS catalog? Add this and read from it in Comical.
[Add it](https://porksphere.github.io/comical-app/demo/add-registry?url=https%3A%2F%2Fraw.githubusercontent.com%2Fporksphere%2Fcomical-opds-bridges%2Fmain%2Findex.json)

**[Trackers](https://github.com/porksphere/comical-trackers)**: AniList and MyAnimeList.
[Add it](https://porksphere.github.io/comical-app/demo/add-registry?url=https%3A%2F%2Fraw.githubusercontent.com%2Fporksphere%2Fcomical-trackers%2Fmain%2Findex.json)

## Sync

Phones sync their library, progress and installed bridges with the **desktop app** over your
local network. Pair one by scanning the code in **Settings → Sync**. Logins stay on the device, and
everything sent is end-to-end encrypted.

A browser doesn't need sync, since it already reads its server's library.

## Content and rights

Comical is a reader. It comes with no sources and hosts no comics: everything you read in it comes
from a server you run or a registry you chose to add. The project publishes the app, the core and
the two registries above, and nothing else; any other registry or bridge is its publisher's own
work, which the project doesn't review, endorse or control. Use Comical with sources you have the
right to read from.

Comical is not affiliated with the servers, trackers, publishers or stores it names; their names
and logos belong to their owners. If something in this repository is yours,
[open an issue](https://github.com/porksphere/comical-app/issues). More:
**[Content and rights](https://porksphere.github.io/comical-app/content/)**.

## Development

Building from source, running locally, and the CI/release pipeline are documented in
**[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)**. TL;DR for a fresh clone:

```bash
bun run setup   # submodule + deps + native harness
bun run dev     # local web dev in a browser → http://localhost:8081
```
