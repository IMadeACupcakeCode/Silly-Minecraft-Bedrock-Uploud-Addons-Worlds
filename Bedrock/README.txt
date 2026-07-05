
 Minecraft Bedrock Addon/McWorld Installer
================================

A simple, practical tool for installing Minecraft Bedrock add-ons and worlds on Windows.
It is designed to be friendly for casual use, but it also has a fairly solid technical flow under the hood.

What this project does
----------------------

This script helps you install:

- .mcaddon files
- .mcpack files
- .mcworld files

It uses native Windows dialogs so you can pick files and folders without typing paths manually in the terminal.

Main features
-------------

- Installs behavior/resource packs into the Minecraft Bedrock development folders
- Installs full worlds into the worlds folder used by Minecraft
- Tries to detect the Minecraft data directory automatically
- Falls back to manual folder selection if automatic detection fails
- Works with both older and newer Minecraft installation layouts

Supported inputs
----------------

- .mcaddon: addon package containing one or more packs
- .mcpack: pack archive that is extracted and processed internally
- .mcworld: full world archive that is copied into the worlds directory

How it works
------------

The main script, install-mcaddon-gui.js, performs the following steps:

1. Opens a Windows file picker so you can choose the addon/world file.
2. Detects the Minecraft Bedrock data folder automatically.
3. If it cannot find it, it asks you to choose the installation folder or the data folder manually.
4. For add-ons and packs, it extracts the archive and looks for manifest.json files.
5. It installs the discovered packs into the correct development folders.
6. For worlds, it extracts the archive and places the world into the Minecraft worlds folder.

Requirements
------------

- Windows operating system
- Node.js installed
- npm installed
- The adm-zip dependency

Install dependencies:

npm install

Run the tool:

node install-mcaddon-gui.js

Or simply double-click the batch file:

Install Addon.bat

Project files
------------

- install-mcaddon-gui.js: the main installer logic
- Install Addon.bat: a simple Windows launcher for the script
- package.json: dependency list for the project

Configuration notes
-------------------

If your setup is different from the default, you can adjust the configuration near the top of install-mcaddon-gui.js.
This includes things like:

- the default folder shown when picking a file
- the default Minecraft installation path
- folder names used to detect the data folder
- known package folder names for older UWP installs

Technical details
-----------------

Under the hood, the script:

- uses PowerShell to create native Windows dialogs
- reads and extracts ZIP archives with adm-zip
- recursively searches the filesystem for likely Minecraft data locations
- validates candidate folders by checking for expected Minecraft pack/world folders
- copies files into the correct destination structure

Troubleshooting
---------------

If the script does not find the Minecraft data folder automatically:

- choose the Minecraft installation directory manually
- or select the data folder directly if you know where it is
- common locations include folders such as com.mojang, Minecraft for Windows, or Minecraft Launcher

If nothing gets installed:

- make sure the archive really contains a valid manifest.json for packs
- confirm that the file is a supported format (.mcaddon, .mcpack, or .mcworld)
- check whether the Minecraft folder structure is still intact on your system

Why this exists
---------------

This tool is meant to make the add-on installation process feel more natural on Windows.
Instead of manually copying files around, it gives you a visual, guided flow that is fast and easy to use.

In short: it is a small utility with a straightforward purpose, but it is also a clean example of combining Node.js, Windows automation, and Minecraft Bedrock file handling.