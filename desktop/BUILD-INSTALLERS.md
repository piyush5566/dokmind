# Build the DocMind Local installers on your own computer

You get the same installers that the download page links to, with the same file names.

## What you need (one time)
1. The project code on your computer: connect GitHub in Lovable (Project settings → Git), then download the repository
   (on GitHub: **Code → Download ZIP**, then unzip it). Or use **Download codebase** in Project settings → Git.
2. **Node.js 20 or newer** from https://nodejs.org (the "LTS" button). Install it like any app.
3. Internet for the first build (it downloads the build tools, about 150 MB).

## Build
Open a terminal in the unzipped project folder
(Mac: right-click the folder in Finder → **New Terminal at Folder**; Windows: open the folder, type `cmd` in the address bar, press Enter), then run:

```
npm install
node desktop/build-installers.mjs
```

It takes 3–10 minutes (longer the first time, while the tools download). The installers end up in the **desktop-release**
folder inside the project. Each platform is packaged in its own pass, so a failure on one target keeps whatever the
other targets already produced.

| Command | You get |
| --- | --- |
| `node desktop/build-installers.mjs` | installers for this computer's system |
| `node desktop/build-installers.mjs mac linux win` | all five files below in one run |
| `node desktop/build-installers.mjs linux` | only the AppImage and `.deb` |

| Built on | You get |
| --- | --- |
| Mac | `DocMind-Local-mac-arm64.dmg`, `DocMind-Local-mac-x64.dmg` |
| Windows | `DocMind-Local-Setup.exe` |
| Linux | `DocMind-Local-linux-x86_64.AppImage`, `docmind-local_1.1.0_amd64.deb` |

On a Mac all three platforms build; the Windows setup and the Linux files are cross-built and need no Wine install
(electron-builder downloads its own Wine when it needs it). Mac `.dmg` files can only be built on a Mac.

Build with `DOCMIND_CLOUD_ORIGIN=https://dokmind.lovable.app` if the desktop app should offer Cloud AI — without it
the app is local-only. That origin is also the homepage field the `.deb` needs; set `DOCMIND_HOMEPAGE` to override it.

## Put them on the download page
Open https://github.com/piyush5566/docmind-desktop/releases/tag/v1.1.0 → pencil icon (Edit) → drag the files from
**desktop-release** into "Attach binaries" → **Update release**. Don't rename the files.
