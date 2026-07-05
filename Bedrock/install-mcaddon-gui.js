const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");
const AdmZip = require("adm-zip");

/* ====================== CONFIGURATION ======================
   Edit this if your setup changes (for example, reinstalling on a
   different drive, switching Windows accounts, or using a launcher
   with a different name, etc.). The rest of the script does not need
   to be changed.
*/
const CONFIG = {
  // Initial folder suggested when choosing a .mcaddon file
  initialAddonDir: path.join(os.homedir(), "Downloads"),

  // Initial folder suggested when choosing the Minecraft installation
  initialMinecraftDir: "I:\\XboxGames\\Minecraft for Windows",

  // Folder names that indicate where Minecraft data may be located
  // (the script searches for these folders in any order/combination)
  dataFolderKeywords: [
    "com.mojang",
    "minecraft for windows",
    "minecraft launcher",
  ],

  // Subfolder names that confirm "I found the right folder"
  dataRootMarkers: [
    "development_behavior_packs",
    "development_resource_packs",
    "behavior_packs",
    "resource_packs",
    "minecraftworlds",
  ],

  // Minecraft Bedrock UWP package names (older format, still useful as fallback)
  possiblePackageDirs: [
    "Microsoft.MinecraftUWP_8wekyb3d8bbwe",
    "Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe",
  ],
};
/* ============================================================= */

const username = os.userInfo().username;
const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
const roamingAppData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");

// ------------------- PowerShell helpers (native windows dialogs) -------------------

function runPowerShell(script) {
  const tempPs1 = path.join(os.tmpdir(), `mcaddon-ui-${Date.now()}-${Math.random().toString(36).slice(2)}.ps1`);
  fs.writeFileSync(tempPs1, script, "utf8");
  try {
    const output = execFileSync(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", tempPs1],
      { encoding: "utf8" }
    );
    return output.trim();
  } finally {
    fs.unlinkSync(tempPs1);
  }
}

function pickFile(title, initialDir) {
  const safeInitialDir = fs.existsSync(initialDir) ? initialDir : os.homedir();
  const script = `
Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.OpenFileDialog
$dialog.InitialDirectory = "${safeInitialDir.replace(/\\/g, "\\\\")}"
$dialog.Filter = "Minecraft files (*.mcaddon;*.mcpack;*.mcworld)|*.mcaddon;*.mcpack;*.mcworld|All files (*.*)|*.*"
$dialog.Title = "${title}"
$result = $dialog.ShowDialog()
if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
    Write-Output $dialog.FileName
}
`;
  const out = runPowerShell(script);
  return out || null;
}

function pickFolder(title, initialDir) {
  const safeInitialDir = fs.existsSync(initialDir) ? initialDir : os.homedir();
  const script = `
Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.Description = "${title}"
$dialog.SelectedPath = "${safeInitialDir.replace(/\\/g, "\\\\")}"
$result = $dialog.ShowDialog()
if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
    Write-Output $dialog.SelectedPath
}
`;
  const out = runPowerShell(script);
  return out || null;
}

function showMessage(message, title, isError = false) {
  const icon = isError ? "Error" : "Information";
  const script = `
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.MessageBox]::Show("${message.replace(/"/g, "'")}", "${title}", [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::${icon})
`;
  runPowerShell(script);
}

// ------------------------- Locating Minecraft data -------------------------

function isValidDataRoot(dir) {
  try {
    const entries = fs.readdirSync(dir).map((e) => e.toLowerCase());
    return CONFIG.dataRootMarkers.some((marker) => entries.includes(marker));
  } catch (e) {
    return false;
  }
}

