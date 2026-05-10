# Install on Another Machine

Use this guide for any machine that has Adobe Premiere Pro installed.

## Requirements

- Adobe Premiere Pro.
- Node.js 20 or newer.
- The release zip: `release/premiere-mcp-automation.zip`.

## 1. Unzip the Release

Copy `premiere-mcp-automation.zip` to the target machine and unzip it.

You should have a folder named:

```text
premiere-mcp-automation
```

## 2. Install Bridge Dependencies

Open Terminal and run:

```bash
cd premiere-mcp-automation/mcp-server
npm install
npm run build
```

## 3. Install the Premiere Panel

From the unzipped `premiere-mcp-automation` folder:

```bash
node scripts/install-cep-extension.mjs
```

On macOS, this installs the panel to:

```text
~/Library/Application Support/Adobe/CEP/extensions/com.sanket.premiere-mcp-automation
```

The installer also enables CEP debug mode for local unsigned extension loading.

## 4. Restart Premiere

Quit and reopen Adobe Premiere Pro.

Then open:

```text
Window > Extensions > Premiere MCP Automation
```

## 5. Start the MCP Bridge

In Terminal:

```bash
cd premiere-mcp-automation/mcp-server
npm start
```

The bridge listens on:

```text
http://127.0.0.1:48731
```

## 6. Verify the Install

1. Open a Premiere project with an active sequence.
2. Open `Window > Extensions > Premiere MCP Automation`.
3. Confirm the panel shows `Online`.
4. Click `Probe Premiere`.
5. Click `Create Test Marker`.
6. Confirm a marker appears at the start of the active sequence.

If the marker appears, the system is installed and the path is working:

```text
MCP bridge -> CEP panel -> ExtendScript -> Premiere timeline
```

## Notes for Customer Installs

This development install is suitable for controlled demos and pilots.

For non-technical customer distribution, package and sign the panel as a ZXP or create a native installer so customers do not need Terminal commands.

