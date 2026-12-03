#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const COMMAND_NAMES = ["showme", "show-me"];
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cliEntry = path.join(repoRoot, "server", "dist", "cli.js");
const uninstall = process.argv.includes("--uninstall") || process.argv.includes("-u");

function getPathEntries() {
  const raw = process.env.PATH || process.env.Path || "";
  return raw
    .split(path.delimiter)
    .map((p) => p.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
}

function normalizeForCompare(p) {
  const resolved = path.resolve(p).replace(/[\\/]+$/, "");
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function isInPath(dir) {
  const target = normalizeForCompare(dir);
  return getPathEntries().some((entry) => normalizeForCompare(entry) === target);
}

function canWriteDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function resolveInstallDir() {
  if (process.platform === "win32") {
    const appDataNpm = process.env.APPDATA ? path.join(process.env.APPDATA, "npm") : null;
    const localBin = process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "ShowMe", "bin")
      : path.join(os.homedir(), ".showme", "bin");

    if (appDataNpm && isInPath(appDataNpm) && canWriteDir(appDataNpm)) {
      return { dir: appDataNpm, inPath: true };
    }

    // Check any other user-writable PATH directory under the user's home directory
    const homeNorm = normalizeForCompare(os.homedir());
    for (const entry of getPathEntries()) {
      if (
        normalizeForCompare(entry).startsWith(homeNorm) &&
        !entry.toLowerCase().includes("\\.nodejs") &&
        canWriteDir(entry)
      ) {
        return { dir: entry, inPath: true };
      }
    }

    canWriteDir(localBin);
    return { dir: localBin, inPath: isInPath(localBin) };
  }

  const preferred = [
    path.join(os.homedir(), ".local", "bin"),
    path.join(os.homedir(), "bin"),
    "/usr/local/bin",
  ];
  for (const dir of preferred) {
    if (isInPath(dir) && canWriteDir(dir)) {
      return { dir, inPath: true };
    }
  }
  const fallback = path.join(os.homedir(), ".local", "bin");
  canWriteDir(fallback);
  return { dir: fallback, inPath: isInPath(fallback) };
}

function installWindowsShims(binDir) {
  const posixEntry = cliEntry.replace(/\\/g, "/");
  for (const name of COMMAND_NAMES) {
    // CMD shim
    const cmdPath = path.join(binDir, `${name}.cmd`);
    const cmdBody = `@echo off\r\nnode "${cliEntry}" %*\r\n`;
    fs.writeFileSync(cmdPath, cmdBody, "utf8");

    // PowerShell shim
    const ps1Path = path.join(binDir, `${name}.ps1`);
    const ps1Body = `#!/usr/bin/env pwsh\r\n& node "${cliEntry}" @args\r\nexit $LASTEXITCODE\r\n`;
    fs.writeFileSync(ps1Path, ps1Body, "utf8");

    // POSIX shim (Git Bash / MSYS2)
    const shPath = path.join(binDir, name);
    const shBody = `#!/usr/bin/env sh\nexec node "${posixEntry}" "$@"\n`;
    fs.writeFileSync(shPath, shBody, "utf8");
  }
}

function uninstallWindowsShims(binDir) {
  const removed = [];
  for (const name of COMMAND_NAMES) {
    for (const ext of [".cmd", ".ps1", ""]) {
      const target = path.join(binDir, `${name}${ext}`);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
        removed.push(target);
      }
    }
  }
  return removed;
}

function installPosixSymlinks(binDir) {
  fs.chmodSync(cliEntry, 0o755);
  for (const name of COMMAND_NAMES) {
    const linkPath = path.join(binDir, name);
    try {
      fs.lstatSync(linkPath);
      fs.unlinkSync(linkPath);
    } catch {
      // Does not exist yet
    }
    fs.symlinkSync(cliEntry, linkPath);
  }
}

function uninstallPosixSymlinks(binDir) {
  const removed = [];
  for (const name of COMMAND_NAMES) {
    const linkPath = path.join(binDir, name);
    try {
      fs.lstatSync(linkPath);
      fs.unlinkSync(linkPath);
      removed.push(linkPath);
    } catch {
      // Already absent
    }
  }
  return removed;
}

const { dir: binDir, inPath } = resolveInstallDir();

if (uninstall) {
  const removed =
    process.platform === "win32"
      ? uninstallWindowsShims(binDir)
      : uninstallPosixSymlinks(binDir);
  if (removed.length > 0) {
    console.log(`Removed ShowMe CLI commands from ${binDir}:`);
    for (const file of removed) console.log(`  - ${file}`);
  } else {
    console.log(`No ShowMe CLI commands found in ${binDir}.`);
  }
  process.exit(0);
}

if (!fs.existsSync(cliEntry)) {
  console.error(`Built CLI not found at ${cliEntry}. Run \`npm run build\` first.`);
  process.exit(1);
}

if (process.platform === "win32") {
  installWindowsShims(binDir);
} else {
  installPosixSymlinks(binDir);
}

console.log(`Registered commands (${COMMAND_NAMES.join(", ")}) in: ${binDir}`);
console.log(`Target: ${cliEntry}`);

if (!inPath) {
  console.log("");
  console.log(`Note: ${binDir} is not currently on your PATH. Add it once to use \`showme\` anywhere:`);
  if (process.platform === "win32") {
    console.log(`  setx PATH "%PATH%;${binDir}"`);
  } else {
    console.log(`  export PATH="${binDir}:$PATH"`);
  }
} else {
  console.log('You can now run `showme <pr-url | https-url | path | "topic">` from any directory.');
}
