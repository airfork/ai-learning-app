# Running Page Redesign Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Rework the Running page with persistent terminal output, port management, run history, and an expandable terminal panel in LessonViewer.

**Architecture:** Replace `process_registry` with `process_runs` table. Stream terminal output to log files on disk. Add port registry to projects. Redesign Running page as project list → project runs drill-down. Add collapsible terminal panel to LessonViewer with draggable resize.

**Tech Stack:** SQLite (better-sqlite3), Electron IPC, React, xterm.js, Tailwind CSS, shadcn/ui, react-router-dom

---

## Task 1: Database Migration — Add `assigned_port` to Projects

**Files:**
- Modify: `electron/database/schema.sql:2-36`
- Modify: `electron/database/repositories/projects.ts:7-32` (Project interface), `104-136` (createProject)
- Modify: `src/types/database.ts:1-26` (Project interface)

**Step 1: Add `assigned_port` column to schema**

In `electron/database/schema.sql`, add after line 13 (`run_command TEXT,`):

```sql
  assigned_port INTEGER,
```

**Step 2: Add migration in `electron/database/db.ts`**

After schema execution in `initializeDatabase()`, add migration logic:

```typescript
// Migrate: add assigned_port to projects if missing
const hasAssignedPort = db.prepare(
  "SELECT COUNT(*) as cnt FROM pragma_table_info('projects') WHERE name='assigned_port'"
).get() as { cnt: number }
if (hasAssignedPort.cnt === 0) {
  db.exec('ALTER TABLE projects ADD COLUMN assigned_port INTEGER')
}
```

**Step 3: Update TypeScript types**

In `src/types/database.ts`, add to Project interface after `runCommand`:

```typescript
assignedPort: number | null
```

In `electron/database/repositories/projects.ts`, add `assignedPort` to the `Project` interface and update `rowToProject` mapping:

```typescript
assignedPort: row.assigned_port ?? null,
```

Add to the field mapping in `updateProject` (around line 145):

```typescript
assignedPort: 'assigned_port',
```

**Step 4: Add port assignment helper to projects repository**

In `electron/database/repositories/projects.ts`, add:

```typescript
export function assignPort(projectId: string): number {
  const db = getDatabase()
  const usedPorts = db.prepare(
    'SELECT assigned_port FROM projects WHERE assigned_port IS NOT NULL'
  ).all() as { assigned_port: number }[]
  const usedSet = new Set(usedPorts.map(r => r.assigned_port))

  let port = 10000
  while (usedSet.has(port) && port < 20000) {
    port++
  }

  const now = new Date().toISOString()
  db.prepare('UPDATE projects SET assigned_port = ?, updated_at = ? WHERE id = ?')
    .run(port, now, projectId)
  return port
}

export function getAssignedPort(projectId: string): number | null {
  const db = getDatabase()
  const row = db.prepare('SELECT assigned_port FROM projects WHERE id = ?').get(projectId) as { assigned_port: number | null } | undefined
  return row?.assigned_port ?? null
}
```

**Step 5: Assign ports to existing projects on migration**

In `electron/database/db.ts` `initializeDatabase()`, after the column migration:

```typescript
// Assign ports to existing projects that have a run_command but no assigned_port
const projectsNeedingPorts = db.prepare(
  "SELECT id FROM projects WHERE run_command IS NOT NULL AND assigned_port IS NULL"
).all() as { id: string }[]
for (const proj of projectsNeedingPorts) {
  const { assignPort } = require('./repositories/projects')
  assignPort(proj.id)
}
```

**Step 6: Commit**

```bash
git add electron/database/schema.sql electron/database/db.ts electron/database/repositories/projects.ts src/types/database.ts
git commit -m "feat: add assigned_port column to projects with migration"
```

---

## Task 2: Database Migration — Replace `process_registry` with `process_runs`

**Files:**
- Modify: `electron/database/schema.sql:55-71`
- Modify: `electron/database/repositories/processes.ts` (full rewrite)
- Modify: `src/types/electron.d.ts` (ProcessRecord type)
- Modify: `src/types/database.ts` (ProcessEntry type)

**Step 1: Replace `process_registry` table in schema**

In `electron/database/schema.sql`, replace lines 55-71 with:

```sql
-- Process runs table (replaces process_registry)
CREATE TABLE IF NOT EXISTS process_runs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  pid INTEGER,
  command TEXT NOT NULL,
  cwd TEXT NOT NULL,
  port INTEGER,
  status TEXT NOT NULL DEFAULT 'running',
  started_at TEXT,
  stopped_at TEXT,
  exit_code INTEGER,
  log_file TEXT,

  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);
```

Update the index at line 130:

