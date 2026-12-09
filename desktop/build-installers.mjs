#!/usr/bin/env node
// Builds the standalone DocMind Local installers on your own computer (see desktop/BUILD-INSTALLERS.md).
// Electron tooling is installed in a temporary folder, never into the project's dependencies.
//   node desktop/build-installers.mjs          -> installers for this computer's system
//   node desktop/build-installers.mjs mac      -> Mac .dmg files (Apple Silicon + Intel); run on a Mac
//   node desktop/build-installers.mjs win      -> Windows setup .exe; best run on Windows
//   node desktop/build-installers.mjs linux    -> Linux .AppImage + .deb; run on Linux or a Mac
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Everything product-specific is configuration (.env.example lists the variables):
// DOCMIND_APP_NAME, DOCMIND_PRODUCT_NAME, DOCMIND_VERSION, DOCMIND_CLOUD_ORIGIN, DOCMIND_APP_ID,
// DOCMIND_ARTIFACT_PREFIX / _SLUG, DOCMIND_AUTHOR / _EMAIL, DOCMIND_ELECTRON_VERSION / _BUILDER_VERSION.
// Defaults reproduce DocMind.
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const env = (k) => process.env[k]?.trim() || undefined;
const APP_NAME = env("DOCMIND_APP_NAME") || pkg.productName || "DocMind";
const NAME = env("DOCMIND_PRODUCT_NAME") || `${APP_NAME} Local`;
const VERSION = env("DOCMIND_VERSION") || pkg.version || "0.0.0";
const CLOUD_ORIGIN = (env("DOCMIND_CLOUD_ORIGIN") || "").replace(/\/+$/, "");
const APP_ID = env("DOCMIND_APP_ID") || "app.docmind.local";
const PREFIX = env("DOCMIND_ARTIFACT_PREFIX") || `${APP_NAME.replace(/\s+/g, "-")}-Local`;
const SLUG = env("DOCMIND_ARTIFACT_SLUG") || PREFIX.toLowerCase();
const AUTHOR = env("DOCMIND_AUTHOR") || APP_NAME;
const AUTHOR_EMAIL = env("DOCMIND_AUTHOR_EMAIL") || "support@docmind.app";
// Pinned so installer builds stay reproducible; only override to trial an upgrade.
const ELECTRON = env("DOCMIND_ELECTRON_VERSION") || "45.6.1";
const BUILDER = env("DOCMIND_BUILDER_VERSION") || "26.18.0";
if (!CLOUD_ORIGIN) console.log("\n! DOCMIND_CLOUD_ORIGIN is empty: this build of the desktop app will have no Cloud AI.");
const out = join(root, "desktop-release");
const work = join(tmpdir(), "docmind-desktop-build");
const app = join(work, "app");
const sys = { darwin: "mac", win32: "win", linux: "linux" }[process.platform];
const targets = process.argv.slice(2).length ? process.argv.slice(2) : [sys];
for (const t of targets) if (!["mac", "win", "linux"].includes(t)) throw new Error(`Unknown target "${t}". Use mac, win or linux.`);
if (targets.includes("mac") && process.platform !== "darwin") throw new Error("Mac .dmg files can only be built on a Mac.");

const run = (cmd, cwd = root, env = {}) => { console.log(`\n> ${cmd}`); execSync(cmd, { cwd, stdio: "inherit", env: { ...process.env, ...env } }); };
const step = (s) => console.log(`\n=== ${s} ===`);

step("1/4 Preparing a clean work folder");
rmSync(work, { recursive: true, force: true });
mkdirSync(join(app, "electron"), { recursive: true });
mkdirSync(join(app, "build"), { recursive: true });
if (!existsSync(join(root, "node_modules"))) run("npm install");

step("2/4 Bundling the offline reader (OCR) engine");
const pub = join(work, "public");
cpSync(join(root, "public"), pub, { recursive: true });
const tess = join(pub, "tesseract");
mkdirSync(tess);
cpSync(join(root, "node_modules/tesseract.js/dist/worker.min.js"), join(tess, "worker.min.js"));
const core = join(root, "node_modules/tesseract.js-core");
for (const f of readdirSync(core)) if (/^tesseract-core.*\.(js|wasm)$/.test(f)) cpSync(join(core, f), join(tess, f));
const lang = await fetch("https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz");
if (!lang.ok) throw new Error(`Could not download the English OCR data (${lang.status}). Check your internet connection and try again.`);
writeFileSync(join(tess, "eng.traineddata.gz"), Buffer.from(await lang.arrayBuffer()));

step("3/4 Building the app pages");
run("npx vite build -c desktop/vite.config.ts", root, {
  DESKTOP_PUBLIC: pub, DESKTOP_OUT: join(app, "web"), DOCMIND_CLOUD_ORIGIN: CLOUD_ORIGIN, DOCMIND_VERSION: VERSION, DOCMIND_APP_NAME: APP_NAME,
});
cpSync(join(root, "electron/main.cjs"), join(app, "electron/main.cjs"));
cpSync(join(root, "public/icon-512.png"), join(app, "build/icon.png"));
// Ad-hoc signature so the app opens on Apple Silicon Macs (there is no paid Apple certificate).
writeFileSync(join(app, "build/adhoc-sign.cjs"), `const { execSync } = require("node:child_process");
exports.default = async (c) => { if (c.electronPlatformName !== "darwin") return;
  const p = require("node:path").join(c.appOutDir, c.packager.appInfo.productFilename + ".app");
  execSync(\`codesign --force --deep --sign - "\${p}"\`, { stdio: "inherit" }); };`);

writeFileSync(join(app, "package.json"), JSON.stringify({
  name: SLUG, productName: NAME, version: VERSION, main: "electron/main.cjs",
  description: `${NAME} - private document assistant that keeps your files on this computer`,
  author: { name: AUTHOR, email: AUTHOR_EMAIL }, homepage: CLOUD_ORIGIN || undefined, license: "UNLICENSED",
  build: {
    appId: APP_ID, productName: NAME, directories: { output: out },
    files: ["electron/**", "web/**", "package.json"], asar: true, afterPack: "build/adhoc-sign.cjs",
    mac: { target: [{ target: "dmg", arch: ["arm64", "x64"] }], identity: null, category: "public.app-category.productivity", artifactName: PREFIX + "-mac-${arch}.${ext}" },
    dmg: { writeUpdateInfo: false },
    win: { target: [{ target: "nsis", arch: ["x64"] }], artifactName: PREFIX + "-Setup.${ext}" },
    nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, createDesktopShortcut: true, differentialPackage: false },
    linux: { target: [{ target: "AppImage", arch: ["x64"] }, { target: "deb", arch: ["x64"] }], category: "Office", maintainer: `${AUTHOR} <${AUTHOR_EMAIL}>` },
    appImage: { artifactName: PREFIX + "-linux-x86_64.${ext}" },
    deb: { artifactName: SLUG + "_${version}_amd64.${ext}" },
    publish: null,
  },
}, null, 2));

step("4/4 Creating the installers (first run downloads ~150 MB of tools)");
run(`npm install --no-audit --no-fund --save-dev electron@${ELECTRON} electron-builder@${BUILDER}`, app);
rmSync(out, { recursive: true, force: true });
run(`npx electron-builder ${targets.map((t) => `--${t}`).join(" ")} --publish never`, app, { CSC_IDENTITY_AUTO_DISCOVERY: "false" });

const files = readdirSync(out).filter((f) => /\.(exe|dmg|AppImage|deb)$/.test(f));
console.log(`\nDone. Your installers are in ${out}:\n${files.map((f) => `  - ${f}`).join("\n")}\n`);