// Recursively search for folders whose names match one of the keywords
// (com.mojang / minecraft for windows / minecraft launcher), and validate
// whether any of them (or a subfolder inside one) is already the correct data folder.
function searchForDataRoot(root, maxDepth = 8) {
  if (!root || !fs.existsSync(root)) return null;

  const candidates = [];
  const stack = [{ dir: root, depth: 0 }];

  while (stack.length) {
    const { dir, depth } = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const fullPath = path.join(dir, entry.name);
      const lname = entry.name.toLowerCase();

      if (CONFIG.dataFolderKeywords.includes(lname)) {
        candidates.push(fullPath);
      }
      if (depth < maxDepth) {
        stack.push({ dir: fullPath, depth: depth + 1 });
      }
    }
  }

  // 1. Is any candidate already directly a valid data folder?
  for (const c of candidates) {
    if (isValidDataRoot(c)) return c;
  }

  // 2. Look one level inside each candidate (for example, "Minecraft for Windows\com.mojang")
  for (const c of candidates) {
    let inner;
    try {
      inner = fs.readdirSync(c, { withFileTypes: true });
    } catch (e) {
      continue;
    }
    for (const entry of inner) {
      if (!entry.isDirectory()) continue;
      const innerPath = path.join(c, entry.name);
      if (entry.name.toLowerCase() === "com.mojang" || isValidDataRoot(innerPath)) {
        return innerPath;
      }
    }
  }

  // 3. Nothing validated, but return the first candidate found as a last resort
  return candidates[0] || null;
}