```sql
CREATE INDEX IF NOT EXISTS idx_process_runs_status ON process_runs(status);
CREATE INDEX IF NOT EXISTS idx_process_runs_project ON process_runs(project_id, started_at);
```

**Step 2: Add migration in `electron/database/db.ts`**

After schema execution, add:

```typescript
// Migrate: rename process_registry to process_runs
const hasProcessRegistry = db.prepare(
  "SELECT COUNT(*) as cnt FROM sqlite_master WHERE type='table' AND name='process_registry'"
).get() as { cnt: number }
if (hasProcessRegistry.cnt > 0) {
  // Check if process_runs already exists
  const hasProcessRuns = db.prepare(
    "SELECT COUNT(*) as cnt FROM sqlite_master WHERE type='table' AND name='process_runs'"
  ).get() as { cnt: number }
  if (hasProcessRuns.cnt === 0) {
    // Create process_runs and copy data
    db.exec(`
      CREATE TABLE process_runs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        pid INTEGER,
        command TEXT NOT NULL,
        cwd TEXT NOT NULL,
        port INTEGER,
        status TEXT NOT NULL DEFAULT 'running',
        started_at TEXT,
        stopped_at TEXT,
        exit_code INTEGER,
        log_file TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )
    `)
    db.exec(`
      INSERT INTO process_runs (id, project_id, pid, command, cwd, port, status, started_at, log_file, created_at, updated_at)
      SELECT id, project_id, pid, command, cwd, port, status, started_at, log_file, created_at, updated_at
      FROM process_registry
    `)
    db.exec('DROP TABLE process_registry')
    db.exec('CREATE INDEX IF NOT EXISTS idx_process_runs_status ON process_runs(status)')
    db.exec('CREATE INDEX IF NOT EXISTS idx_process_runs_project ON process_runs(project_id, started_at)')
  }
}
```

**Step 3: Rewrite `electron/database/repositories/processes.ts`**

Update all SQL queries to reference `process_runs` instead of `process_registry`. Add new fields and methods:

```typescript
export interface ProcessRow {
  id: string
  project_id: string
  pid: number | null
  command: string
  cwd: string
  port: number | null
  status: 'running' | 'stopped' | 'crashed'
  started_at: string | null
  stopped_at: string | null
  exit_code: number | null
  log_file: string | null
  created_at: string
  updated_at: string
}

export interface ProcessRecord {
  id: string
  projectId: string
  pid: number | null
  command: string
  cwd: string
  port: number | null
  status: 'running' | 'stopped' | 'crashed'
  startedAt: string | null
  stoppedAt: string | null
  exitCode: number | null
  logFile: string | null
  createdAt: string
  updatedAt: string
}
```

Update `rowToRecord` to map the new fields (`stoppedAt: row.stopped_at`, `exitCode: row.exit_code`).

Update `createProcess` to insert into `process_runs` and accept `logFile` and `port` params.

Add new methods:

```typescript
export function updateProcessStopped(id: string, status: ProcessRecord['status'], exitCode: number | null): ProcessRecord | null {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE process_runs SET status = ?, stopped_at = ?, exit_code = ?, updated_at = ? WHERE id = ?')
    .run(status, now, exitCode, now, id)
  return getProcessById(id)
}

export function getRunsByProjectId(projectId: string, limit?: number): ProcessRecord[] {
  const db = getDatabase()
  const query = limit
    ? 'SELECT * FROM process_runs WHERE project_id = ? ORDER BY started_at DESC LIMIT ?'
    : 'SELECT * FROM process_runs WHERE project_id = ? ORDER BY started_at DESC'
  const rows = (limit
    ? db.prepare(query).all(projectId, limit)
    : db.prepare(query).all(projectId)) as ProcessRow[]
  return rows.map(rowToRecord)
}

export function cleanupExcessRuns(projectId: string, keepCount: number = 3): number {
  const db = getDatabase()
  // Keep the most recent `keepCount` non-running runs, delete the rest
  const result = db.prepare(`
    DELETE FROM process_runs WHERE id IN (
      SELECT id FROM process_runs
      WHERE project_id = ? AND status != 'running'
      ORDER BY started_at DESC
      LIMIT -1 OFFSET ?
    )
  `).run(projectId, keepCount)
  return result.changes
}

export function cleanupOldRuns(daysOld: number = 30): number {
  const db = getDatabase()
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - daysOld)
  const result = db.prepare(
    "DELETE FROM process_runs WHERE status != 'running' AND created_at < ?"
  ).run(cutoff.toISOString())
  return result.changes
}
```

**Step 4: Update `src/types/electron.d.ts` ProcessRecord type**

Add the new fields:

```typescript
interface ProcessRecord {
  id: string
  projectId: string
  pid: number | null
  command: string
  cwd: string
  port: number | null
  status: 'running' | 'stopped' | 'crashed'
  startedAt: string | null
  stoppedAt: string | null
  exitCode: number | null
  logFile: string | null
  createdAt: string
  updatedAt: string
}
```

Update `ProcessEntry` in `src/types/database.ts` similarly.

**Step 5: Commit**

```bash
git add electron/database/schema.sql electron/database/db.ts electron/database/repositories/processes.ts src/types/electron.d.ts src/types/database.ts
git commit -m "feat: replace process_registry with process_runs table"
```

---

## Task 3: Log File Streaming

**Files:**
- Modify: `electron/ipc/process-handlers.ts:12-40` (process:start handler)
- Modify: `electron/ipc/process-handlers.ts:87-123` (output/exit event handlers)
- Modify: `electron/services/process-manager.ts` (add log file path to ProcessInfo)
- Modify: `electron/preload.ts` (add getRunLog IPC)
- Modify: `src/types/electron.d.ts` (add getRunLog to ElectronAPI)

**Step 1: Create log directory helper**

In `electron/ipc/process-handlers.ts`, add near the top:

```typescript
import { app } from 'electron'

const LOG_DIR = path.join(app.getPath('userData'), 'logs')

function ensureLogDir(projectId: string): string {
  const dir = path.join(LOG_DIR, projectId)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}
```

**Step 2: Open write stream on process start**

In the `process:start` handler, after spawning and creating the DB record:

```typescript
// Open log file for streaming output
const logDir = ensureLogDir(projectId)
const logFile = path.join(logDir, `${record.id}.log`)
const logStream = fs.createWriteStream(logFile, { flags: 'a' })
logStreams.set(record.id, logStream)

// Update DB with log file path
processRepo.updateProcessLogFile(record.id, logFile)
```

Add a module-level map to track open log streams:

```typescript
const logStreams = new Map<string, fs.WriteStream>()
```

**Step 3: Write to log stream on output events**

In the `processManager.on('output', ...)` handler, after the existing broadcast logic:

```typescript
// Write to log file
const logStream = logStreams.get(dbId)
if (logStream) {
  logStream.write(output.data)
}
```

**Step 4: Close log stream on exit**

In the `processManager.on('exit', ...)` handler, after updating status:

```typescript
if (dbId) {
  // Update with stopped_at and exit_code
  processRepo.updateProcessStopped(dbId, code === 0 || code === null ? 'stopped' : 'crashed', code)

  // Close log stream
  const logStream = logStreams.get(dbId)
  if (logStream) {
    logStream.end()
    logStreams.delete(dbId)
  }

  // Clean up excess runs for this project
  const record = processRepo.getProcessById(dbId)
  if (record) {
    const deleted = processRepo.cleanupExcessRuns(record.projectId, 3)
    if (deleted > 0) {
      // Delete log files for cleaned up runs
      // (The DB rows are already gone, but we stored log_file paths)
      // This is handled by the cleanup function below
    }
  }
}
```

**Step 5: Add `process:getRunLog` IPC handler**

In `registerProcessHandlers()`:

```typescript
ipcMain.handle('process:getRunLog', async (_, runId: string) => {
  const record = processRepo.getProcessById(runId)
  if (!record || !record.logFile) return null
  try {
    return fs.readFileSync(record.logFile, 'utf-8')
  } catch {
    return null
  }
})
```

**Step 6: Add `process:getAllByProject` IPC handler**

```typescript
ipcMain.handle('process:getAllByProject', async (_, projectId: string) => {
  return processRepo.getRunsByProjectId(projectId)
})
```

**Step 7: Add `process:getProjectsWithRuns` IPC handler**

This returns all projects that have run commands, with their latest run info:

```typescript
ipcMain.handle('process:getProjectsWithRuns', async () => {
  const projects = projectsRepo.getAllProjects()
  const result = projects
    .filter(p => p.runCommand)
    .map(p => {
      const runs = processRepo.getRunsByProjectId(p.id, 1)
      const latestRun = runs[0] || null
      const activeRun = latestRun?.status === 'running' ? latestRun : null
      return {
        project: p,
        latestRun,
        activeRun,
      }
    })
  // Sort: running first, then by latest run time
  result.sort((a, b) => {
    if (a.activeRun && !b.activeRun) return -1
    if (!a.activeRun && b.activeRun) return 1
    const aTime = a.latestRun?.startedAt || a.project.createdAt
    const bTime = b.latestRun?.startedAt || b.project.createdAt
    return bTime.localeCompare(aTime)
  })
  return result
})
```

**Step 8: Add to preload.ts**

```typescript
getRunLog: (runId: string) => ipcRenderer.invoke('process:getRunLog', runId),
getAllProcessesByProject: (projectId: string) => ipcRenderer.invoke('process:getAllByProject', projectId),
getProjectsWithRuns: () => ipcRenderer.invoke('process:getProjectsWithRuns'),
```

