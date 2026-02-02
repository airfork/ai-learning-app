# Running Page Redesign & Terminal Persistence

## Overview

Rework the Running page and terminal/process management to persist terminal output across app restarts, show running jobs with port info, maintain run history, and add an expandable terminal panel to the LessonViewer.

## Data Layer

### Port Registry

Add an `assigned_port` column to the `projects` table. On project creation, assign a port from the range 10000-19999 by querying existing assignments and picking an unused one. The port is permanent for the lifetime of the project.

### Run History Table

Replace `process_registry` with a new `process_runs` table:

```sql
process_runs (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  command TEXT,
  cwd TEXT,
  pid INTEGER,
  port INTEGER,
  status TEXT,        -- running | stopped | crashed
  started_at TEXT,
  stopped_at TEXT,
  exit_code INTEGER,
  log_file TEXT,      -- relative path within logs dir
  created_at TEXT
)
```

### Log Files

Stored at `<userData>/logs/<projectId>/<runId>.log`. Raw terminal output including ANSI escape codes, written as a stream during execution. On process spawn, open a write stream and tee all stdout/stderr into it alongside the existing IPC broadcast.

### Cleanup Rules

- **3-run cap**: On new run completion, if a project has more than 3 stopped/crashed runs, delete the oldest runs and their log files.
- **30-day expiry**: On app startup, delete any runs older than 30 days and their log files.
- **Project deletion**: Foreign key cascade deletes DB rows. A post-delete hook removes the `<userData>/logs/<projectId>/` directory.
- **Orphan sweep**: On startup, scan the logs directory for project folders with no matching project in the DB and delete them.

## Process Manager Changes

### Port Injection

On `process:start`, look up the project's assigned port. Based on the command, append the appropriate flag:

- **Vite / Next.js**: `--port <port>`
- **Express / Node scripts**: `PORT=<port>` environment variable
- **Generic fallback**: Set `PORT` env var (most frameworks respect this)

Port injection is a no-op for commands where it doesn't apply (e.g., plain scripts with no server).

### Log File Streaming

On spawn, open a `fs.createWriteStream` to the log file path. Pipe both stdout and stderr into it. The existing IPC broadcast continues unchanged — the log file is a parallel write.

### Process Exit

On exit: close the write stream, update the DB row with `stopped_at`, `exit_code`, and `status`. Run the 3-run cap cleanup check for that project.

### App Startup

Same as current: check PIDs, reattach or mark crashed. Additionally:

- For reattached processes, reopen the log file in append mode.
- For crashed processes, close their log streams.
- Run the 30-day sweep and orphan log cleanup.

### Reading Historical Logs

New IPC handler `process:getRunLog(runId)` reads the log file from disk and returns its contents. The renderer feeds this into xterm.js for ANSI rendering.

## Running Page Redesign

### Project List View (`/running`)

A flat list of projects sorted with actively running ones at the top, then by most recent run time. Each row shows:

- Project name
- Status badge: Running / Stopped / Never Run
- Port number (if assigned and applicable)
- Last run timestamp (relative, e.g., "2 hours ago")
- Running duration (if active, live-updating)

Projects with no run history appear if they have a run command configured. A filter bar at the top with chips ("Running", "All") for narrowing down.

### Project Runs View (`/running/:projectId`)

**Top section**: If the project is currently running, show the terminal output inline (live via IPC stream). A stop button in the header. If not running, a "Run" button to start it.

**Below**: A "Past Runs" list showing the last ~3 runs:

- Start time
- Duration
- Exit code / status
- Click to expand and load historical terminal output from the log file, rendered in xterm.js

Back navigation returns to the project list.

## LessonViewer Terminal Panel

### Layout

A bottom panel in the LessonViewer, separated by a draggable horizontal resize handle. Same pattern as VSCode's integrated terminal.

### Toggle Control

A tab/chip anchored at the bottom of the lesson area: "Terminal" with a status dot (green when running, grey when stopped, hidden when never run). Clicking it toggles expand/collapse. When collapsed, only the chip is visible.

### Resize Behavior

The drag handle allows resizing from ~100px to 80% of the viewer height. Default height on first expand is 40% of the viewer.

### Persisted State

Stored in localStorage keyed by project ID:

- **Panel open/closed state** — Restored on navigation back to the project.
- **Panel height** — Restored when expanding.

The only automatic override: if the panel is collapsed and the user hits Run, it auto-expands. Otherwise the panel respects whatever state the user left it in.

### Terminal Content

Uses the same TerminalView component as the Running page. When the process is active, shows live output via IPC. When stopped, shows the last run's output loaded from the log file. Navigating away and back preserves the output.

### Relationship to Running Page

The terminal panel and the Running page are views into the same underlying data. Starting/stopping from either place affects the other. The log file is the single source of truth for output.

## Generation Service Integration

### Port in Run Commands

The generated `run_command` for a project should include the port flag where applicable. For example, a Vite project: `npm run dev -- --port 10234`. The port injection at the process manager level serves as a safety net.

### Port in Lessons

Generation prompts receive the assigned port as context. Lesson content references the actual port: "Your app is running at `http://localhost:10234`".

### Lesson Callout

The agent includes a note: "Note: This app runs on port 10234 instead of the default 5173 to avoid conflicts with other projects."

The port must be assigned at project creation time (before generation starts) and passed into the generation prompts.

## Migration

1. Create the `process_runs` table.
2. Copy existing rows from `process_registry` (without log files — they never existed).
3. Drop `process_registry`.
4. Add `assigned_port` column to `projects` table.
5. Assign ports to all existing projects that have a run command, scanning 10000-19999 sequentially.
6. Ensure `<userData>/logs/` directory exists. Subdirectories created lazily on first run.
