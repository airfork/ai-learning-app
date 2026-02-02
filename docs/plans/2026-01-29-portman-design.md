# portman — Interactive Port/Process Manager

## Overview

Single-file Python TUI script (`~/scripts/portman`) for viewing and killing processes by port. Uses `uv run --script` for dependency management.

## Tech Stack

- Python 3.11+ with `uv` inline script metadata
- `textual` for TUI
- `psutil` for process/port enumeration

## Modes

### Interactive (no args)

Table-based TUI with two sections:
- **User Processes** — owned by current user AND port >= 1024
- **System** — owned by root/system user OR port < 1024

Columns: PORT, PID, USER, PROCESS, COMMAND

### Direct kill (`portman <port>`)

Kills process on the given port, prints result, exits. Exit code 0 on success, 1 if nothing found.

## Keybinds

| Key | Action |
|-----|--------|
| j/k or arrows | Navigate rows |
| D (shift+d) | Kill highlighted process |
| r | Manual refresh |
| q | Quit |
| ? | Help popup |

## Behavior

- Auto-refresh every 3 seconds + manual refresh with `r`
- Kill confirmation required for system processes only
- User process kills are immediate
- Keybinds always visible in footer bar
- Permission errors shown as flash message in header