**Step 9: Update `src/types/electron.d.ts` ElectronAPI**

Add to the process management section:

```typescript
getRunLog(runId: string): Promise<string | null>
getAllProcessesByProject(projectId: string): Promise<ProcessRecord[]>
getProjectsWithRuns(): Promise<Array<{
  project: Project
  latestRun: ProcessRecord | null
  activeRun: ProcessRecord | null
}>>
```

**Step 10: Add `updateProcessLogFile` to repository**

In `electron/database/repositories/processes.ts`:

```typescript
export function updateProcessLogFile(id: string, logFile: string): void {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare('UPDATE process_runs SET log_file = ?, updated_at = ? WHERE id = ?').run(logFile, now, id)
}
```

**Step 11: Update cleanup functions for log files**

In `process-handlers.ts`, update `cleanupStaleProcesses`:

```typescript
// Clean up old runs (30 days) and their log files
const oldRuns = processRepo.getAllProcesses().filter(r =>
  r.status !== 'running' &&
  r.createdAt < new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
)
for (const run of oldRuns) {
  if (run.logFile) {
    try { fs.unlinkSync(run.logFile) } catch { /* ignore */ }
  }
}
processRepo.cleanupOldRuns(30)
```

**Step 12: Reattach log streams on startup**

For reattached processes, reopen the log stream:

```typescript
if (info) {
  managerToDbIdMap.set(record.id, record.id)
  // Reopen log stream for reattached process
  if (record.logFile) {
    const logStream = fs.createWriteStream(record.logFile, { flags: 'a' })
    logStreams.set(record.id, logStream)
  }
  reattached++
}
```

**Step 13: Commit**

```bash
git add electron/ipc/process-handlers.ts electron/services/process-manager.ts electron/database/repositories/processes.ts electron/preload.ts src/types/electron.d.ts
git commit -m "feat: stream terminal output to log files with history retention"
```

---

## Task 4: Port Injection at Process Start

**Files:**
- Modify: `electron/ipc/process-handlers.ts:12-40` (process:start handler)

**Step 1: Add port injection logic**

In the `process:start` handler, after the auto-install logic and before `processManager.spawn()`:

```typescript
// Look up assigned port for this project
const projectPort = projectsRepo.getAssignedPort(projectId)

// Inject port into command if applicable
let portEnv: Record<string, string> = {}
if (projectPort) {
  // Append port flag for known frameworks
  if (/\b(vite|next)\b/.test(actualCommand)) {
    actualCommand = `${actualCommand} --port ${projectPort}`
  } else {
    // Set PORT env var as fallback
    portEnv = { PORT: String(projectPort) }
  }
}
```

**Step 2: Pass port env to process manager**

Modify `processManager.spawn()` to accept optional env vars. In `electron/services/process-manager.ts`, update the spawn method signature:

```typescript
spawn(projectId: string, command: string, cwd: string, extraEnv?: Record<string, string>): ProcessInfo
```

And merge `extraEnv` into the spawn options:

```typescript
const child = spawn(command, [], {
  cwd,
  shell: true,
  detached: true,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, FORCE_COLOR: '1', ...extraEnv }
})
```

**Step 3: Pass port env from handler**

```typescript
const info = processManager.spawn(projectId, actualCommand, cwd, portEnv)
```

**Step 4: Store port on the process run record**

```typescript
const record = processRepo.createProcess({
  projectId,
  pid: info.pid,
  command,
  cwd,
  port: projectPort ?? undefined
})
```

**Step 5: Commit**

```bash
git add electron/ipc/process-handlers.ts electron/services/process-manager.ts
git commit -m "feat: inject assigned port into process run commands"
```

---

## Task 5: Port Assignment in Generation Service

**Files:**
- Modify: `electron/services/generation-service.ts:154-185` (createNewProject)
- Modify: `electron/services/generation-service.ts:449-519` (finalizeProject)
- Modify: `electron/services/generation-service.ts:200-339` (runPlanner prompt)

**Step 1: Assign port at project creation**

In `createNewProject()`, after `projectsRepo.createProject()`:

```typescript
// Assign a port for this project
const { assignPort } = require('../database/repositories/projects')
const port = assignPort(project.id)
debug('createNewProject', 'Assigned port', { port })
```

**Step 2: Include port in planner prompt**

In `runPlanner()`, add to the planner prompt:

```
This project has been assigned port ${port} for running dev servers.
If the project includes a dev server, ensure the run command uses this port.
For example: "npm run dev -- --port ${port}" for Vite projects.
```

To get the port, look it up before building the prompt:

```typescript
const thread = threadsRepo.getThreadById(threadId)
const assignedPort = thread?.projectId
  ? projectsRepo.getAssignedPort(thread.projectId)
  : null
```

**Step 3: Include port in lesson generation prompt**

In `finalizeProject()`, update the lesson prompt to mention the port:

```typescript
const assignedPort = projectsRepo.getAssignedPort(thread.projectId)
const portNote = assignedPort
  ? `\n   - This project runs on port ${assignedPort} (to avoid conflicts with other projects)`
  : ''
```

Add `${portNote}` to the "Running the Project" section of the lesson prompt.

**Step 4: Update `finalizeProject` to include port in run command**

After detecting `runCommand` in `finalizeProject()`, adjust it to include the port:

```typescript
if (runCommand && assignedPort) {
  // Append port flag for known frameworks
  if (/\b(vite|next)\b/i.test(runCommand)) {
    runCommand = `${runCommand} -- --port ${assignedPort}`
  }
}
```

**Step 5: Commit**

```bash
git add electron/services/generation-service.ts
git commit -m "feat: assign ports during project creation and include in generation"
```

---

## Task 6: Running Page — Project List View

**Files:**
- Rewrite: `src/pages/Running.tsx`
- Modify: `src/App.tsx:23` (add nested route)

**Step 1: Add nested route**

In `src/App.tsx`, replace the running route:

```tsx
<Route path="running" element={<Running />} />
```

with:

```tsx
<Route path="running" element={<Running />}>
  <Route index element={null} />
  <Route path=":projectId" element={null} />
</Route>
```

Note: We'll handle the sub-routing within Running.tsx using `useParams` rather than separate components, to keep state management simple.

**Step 2: Rewrite Running.tsx with project list view**

```tsx
import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Terminal, Play, Square, ArrowLeft, Clock, ChevronRight } from 'lucide-react'
import type { Project } from '@/types/database'
import type { ProcessRecord } from '@/types/electron'
import TerminalView from '@/components/TerminalView'

interface ProjectWithRuns {
  project: Project
  latestRun: ProcessRecord | null
  activeRun: ProcessRecord | null
}

export default function Running() {
  const { projectId } = useParams()
  const navigate = useNavigate()

  if (projectId) {
    return <ProjectRunsView projectId={projectId} onBack={() => navigate('/running')} />
  }

  return <ProjectListView onSelect={(id) => navigate(`/running/${id}`)} />
}
```

**Step 3: Implement `ProjectListView` component**

Within `Running.tsx` (or as a separate component in the same file):

```tsx
function ProjectListView({ onSelect }: { onSelect: (id: string) => void }) {
  const [projects, setProjects] = useState<ProjectWithRuns[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | 'running'>('all')

  const loadProjects = useCallback(async () => {
    try {
      const data = await window.electronAPI.getProjectsWithRuns()
      setProjects(data)
    } catch (error) {
      console.error('Failed to load projects:', error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { loadProjects() }, [loadProjects])

  useEffect(() => {
    const cleanup = window.electronAPI.onProcessExit(() => loadProjects())
    return cleanup
  }, [loadProjects])

  const filtered = filter === 'running'
    ? projects.filter(p => p.activeRun)
    : projects

  if (loading) {
    return <div className="p-6 text-muted-foreground">Loading...</div>
  }

  return (
    <div className="flex flex-col h-full p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold">Running</h2>
        <div className="flex gap-1 p-1 bg-muted/50 rounded-lg">
          {(['all', 'running'] as const).map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                filter === f
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {f === 'all' ? 'All' : 'Running'}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Terminal className="size-5 text-primary" />
              <CardTitle>
                {filter === 'running' ? 'No Running Processes' : 'No Runnable Projects'}
              </CardTitle>
            </div>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map(({ project, latestRun, activeRun }) => (
            <button
              key={project.id}
              onClick={() => onSelect(project.id)}
              className="w-full flex items-center gap-4 p-4 rounded-lg border border-border hover:bg-muted/50 transition-colors text-left"
            >
              <Terminal className="size-5 text-muted-foreground shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium truncate">{project.name}</span>
                  {activeRun ? (
                    <Badge variant="default" className="shrink-0">Running</Badge>
                  ) : latestRun ? (
                    <Badge variant="secondary" className="shrink-0">{latestRun.status}</Badge>
                  ) : (
                    <Badge variant="outline" className="shrink-0">Never Run</Badge>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                  {activeRun?.port && <span>:{activeRun.port}</span>}
                  {latestRun?.startedAt && (
                    <span className="flex items-center gap-1">
                      <Clock className="size-3" />
                      {formatRelativeTime(latestRun.startedAt)}
                    </span>
                  )}
                  <span className="font-mono truncate">{project.runCommand}</span>
                </div>
              </div>
              <ChevronRight className="size-4 text-muted-foreground shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
```