function tryStandardUwpLocations() {
  for (const pkg of CONFIG.possiblePackageDirs) {
    const candidate = path.join(localAppData, "Packages", pkg, "LocalState", "games", "com.mojang");
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function locateDataRoot(hintFolder) {
  // 1. Known standard locations (system drive)
  let found = tryStandardUwpLocations();
  if (found) return found;

  found = searchForDataRoot(localAppData);
  if (found) return found;

  found = searchForDataRoot(roamingAppData);
  if (found) return found;

  // 2. If the user indicated a folder (game installation or similar)
  if (hintFolder) {
    if (isValidDataRoot(hintFolder) || path.basename(hintFolder).toLowerCase() === "com.mojang") {
      return hintFolder;
    }

    found = searchForDataRoot(hintFolder);
    if (found) return found;

    // Try the mirrored structure on the same drive as the installation
    // (for example, "I:\Users\user\AppData\..." when the game was moved to another drive)
    const driveRoot = path.parse(path.resolve(hintFolder)).root;
    found = searchForDataRoot(path.join(driveRoot, "Users", username, "AppData"));
    if (found) return found;
  }

  return null;
}

// ------------------------- Extraction and copy -------------------------

function extractZip(zipPath, destDir) {
  const zip = new AdmZip(zipPath);
  zip.extractAllTo(destDir, true);
}

function findManifests(dir, found = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      findManifests(fullPath, found);
    } else if (entry.name.toLowerCase() === "manifest.json") {
      found.push(fullPath);
    } else if (entry.name.toLowerCase().endsWith(".mcpack")) {
      const extractTo = fullPath.replace(/\.mcpack$/i, "");
      fs.mkdirSync(extractTo, { recursive: true });
      extractZip(fullPath, extractTo);
      findManifests(extractTo, found);
    }
  }
  return found;
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function sanitizeName(name) {
  return name.replace(/[<>:"/\\|?*]/g, "_").trim();
}

function uniqueTargetDir(baseDir, desiredName) {
  let candidate = path.join(baseDir, desiredName);
  let counter = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(baseDir, `${desiredName}_${counter}`);
    counter++;
  }
  return candidate;
}

function installMcworld(worldZipPath, dataRoot) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcworld-"));
  extractZip(worldZipPath, tempDir);

  // World name: try to read "levelname.txt" (plain text), otherwise use the file name
  let worldName = path.basename(worldZipPath, path.extname(worldZipPath));
  const levelNamePath = path.join(tempDir, "levelname.txt");
  if (fs.existsSync(levelNamePath)) {
    try {
      const content = fs.readFileSync(levelNamePath, "utf8").trim();
      if (content) worldName = content;
    } catch (e) {
      // keep the file name as fallback
    }
  }
  worldName = sanitizeName(worldName) || "Imported world";

  const worldsBase = path.join(dataRoot, "minecraftWorlds");
  const targetDir = uniqueTargetDir(worldsBase, worldName);

  copyDirRecursive(tempDir, targetDir);

  return { worldName: path.basename(targetDir), targetDir };
}

// ------------------------------- Main -------------------------------

function main() {
  // 1. Choose the file (.mcaddon, .mcpack, or .mcworld)
  const addonPath = pickFile("Select the .mcaddon, .mcpack, or .mcworld file", CONFIG.initialAddonDir);
  if (!addonPath) {
    showMessage("No file was selected. Operation cancelled.", "Install Addon", true);
    return;
  }

  const ext = path.extname(addonPath).toLowerCase();
  if (![".mcaddon", ".mcpack", ".mcworld"].includes(ext)) {
    showMessage("Unsupported file type. Choose a .mcaddon, .mcpack, or .mcworld.", "Install Addon", true);
    return;
  }

  // 2. Try to locate the data folder automatically
  let dataRoot = locateDataRoot(null);

  // 3. If not found, ask for the Minecraft installation folder
  if (!dataRoot) {
    showMessage(
      "I could not find the Minecraft data folder automatically. In the next window, select the folder where Minecraft is installed (for example, I:\\XboxGames\\Minecraft for Windows).",
      "Install Addon"
    );
    const mcFolder = pickFolder("Select the Minecraft installation folder", CONFIG.initialMinecraftDir);
    if (mcFolder) {
      dataRoot = locateDataRoot(mcFolder);
    }
  }

  // 4. Last attempt: ask for the data folder directly
  if (!dataRoot) {
    showMessage(
      "I still could not find it. In the next window, navigate manually to the folder 'com.mojang', 'Minecraft for Windows', or 'Minecraft Launcher' that contains the data and select it.",
      "Install Addon"
    );
    const manual = pickFolder("Select the Minecraft data folder", CONFIG.initialMinecraftDir);
    if (manual && fs.existsSync(manual)) {
      dataRoot = isValidDataRoot(manual) ? manual : searchForDataRoot(manual);
      if (!dataRoot) dataRoot = manual; // last resort, even if not validated
    }
  }

  if (!dataRoot) {
    showMessage(
      "Could not locate the Minecraft data folder. Installation cancelled.",
      "Install Addon",
      true
    );
    return;
  }

  // 5a. Separate flow for .mcworld (full world, not a pack)
  if (ext === ".mcworld") {
    try {
      const { worldName, targetDir } = installMcworld(addonPath, dataRoot);
      showMessage(
        `World installed successfully!\n\n${worldName}\n\nFolder: ${targetDir}\n\nOpen Minecraft and the world will appear in the "Play" list.`,
        "Install Addon"
      );
    } catch (err) {
      showMessage(`Error installing the world: ${err.message}`, "Install Addon", true);
    }
    return;
  }

  // 5b. Flow for .mcaddon / .mcpack (extract and install the packs)
  try {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcaddon-"));
    extractZip(addonPath, tempDir);

    const manifests = findManifests(tempDir);
    if (manifests.length === 0) {
      showMessage("No manifest.json was found inside the file. Unexpected format.", "Install Addon", true);
      return;
    }

    const installed = [];

    for (const manifestPath of manifests) {
      const packDir = path.dirname(manifestPath);
      let manifest;
      try {
        manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      } catch (e) {
        continue;
      }

      const modules = manifest.modules || [];
      const header = manifest.header || {};
      const packName = sanitizeName(header.name || path.basename(packDir));
      const uuid = header.uuid || "no-uuid";

      let isBehavior = false;
      let isResource = false;
      for (const mod of modules) {
        if (mod.type === "data" || mod.type === "script") isBehavior = true;
        if (mod.type === "resources") isResource = true;
      }

      let targetBase;
      let type;
      if (isBehavior) {
        targetBase = path.join(dataRoot, "development_behavior_packs");
        type = "Behavior Pack";
      } else if (isResource) {
        targetBase = path.join(dataRoot, "development_resource_packs");
        type = "Resource Pack";
      } else {
        continue;
      }

      const targetDir = path.join(targetBase, `${packName}_${uuid.slice(0, 8)}`);
      copyDirRecursive(packDir, targetDir);
      installed.push(`${packName} (${type})`);
    }

    if (installed.length === 0) {
      showMessage("The file was extracted, but no valid pack was identified.", "Install Addon", true);
      return;
    }

    showMessage(
      `Installed successfully in:\n${dataRoot}\n\n${installed.join("\n")}\n\nOpen Minecraft and enable the packs in "Create New World" -> Resource Packs / Behavior Packs (or in Global Resources).`,
      "Install Addon"
    );
  } catch (err) {
    showMessage(`Error during installation: ${err.message}`, "Install Addon", true);
  }
}

main();