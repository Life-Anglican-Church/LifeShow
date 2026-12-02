# LifeSHOW for Windows

This directory contains the Electron app, its renderer assets, and the NSIS installer. The renderer is the snapshot used by the Windows app, so the Windows and Android builds can run independently.

Build the unsigned Windows x64 installer with Node.js 24, npm 11, and NSIS 3 (`makensis` on PATH).

```sh
npm ci
npm run build:win
```

Run these commands from this directory. Set the `MAKENSIS` environment variable to the compiler's full path if it is outside PATH. The installer is written to `dist/LifeSHOW-Setup-<version>-x64.exe`. `npm start` starts the local Electron app on a desktop for development.

The original LifeSHOW artwork is in `lifeshow-icon.png`. The multi-size Windows `lifeshow.ico` derived from that artwork is embedded in the executable and used by NSIS. The installed Start menu shortcut uses the icon embedded in `LifeSHOW.exe`.