**Step 4: Add `formatRelativeTime` helper**

At the top of the file:

```typescript
function formatRelativeTime(dateStr: string): string {
  const now = Date.now()
  const then = new Date(dateStr).getTime()
  const diffMs = now - then
  const diffMins = Math.floor(diffMs / 60000)
  if (diffMins < 1) return 'just now'
  if (diffMins < 60) return `${diffMins}m ago`
  const diffHours = Math.floor(diffMins / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  return `${diffDays}d ago`
}

function formatDuration(startedAt: string, stoppedAt?: string | null): string {
  const start = new Date(startedAt).getTime()
  const end = stoppedAt ? new Date(stoppedAt).getTime() : Date.now()
  const diffMs = end - start
  const seconds = Math.floor(diffMs / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${minutes % 60}m`
}
```

**Step 5: Commit**

```bash
git add src/pages/Running.tsx src/App.tsx
git commit -m "feat: running page project list view with status and port"
```

---

## Task 7: Running Page — Project Runs Detail View

**Files:**
- Modify: `src/pages/Running.tsx` (add ProjectRunsView component)
- Modify: `src/components/TerminalView.tsx` (add support for loading from log file)

**Step 1: Update TerminalView to accept initial content**

Add an optional `initialContent` prop to `TerminalView`:

```tsx
interface TerminalViewProps {
  processId?: string
  initialContent?: string
}
```

In the terminal initialization effect, after writing pending output, write initial content:

```typescript
if (initialContent) {
  terminal.write(initialContent)
}
```

Only subscribe to IPC events when `processId` is provided.

**Step 2: Implement `ProjectRunsView`**

In `Running.tsx`:

```tsx
function ProjectRunsView({ projectId, onBack }: { projectId: string; onBack: () => void }) {
  const [project, setProject] = useState<Project | null>(null)
  const [runs, setRuns] = useState<ProcessRecord[]>([])
  const [activeRun, setActiveRun] = useState<ProcessRecord | null>(null)
  const [selectedHistoryRunId, setSelectedHistoryRunId] = useState<string | null>(null)
  const [historyLog, setHistoryLog] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const loadData = useCallback(async () => {
    try {
      const [proj, allRuns] = await Promise.all([
        window.electronAPI.getProject(projectId),
        window.electronAPI.getAllProcessesByProject(projectId),
      ])
      setProject(proj)
      setRuns(allRuns)
      setActiveRun(allRuns.find(r => r.status === 'running') || null)
    } catch (error) {
      console.error('Failed to load project runs:', error)
    } finally {
      setLoading(false)
    }
  }, [projectId])

  useEffect(() => { loadData() }, [loadData])

  useEffect(() => {
    const cleanup = window.electronAPI.onProcessExit(() => loadData())
    return cleanup
  }, [loadData])

  async function handleRun() {
    if (!project?.runCommand) return
    await window.electronAPI.startProcess(project.id, project.runCommand, project.path)
    await loadData()
  }

  async function handleStop() {
    if (!activeRun) return
    await window.electronAPI.stopProcess(activeRun.id)
    await loadData()
  }

  async function viewHistoryLog(runId: string) {
    if (selectedHistoryRunId === runId) {
      setSelectedHistoryRunId(null)
      setHistoryLog(null)
      return
    }
    const log = await window.electronAPI.getRunLog(runId)
    setSelectedHistoryRunId(runId)
    setHistoryLog(log)
  }

  const pastRuns = runs.filter(r => r.status !== 'running')

  if (loading) return <div className="p-6 text-muted-foreground">Loading...</div>
  if (!project) return <div className="p-6 text-muted-foreground">Project not found</div>

  return (
    <div className="flex flex-col h-full p-6">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="size-4" />
        </Button>
        <div className="flex-1">
          <h2 className="text-2xl font-bold">{project.name}</h2>
          {project.assignedPort && (
            <span className="text-sm text-muted-foreground">Port: {project.assignedPort}</span>
          )}
        </div>
        {activeRun ? (
          <Button variant="destructive" size="sm" onClick={handleStop}>
            <Square className="size-4 mr-1" /> Stop
          </Button>
        ) : project.runCommand ? (
          <Button size="sm" onClick={handleRun}>
            <Play className="size-4 mr-1" /> Run
          </Button>
        ) : null}
      </div>

      {/* Active terminal */}
      {activeRun && (
        <Card className="flex-1 flex flex-col overflow-hidden mb-4">
          <CardHeader className="py-2 border-b">
            <div className="flex items-center gap-2 text-sm">
              <Badge variant="default">Running</Badge>
              <span className="text-muted-foreground font-mono text-xs">{activeRun.command}</span>
              <span className="text-muted-foreground text-xs">
                {activeRun.startedAt && formatDuration(activeRun.startedAt)}
              </span>
            </div>
          </CardHeader>
          <CardContent className="flex-1 p-0 overflow-hidden">
            <TerminalView processId={activeRun.id} />
          </CardContent>
        </Card>
      )}

      {/* Past runs */}
      {pastRuns.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-muted-foreground mb-2">Past Runs</h3>
          <div className="space-y-2">
            {pastRuns.map(run => (
              <div key={run.id}>
                <button
                  onClick={() => viewHistoryLog(run.id)}
                  className="w-full flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-muted/50 transition-colors text-left text-sm"
                >
                  <Badge variant={run.status === 'crashed' ? 'destructive' : 'secondary'}>
                    {run.status}
                  </Badge>
                  <span className="text-muted-foreground">
                    {run.startedAt && formatRelativeTime(run.startedAt)}
                  </span>
                  <span className="text-muted-foreground">
                    {run.startedAt && formatDuration(run.startedAt, run.stoppedAt)}
                  </span>
                  {run.exitCode !== null && (
                    <span className="text-muted-foreground font-mono text-xs">
                      exit {run.exitCode}
                    </span>
                  )}
                  <ChevronRight className={`size-4 text-muted-foreground ml-auto transition-transform ${
                    selectedHistoryRunId === run.id ? 'rotate-90' : ''
                  }`} />
                </button>
                {selectedHistoryRunId === run.id && historyLog !== null && (
                  <div className="mt-2 h-[300px] rounded-lg overflow-hidden border border-border">
                    <TerminalView key={run.id} initialContent={historyLog} />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
```

**Step 3: Commit**

```bash
git add src/pages/Running.tsx src/components/TerminalView.tsx
git commit -m "feat: project runs detail view with history and log viewing"
```

---

## Task 8: LessonViewer Terminal Panel

**Files:**
- Modify: `src/pages/ProjectDetail.tsx` (add terminal panel)
- Create: `src/components/TerminalPanel.tsx`

**Step 1: Create TerminalPanel component**

Create `src/components/TerminalPanel.tsx`:

```tsx
import { useState, useEffect, useRef, useCallback } from 'react'
import { Badge } from '@/components/ui/badge'
import { Terminal } from 'lucide-react'
import TerminalView from './TerminalView'
import type { ProcessRecord } from '@/types/electron'

interface TerminalPanelProps {
  projectId: string
  runningProcess: ProcessRecord | null
}

const MIN_HEIGHT = 100
const MAX_HEIGHT_RATIO = 0.8
const DEFAULT_HEIGHT_RATIO = 0.4

export default function TerminalPanel({ projectId, runningProcess }: TerminalPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [lastLog, setLastLog] = useState<string | null>(null)
  const [lastRunId, setLastRunId] = useState<string | null>(null)

  // Load persisted state from localStorage
  const storageKey = `terminal-panel-${projectId}`
  const getPersistedState = useCallback(() => {
    try {
      const stored = localStorage.getItem(storageKey)
      if (stored) return JSON.parse(stored) as { open: boolean; height: number }
    } catch { /* ignore */ }
    return { open: false, height: 0 }
  }, [storageKey])

  const [isOpen, setIsOpen] = useState(() => getPersistedState().open)
  const [panelHeight, setPanelHeight] = useState(() => getPersistedState().height)
  const isDragging = useRef(false)

  // Persist state changes
  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify({ open: isOpen, height: panelHeight }))
  }, [isOpen, panelHeight, storageKey])

  // Auto-expand when a process starts running
  const prevRunningRef = useRef(runningProcess)
  useEffect(() => {
    if (runningProcess && !prevRunningRef.current) {
      setIsOpen(true)
    }
    prevRunningRef.current = runningProcess
  }, [runningProcess])

  // Load last run log if not currently running
  useEffect(() => {
    if (runningProcess) return
    async function loadLastLog() {
      const runs = await window.electronAPI.getAllProcessesByProject(projectId)
      const lastRun = runs.find(r => r.status !== 'running')
      if (lastRun) {
        setLastRunId(lastRun.id)
        const log = await window.electronAPI.getRunLog(lastRun.id)
        setLastLog(log)
      }
    }
    loadLastLog()
  }, [projectId, runningProcess])

  function getEffectiveHeight(): number {
    if (panelHeight > 0) return panelHeight
    const parent = containerRef.current?.parentElement
    if (parent) return parent.clientHeight * DEFAULT_HEIGHT_RATIO
    return 300
  }

  function handleMouseDown(e: React.MouseEvent) {
    e.preventDefault()
    isDragging.current = true
    const startY = e.clientY
    const startHeight = getEffectiveHeight()

    function onMouseMove(e: MouseEvent) {
      if (!isDragging.current) return
      const parent = containerRef.current?.parentElement
      const maxHeight = parent ? parent.clientHeight * MAX_HEIGHT_RATIO : 600
      const newHeight = Math.max(MIN_HEIGHT, Math.min(maxHeight, startHeight + (startY - e.clientY)))
      setPanelHeight(newHeight)
    }

    function onMouseUp() {
      isDragging.current = false
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseup', onMouseUp)
    }

    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseup', onMouseUp)
  }

  function togglePanel() {
    setIsOpen(prev => !prev)
  }

  const hasContent = runningProcess || lastLog
  if (!hasContent && !runningProcess) {
    return null
  }

  const statusColor = runningProcess
    ? 'bg-green-500'
    : lastRunId
    ? 'bg-muted-foreground'
    : ''

  return (
    <div ref={containerRef} className="flex flex-col shrink-0">
      {/* Toggle chip */}
      <button
        onClick={togglePanel}
        className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium border-t border-border hover:bg-muted/50 transition-colors"
      >
        <Terminal className="size-3" />
        <span>Terminal</span>
        {statusColor && (
          <span className={`size-2 rounded-full ${statusColor}`} />
        )}
      </button>

      {/* Panel */}
      {isOpen && (
        <>
          {/* Drag handle */}
          <div
            onMouseDown={handleMouseDown}
            className="h-1 cursor-row-resize bg-border hover:bg-primary/50 transition-colors"
          />
          <div style={{ height: getEffectiveHeight() }} className="overflow-hidden">
            {runningProcess ? (
              <TerminalView processId={runningProcess.id} />
            ) : lastLog ? (
              <TerminalView key={lastRunId} initialContent={lastLog} />
            ) : null}
          </div>
        </>
      )}
    </div>
  )
}
```

**Step 2: Integrate into ProjectDetail.tsx**

Import and add to the lesson tab content area. In `ProjectDetail.tsx`, import the component:

```typescript
import TerminalPanel from '../components/TerminalPanel'
```

In the JSX, find the `<TabsContent value="lesson">` section and wrap the LessonViewer to include the terminal panel below it:

```tsx
<TabsContent value="lesson" className="flex-1 overflow-hidden m-0 flex flex-col">
  <div className="flex-1 overflow-auto p-4">
    <LessonViewer
      projectPath={project.path}
      lessonPath={project.lessonFile}
      onFileClick={handleFileClick}
    />
  </div>
  <TerminalPanel projectId={project.id} runningProcess={runningProcess} />
</TabsContent>
```

**Step 3: Update `handleRunProject` to NOT navigate away**

In `ProjectDetail.tsx`, change `handleRunProject` to stay on the page:

```typescript
async function handleRunProject() {
  if (!project || !project.runCommand) return
  setProcessLoading(true)
  try {
    await window.electronAPI.startProcess(project.id, project.runCommand, project.path)
    await checkRunningProcess()
    // Terminal panel auto-expands via its effect — no navigation needed
  } catch (error) {
    console.error('Failed to start process:', error)
  } finally {
    setProcessLoading(false)
  }
}
```

**Step 4: Commit**

```bash
git add src/components/TerminalPanel.tsx src/pages/ProjectDetail.tsx
git commit -m "feat: add expandable terminal panel to lesson view"
```

---

## Task 9: Log File Cleanup on Project Delete

**Files:**
- Modify: `electron/ipc/database-handlers.ts` (add post-delete hook for log cleanup)

**Step 1: Find the project delete handler**

In `electron/ipc/database-handlers.ts`, find the `db:projects:delete` and `db:projects:deleteWithFiles` handlers.

**Step 2: Add log directory cleanup**

After the database deletion completes, add:

```typescript
// Clean up log files for this project
const logDir = path.join(app.getPath('userData'), 'logs', id)
try {
  fs.rmSync(logDir, { recursive: true, force: true })
} catch { /* ignore if doesn't exist */ }
```

**Step 3: Commit**

```bash
git add electron/ipc/database-handlers.ts
git commit -m "feat: clean up log files on project deletion"
```

---

## Task 10: Build and Smoke Test

**Step 1: Run the build**

```bash
npm run build
```

Fix any TypeScript errors.

**Step 2: Run dev mode and test**

```bash
npm run dev:electron
```

Test the following flows:
- Open the Running page — should show project list
- Click a project — should show runs detail
- Run a project from ProjectDetail — terminal panel should auto-expand
- Stop the project — terminal output should persist
- Restart the app — should see run history with log output
- Delete a project — log files should be cleaned up

**Step 3: Commit any fixes**

```bash
git add -A
git commit -m "fix: address issues from smoke testing"
```
