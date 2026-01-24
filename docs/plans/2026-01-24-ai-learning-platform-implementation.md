# AI Learning Platform Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a desktop application for accelerated learning through AI-generated coding projects with curriculum tracking, RAG chat, and autonomous generation.

**Architecture:** Electron app with React/TypeScript frontend, SQLite for persistence, spawned CLI processes (Claude Code / Codex) for generation, local embeddings for RAG, xterm.js for terminal emulation.

**Tech Stack:** Electron, React 18, TypeScript, SQLite (better-sqlite3), xterm.js, transformers.js, Tailwind CSS

---

## Phase 1: Project Scaffold & Core Shell

### Task 1.1: Initialize Electron + React + TypeScript Project

**Files:**
- Create: `package.json`
- Create: `electron/main.ts`
- Create: `electron/preload.ts`
- Create: `src/App.tsx`
- Create: `src/main.tsx`
- Create: `src/index.html`
- Create: `tsconfig.json`
- Create: `tsconfig.node.json`
- Create: `vite.config.ts`
- Create: `electron-builder.json`

**Step 1: Initialize npm project**

Run: `npm init -y`

**Step 2: Install dependencies**

```bash
npm install react react-dom react-router-dom
npm install -D typescript vite @vitejs/plugin-react electron electron-builder
npm install -D @types/react @types/react-dom @types/node
npm install -D concurrently wait-on
```

**Step 3: Create package.json scripts**

Update `package.json`:
```json
{
  "name": "ai-learning-platform",
  "version": "0.1.0",
  "main": "dist-electron/main.js",
  "scripts": {
    "dev": "vite",
    "dev:electron": "concurrently \"vite\" \"wait-on http://localhost:5173 && electron .\"",
    "build": "tsc && vite build && electron-builder",
    "preview": "vite preview"
  }
}
```

**Step 4: Create TypeScript configs**

Create `tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["src"]
}
```

Create `tsconfig.node.json`:
```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "allowSyntheticDefaultImports": true,
    "outDir": "dist-electron",
    "rootDir": "electron",
    "strict": true
  },
  "include": ["electron"]
}
```

**Step 5: Create Vite config**

Create `vite.config.ts`:
```typescript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  },
  build: {
    outDir: 'dist'
  }
})
```

**Step 6: Create Electron main process**

Create `electron/main.ts`:
```typescript
import { app, BrowserWindow } from 'electron'
import path from 'path'

let mainWindow: BrowserWindow | null = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})
```

Create `electron/preload.ts`:
```typescript
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  // Will be populated as we add features
  platform: process.platform
})
```

**Step 7: Create React entry point**

Create `src/index.html`:
```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>AI Learning Platform</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/main.tsx"></script>
  </body>
</html>
```

Create `src/main.tsx`:
```typescript
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
```

Create `src/App.tsx`:
```typescript
export default function App() {
  return (
    <div className="app">
      <h1>AI Learning Platform</h1>
      <p>Shell loaded successfully</p>
    </div>
  )
}
```

Create `src/index.css`:
```css
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: #1a1a2e;
  color: #eee;
}

.app {
  padding: 2rem;
}
```

**Step 8: Verify app launches**

Run: `npm run dev:electron`
Expected: Electron window opens showing "AI Learning Platform" heading

**Step 9: Commit**

```bash
git add -A
git commit -m "feat: initialize Electron + React + TypeScript scaffold"
```

---

### Task 1.2: Add Tailwind CSS

**Files:**
- Modify: `package.json`
- Create: `tailwind.config.js`
- Create: `postcss.config.js`
- Modify: `src/index.css`

**Step 1: Install Tailwind**

```bash
npm install -D tailwindcss postcss autoprefixer
npx tailwindcss init -p
```

**Step 2: Configure Tailwind**

Update `tailwind.config.js`:
```javascript
/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./src/index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        surface: {
          DEFAULT: '#1a1a2e',
          light: '#25253d',
          lighter: '#2f2f4a'
        },
        accent: {
          DEFAULT: '#6366f1',
          light: '#818cf8'
        }
      }
    },
  },
  plugins: [],
}
```

**Step 3: Update CSS entry**

Replace `src/index.css`:
```css
@tailwind base;
@tailwind components;
@tailwind utilities;

body {
  @apply bg-surface text-gray-100;
}
```

**Step 4: Update App to use Tailwind**

Update `src/App.tsx`:
```typescript
export default function App() {
  return (
    <div className="min-h-screen p-8">
      <h1 className="text-3xl font-bold text-white mb-4">AI Learning Platform</h1>
      <p className="text-gray-400">Shell loaded successfully</p>
    </div>
  )
}
```

**Step 5: Verify Tailwind works**

Run: `npm run dev:electron`
Expected: Styled heading with dark background

**Step 6: Commit**

```bash
git add -A
git commit -m "feat: add Tailwind CSS configuration"
```

---

### Task 1.3: Create Navigation Shell with Router

**Files:**
- Create: `src/components/Layout.tsx`
- Create: `src/components/Sidebar.tsx`
- Create: `src/pages/Dashboard.tsx`
- Create: `src/pages/Inbox.tsx`
- Create: `src/pages/Projects.tsx`
- Create: `src/pages/Running.tsx`
- Create: `src/pages/Settings.tsx`
- Modify: `src/App.tsx`

**Step 1: Create Layout component**

Create `src/components/Layout.tsx`:
```typescript
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'

export default function Layout() {
  return (
    <div className="flex h-screen">
      <Sidebar />
      <main className="flex-1 overflow-auto p-6">
        <Outlet />
      </main>
    </div>
  )
}
```

**Step 2: Create Sidebar component**

Create `src/components/Sidebar.tsx`:
```typescript
import { NavLink } from 'react-router-dom'

const navItems = [
  { path: '/', label: 'Dashboard', icon: '📊' },
  { path: '/inbox', label: 'Inbox', icon: '📥' },
  { path: '/projects', label: 'Projects', icon: '📁' },
  { path: '/running', label: 'Running', icon: '▶️' },
  { path: '/settings', label: 'Settings', icon: '⚙️' },
]

export default function Sidebar() {
  return (
    <nav className="w-56 bg-surface-light h-full p-4 flex flex-col">
      <h1 className="text-xl font-bold text-white mb-8 px-2">AI Learning</h1>
      <ul className="space-y-1">
        {navItems.map(({ path, label, icon }) => (
          <li key={path}>
            <NavLink
              to={path}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-lg transition-colors ${
                  isActive
                    ? 'bg-accent text-white'
                    : 'text-gray-400 hover:bg-surface-lighter hover:text-white'
                }`
              }
            >
              <span>{icon}</span>
              <span>{label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
```

**Step 3: Create page stubs**

Create `src/pages/Dashboard.tsx`:
```typescript
export default function Dashboard() {
  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Dashboard</h2>
      <p className="text-gray-400">Learning stats and suggestions will appear here.</p>
    </div>
  )
}
```

Create `src/pages/Inbox.tsx`:
```typescript
export default function Inbox() {
  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Inbox</h2>
      <p className="text-gray-400">Project generation requests will appear here.</p>
    </div>
  )
}
```

Create `src/pages/Projects.tsx`:
```typescript
export default function Projects() {
  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Projects</h2>
      <p className="text-gray-400">Browse and filter projects here.</p>
    </div>
  )
}
```

Create `src/pages/Running.tsx`:
```typescript
export default function Running() {
  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Running Processes</h2>
      <p className="text-gray-400">Active processes will appear here.</p>
    </div>
  )
}
```

Create `src/pages/Settings.tsx`:
```typescript
export default function Settings() {
  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Settings</h2>
      <p className="text-gray-400">Configuration options will appear here.</p>
    </div>
  )
}
```

**Step 4: Wire up router in App**

Replace `src/App.tsx`:
```typescript
import { HashRouter, Routes, Route } from 'react-router-dom'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Inbox from './pages/Inbox'
import Projects from './pages/Projects'
import Running from './pages/Running'
import Settings from './pages/Settings'

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="inbox" element={<Inbox />} />
          <Route path="projects" element={<Projects />} />
          <Route path="running" element={<Running />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
```

**Step 5: Verify navigation works**

Run: `npm run dev:electron`
Expected: Sidebar visible, clicking nav items changes page content

**Step 6: Commit**

```bash
git add -A
git commit -m "feat: add navigation shell with router and page stubs"
```

---

## Phase 2: SQLite Database Layer

### Task 2.1: Set Up SQLite with better-sqlite3

**Files:**
- Modify: `package.json`
- Create: `electron/database/db.ts`
- Create: `electron/database/schema.sql`
- Modify: `electron/main.ts`

**Step 1: Install better-sqlite3**

```bash
npm install better-sqlite3
npm install -D @types/better-sqlite3
npm install -D electron-rebuild
npx electron-rebuild -f -w better-sqlite3
```

**Step 2: Create database schema**

Create `electron/database/schema.sql`:
```sql
-- Projects table
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  path TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',

  -- Auto-detected fields (JSON)
  languages TEXT DEFAULT '[]',
  frameworks TEXT DEFAULT '[]',
  has_tests INTEGER DEFAULT 0,
  package_manager TEXT,
  run_command TEXT,

  -- AI-generated fields
  concepts TEXT DEFAULT '[]',
  patterns TEXT DEFAULT '[]',
  domain TEXT,
  complexity INTEGER,
  prerequisites TEXT DEFAULT '[]',
  teaches TEXT DEFAULT '[]',
  summary TEXT,

  -- Lesson data
  lesson_file TEXT,
  key_files TEXT DEFAULT '[]',
  reading_order TEXT DEFAULT '[]',

  -- Timestamps
  generated_at TEXT,
  last_indexed TEXT,
  generation_thread_id TEXT,

  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Learning progress table
CREATE TABLE IF NOT EXISTS learning_progress (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  viewed_at TEXT,
  lesson_completed INTEGER DEFAULT 0,
  concepts_exposed TEXT DEFAULT '[]',
  time_spent INTEGER DEFAULT 0,
  chat_history_path TEXT,
  notes TEXT,

  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

-- Process registry table
CREATE TABLE IF NOT EXISTS process_registry (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  pid INTEGER,
  command TEXT NOT NULL,
  cwd TEXT NOT NULL,
  started_at TEXT,
  status TEXT NOT NULL DEFAULT 'running',
  port INTEGER,
  log_file TEXT,

  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

-- Generation tasks table
CREATE TABLE IF NOT EXISTS generation_tasks (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  task_type TEXT NOT NULL,
  task_data TEXT NOT NULL,
  dependencies TEXT DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  result TEXT,
  error TEXT,
  iteration INTEGER DEFAULT 0,

  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Generation threads table (inbox items)
CREATE TABLE IF NOT EXISTS generation_threads (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  user_prompt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planning',
  plan TEXT,
  current_task_id TEXT,
  iteration_count INTEGER DEFAULT 0,
  quality_score REAL,

  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Settings table
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
CREATE INDEX IF NOT EXISTS idx_generation_tasks_thread ON generation_tasks(thread_id);
CREATE INDEX IF NOT EXISTS idx_generation_tasks_status ON generation_tasks(status);
CREATE INDEX IF NOT EXISTS idx_process_registry_status ON process_registry(status);
```

**Step 3: Create database module**

Create `electron/database/db.ts`:
```typescript
import Database from 'better-sqlite3'
import path from 'path'
import fs from 'fs'
import { app } from 'electron'

let db: Database.Database | null = null

export function getDatabase(): Database.Database {
  if (db) return db

  const userDataPath = app.getPath('userData')
  const dbPath = path.join(userDataPath, 'learning-platform.db')

  db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  return db
}

export function initializeDatabase(): void {
  const database = getDatabase()

  const schemaPath = path.join(__dirname, 'schema.sql')
  const schema = fs.readFileSync(schemaPath, 'utf-8')

  database.exec(schema)

  // Insert default settings if not exist
  const insertSetting = database.prepare(`
    INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)
  `)

  const defaults = [
    ['projects_directory', ''],
    ['max_parallel_generators', '2'],
    ['max_iterations_per_task', '3'],
    ['quality_threshold', '3.5'],
    ['max_tasks_per_project', '20'],
    ['embedding_strategy', 'local'],
    ['refresh_interval_minutes', '5']
  ]

  for (const [key, value] of defaults) {
    insertSetting.run(key, value)
  }
}

export function closeDatabase(): void {
  if (db) {
    db.close()
    db = null
  }
}
```

**Step 4: Initialize database on app start**

Update `electron/main.ts`:
```typescript
import { app, BrowserWindow } from 'electron'
import path from 'path'
import { initializeDatabase, closeDatabase } from './database/db'

let mainWindow: BrowserWindow | null = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

app.whenReady().then(() => {
  initializeDatabase()
  createWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})

app.on('before-quit', () => {
  closeDatabase()
})
```

**Step 5: Verify database initializes**

Run: `npm run dev:electron`
Expected: App launches without errors, database file created in user data directory

**Step 6: Commit**

```bash
git add -A
git commit -m "feat: add SQLite database with schema"
```

---

### Task 2.2: Create IPC Bridge for Database Operations

**Files:**
- Create: `electron/ipc/database-handlers.ts`
- Create: `electron/database/repositories/projects.ts`
- Create: `electron/database/repositories/settings.ts`
- Modify: `electron/main.ts`
- Modify: `electron/preload.ts`
- Create: `src/types/database.ts`

**Step 1: Create TypeScript types**

Create `src/types/database.ts`:
```typescript
export interface Project {
  id: string
  path: string
  name: string
  status: 'pending' | 'generating' | 'complete' | 'needs_review' | 'error'
  languages: string[]
  frameworks: string[]
  hasTests: boolean
  packageManager: string | null
  runCommand: string | null
  concepts: string[]
  patterns: string[]
  domain: string | null
  complexity: number | null
  prerequisites: string[]
  teaches: string[]
  summary: string | null
  lessonFile: string | null
  keyFiles: string[]
  readingOrder: string[]
  generatedAt: string | null
  lastIndexed: string | null
  generationThreadId: string | null
  createdAt: string
  updatedAt: string
}

export interface LearningProgress {
  id: string
  projectId: string
  viewedAt: string | null
  lessonCompleted: boolean
  conceptsExposed: string[]
  timeSpent: number
  chatHistoryPath: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface ProcessEntry {
  id: string
  projectId: string
  pid: number | null
  command: string
  cwd: string
  startedAt: string | null
  status: 'running' | 'stopped' | 'crashed'
  port: number | null
  logFile: string | null
  createdAt: string
  updatedAt: string
}

export interface GenerationThread {
  id: string
  projectId: string | null
  userPrompt: string
  status: 'planning' | 'generating' | 'reviewing' | 'complete' | 'needs_review' | 'error'
  plan: string | null
  currentTaskId: string | null
  iterationCount: number
  qualityScore: number | null
  createdAt: string
  updatedAt: string
}

export interface Settings {
  projectsDirectory: string
  maxParallelGenerators: number
  maxIterationsPerTask: number
  qualityThreshold: number
  maxTasksPerProject: number
  embeddingStrategy: 'local' | 'codex' | 'hybrid'
  refreshIntervalMinutes: number
}
```

**Step 2: Create projects repository**

Create `electron/database/repositories/projects.ts`:
```typescript
import { getDatabase } from '../db'
import { v4 as uuid } from 'uuid'

export interface ProjectRow {
  id: string
  path: string
  name: string
  status: string
  languages: string
  frameworks: string
  has_tests: number
  package_manager: string | null
  run_command: string | null
  concepts: string
  patterns: string
  domain: string | null
  complexity: number | null
  prerequisites: string
  teaches: string
  summary: string | null
  lesson_file: string | null
  key_files: string
  reading_order: string
  generated_at: string | null
  last_indexed: string | null
  generation_thread_id: string | null
  created_at: string
  updated_at: string
}

function rowToProject(row: ProjectRow) {
  return {
    id: row.id,
    path: row.path,
    name: row.name,
    status: row.status,
    languages: JSON.parse(row.languages),
    frameworks: JSON.parse(row.frameworks),
    hasTests: Boolean(row.has_tests),
    packageManager: row.package_manager,
    runCommand: row.run_command,
    concepts: JSON.parse(row.concepts),
    patterns: JSON.parse(row.patterns),
    domain: row.domain,
    complexity: row.complexity,
    prerequisites: JSON.parse(row.prerequisites),
    teaches: JSON.parse(row.teaches),
    summary: row.summary,
    lessonFile: row.lesson_file,
    keyFiles: JSON.parse(row.key_files),
    readingOrder: JSON.parse(row.reading_order),
    generatedAt: row.generated_at,
    lastIndexed: row.last_indexed,
    generationThreadId: row.generation_thread_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function getAllProjects() {
  const db = getDatabase()
  const rows = db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all() as ProjectRow[]
  return rows.map(rowToProject)
}

export function getProjectById(id: string) {
  const db = getDatabase()
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as ProjectRow | undefined
  return row ? rowToProject(row) : null
}

export function createProject(data: { path: string; name: string }) {
  const db = getDatabase()
  const id = uuid()
  const now = new Date().toISOString()

  db.prepare(`
    INSERT INTO projects (id, path, name, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, data.path, data.name, now, now)

  return getProjectById(id)
}

export function updateProject(id: string, data: Partial<ProjectRow>) {
  const db = getDatabase()
  const now = new Date().toISOString()

  const updates: string[] = ['updated_at = ?']
  const values: unknown[] = [now]

  const fieldMap: Record<string, string> = {
    status: 'status',
    languages: 'languages',
    frameworks: 'frameworks',
    hasTests: 'has_tests',
    packageManager: 'package_manager',
    runCommand: 'run_command',
    concepts: 'concepts',
    patterns: 'patterns',
    domain: 'domain',
    complexity: 'complexity',
    prerequisites: 'prerequisites',
    teaches: 'teaches',
    summary: 'summary',
    lessonFile: 'lesson_file',
    keyFiles: 'key_files',
    readingOrder: 'reading_order',
    generatedAt: 'generated_at',
    lastIndexed: 'last_indexed',
    generationThreadId: 'generation_thread_id'
  }

  for (const [key, column] of Object.entries(fieldMap)) {
    if (key in data) {
      updates.push(`${column} = ?`)
      const value = (data as Record<string, unknown>)[key]
      values.push(Array.isArray(value) ? JSON.stringify(value) : value)
    }
  }

  values.push(id)

  db.prepare(`UPDATE projects SET ${updates.join(', ')} WHERE id = ?`).run(...values)

  return getProjectById(id)
}

export function deleteProject(id: string) {
  const db = getDatabase()
  db.prepare('DELETE FROM projects WHERE id = ?').run(id)
}
```

**Step 3: Create settings repository**

Create `electron/database/repositories/settings.ts`:
```typescript
import { getDatabase } from '../db'

export function getSetting(key: string): string | null {
  const db = getDatabase()
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined
  return row?.value ?? null
}

export function setSetting(key: string, value: string): void {
  const db = getDatabase()
  const now = new Date().toISOString()
  db.prepare(`
    INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = ?
  `).run(key, value, now, value, now)
}

export function getAllSettings() {
  const db = getDatabase()
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]

  const settings: Record<string, string> = {}
  for (const row of rows) {
    settings[row.key] = row.value
  }

  return {
    projectsDirectory: settings.projects_directory || '',
    maxParallelGenerators: parseInt(settings.max_parallel_generators || '2', 10),
    maxIterationsPerTask: parseInt(settings.max_iterations_per_task || '3', 10),
    qualityThreshold: parseFloat(settings.quality_threshold || '3.5'),
    maxTasksPerProject: parseInt(settings.max_tasks_per_project || '20', 10),
    embeddingStrategy: (settings.embedding_strategy || 'local') as 'local' | 'codex' | 'hybrid',
    refreshIntervalMinutes: parseInt(settings.refresh_interval_minutes || '5', 10)
  }
}

export function updateSettings(updates: Record<string, string | number>): void {
  const keyMap: Record<string, string> = {
    projectsDirectory: 'projects_directory',
    maxParallelGenerators: 'max_parallel_generators',
    maxIterationsPerTask: 'max_iterations_per_task',
    qualityThreshold: 'quality_threshold',
    maxTasksPerProject: 'max_tasks_per_project',
    embeddingStrategy: 'embedding_strategy',
    refreshIntervalMinutes: 'refresh_interval_minutes'
  }

  for (const [key, value] of Object.entries(updates)) {
    const dbKey = keyMap[key]
    if (dbKey) {
      setSetting(dbKey, String(value))
    }
  }
}
```

**Step 4: Install uuid**

```bash
npm install uuid
npm install -D @types/uuid
```

**Step 5: Create IPC handlers**

Create `electron/ipc/database-handlers.ts`:
```typescript
import { ipcMain } from 'electron'
import * as projectsRepo from '../database/repositories/projects'
import * as settingsRepo from '../database/repositories/settings'

export function registerDatabaseHandlers() {
  // Projects
  ipcMain.handle('db:projects:getAll', () => {
    return projectsRepo.getAllProjects()
  })

  ipcMain.handle('db:projects:getById', (_, id: string) => {
    return projectsRepo.getProjectById(id)
  })

  ipcMain.handle('db:projects:create', (_, data: { path: string; name: string }) => {
    return projectsRepo.createProject(data)
  })

  ipcMain.handle('db:projects:update', (_, id: string, data: Record<string, unknown>) => {
    return projectsRepo.updateProject(id, data)
  })

  ipcMain.handle('db:projects:delete', (_, id: string) => {
    return projectsRepo.deleteProject(id)
  })

  // Settings
  ipcMain.handle('db:settings:getAll', () => {
    return settingsRepo.getAllSettings()
  })

  ipcMain.handle('db:settings:update', (_, updates: Record<string, string | number>) => {
    settingsRepo.updateSettings(updates)
    return settingsRepo.getAllSettings()
  })
}
```

**Step 6: Update preload script**

Replace `electron/preload.ts`:
```typescript
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,

  // Database: Projects
  getProjects: () => ipcRenderer.invoke('db:projects:getAll'),
  getProject: (id: string) => ipcRenderer.invoke('db:projects:getById', id),
  createProject: (data: { path: string; name: string }) =>
    ipcRenderer.invoke('db:projects:create', data),
  updateProject: (id: string, data: Record<string, unknown>) =>
    ipcRenderer.invoke('db:projects:update', id, data),
  deleteProject: (id: string) => ipcRenderer.invoke('db:projects:delete', id),

  // Database: Settings
  getSettings: () => ipcRenderer.invoke('db:settings:getAll'),
  updateSettings: (updates: Record<string, string | number>) =>
    ipcRenderer.invoke('db:settings:update', updates)
})
```

**Step 7: Register handlers in main**

Update `electron/main.ts` to add:
```typescript
import { registerDatabaseHandlers } from './ipc/database-handlers'

// In app.whenReady():
app.whenReady().then(() => {
  initializeDatabase()
  registerDatabaseHandlers()
  createWindow()
})
```

**Step 8: Create type declaration for window API**

Create `src/types/electron.d.ts`:
```typescript
import type { Project, Settings } from './database'

declare global {
  interface Window {
    electronAPI: {
      platform: string
      getProjects: () => Promise<Project[]>
      getProject: (id: string) => Promise<Project | null>
      createProject: (data: { path: string; name: string }) => Promise<Project>
      updateProject: (id: string, data: Partial<Project>) => Promise<Project>
      deleteProject: (id: string) => Promise<void>
      getSettings: () => Promise<Settings>
      updateSettings: (updates: Partial<Settings>) => Promise<Settings>
    }
  }
}

export {}
```

**Step 9: Verify IPC works**

Run: `npm run dev:electron`
Open DevTools console, run: `await window.electronAPI.getSettings()`
Expected: Returns settings object

**Step 10: Commit**

```bash
git add -A
git commit -m "feat: add IPC bridge for database operations"
```

---

## Phase 3: Settings Page (First Working Feature)

### Task 3.1: Build Settings Page UI

**Files:**
- Modify: `src/pages/Settings.tsx`
- Create: `src/hooks/useSettings.ts`
- Create: `src/components/ui/Input.tsx`
- Create: `src/components/ui/Select.tsx`
- Create: `src/components/ui/Button.tsx`

**Step 1: Create UI components**

Create `src/components/ui/Button.tsx`:
```typescript
import { ButtonHTMLAttributes } from 'react'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary'
}

export default function Button({ variant = 'primary', className = '', ...props }: ButtonProps) {
  const base = 'px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50'
  const variants = {
    primary: 'bg-accent hover:bg-accent-light text-white',
    secondary: 'bg-surface-lighter hover:bg-surface-light text-gray-300'
  }

  return (
    <button className={`${base} ${variants[variant]} ${className}`} {...props} />
  )
}
```

Create `src/components/ui/Input.tsx`:
```typescript
import { InputHTMLAttributes } from 'react'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
}

export default function Input({ label, className = '', ...props }: InputProps) {
  return (
    <label className="block">
      <span className="text-sm text-gray-400 mb-1 block">{label}</span>
      <input
        className={`w-full bg-surface-lighter border border-surface-lighter rounded-lg px-3 py-2
          text-white focus:outline-none focus:border-accent ${className}`}
        {...props}
      />
    </label>
  )
}
```

Create `src/components/ui/Select.tsx`:
```typescript
import { SelectHTMLAttributes } from 'react'

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string
  options: { value: string; label: string }[]
}

export default function Select({ label, options, className = '', ...props }: SelectProps) {
  return (
    <label className="block">
      <span className="text-sm text-gray-400 mb-1 block">{label}</span>
      <select
        className={`w-full bg-surface-lighter border border-surface-lighter rounded-lg px-3 py-2
          text-white focus:outline-none focus:border-accent ${className}`}
        {...props}
      >
        {options.map(opt => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </label>
  )
}
```

**Step 2: Create settings hook**

Create `src/hooks/useSettings.ts`:
```typescript
import { useState, useEffect, useCallback } from 'react'
import type { Settings } from '../types/database'

export function useSettings() {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await window.electronAPI.getSettings()
      setSettings(data)
    } finally {
      setLoading(false)
    }
  }, [])

  const save = useCallback(async (updates: Partial<Settings>) => {
    setSaving(true)
    try {
      const updated = await window.electronAPI.updateSettings(updates)
      setSettings(updated)
    } finally {
      setSaving(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return { settings, loading, saving, save, reload: load }
}
```

**Step 3: Build settings page**

Replace `src/pages/Settings.tsx`:
```typescript
import { useState, useEffect } from 'react'
import { useSettings } from '../hooks/useSettings'
import Button from '../components/ui/Button'
import Input from '../components/ui/Input'
import Select from '../components/ui/Select'

export default function Settings() {
  const { settings, loading, saving, save } = useSettings()
  const [form, setForm] = useState({
    projectsDirectory: '',
    maxParallelGenerators: 2,
    maxIterationsPerTask: 3,
    qualityThreshold: 3.5,
    maxTasksPerProject: 20,
    embeddingStrategy: 'local' as const,
    refreshIntervalMinutes: 5
  })

  useEffect(() => {
    if (settings) {
      setForm(settings)
    }
  }, [settings])

  const handleSave = async () => {
    await save(form)
  }

  if (loading) {
    return <div className="text-gray-400">Loading settings...</div>
  }

  return (
    <div className="max-w-2xl">
      <h2 className="text-2xl font-bold mb-6">Settings</h2>

      <div className="space-y-6">
        <section>
          <h3 className="text-lg font-semibold mb-4 text-gray-300">Projects</h3>
          <Input
            label="Projects Directory"
            value={form.projectsDirectory}
            onChange={e => setForm(f => ({ ...f, projectsDirectory: e.target.value }))}
            placeholder="/path/to/projects"
          />
        </section>

        <section>
          <h3 className="text-lg font-semibold mb-4 text-gray-300">Generation</h3>
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Max Parallel Generators"
              type="number"
              min={1}
              max={5}
              value={form.maxParallelGenerators}
              onChange={e => setForm(f => ({ ...f, maxParallelGenerators: parseInt(e.target.value) || 1 }))}
            />
            <Input
              label="Max Iterations Per Task"
              type="number"
              min={1}
              max={10}
              value={form.maxIterationsPerTask}
              onChange={e => setForm(f => ({ ...f, maxIterationsPerTask: parseInt(e.target.value) || 1 }))}
            />
            <Input
              label="Quality Threshold (1-5)"
              type="number"
              min={1}
              max={5}
              step={0.5}
              value={form.qualityThreshold}
              onChange={e => setForm(f => ({ ...f, qualityThreshold: parseFloat(e.target.value) || 1 }))}
            />
            <Input
              label="Max Tasks Per Project"
              type="number"
              min={5}
              max={50}
              value={form.maxTasksPerProject}
              onChange={e => setForm(f => ({ ...f, maxTasksPerProject: parseInt(e.target.value) || 5 }))}
            />
          </div>
        </section>

        <section>
          <h3 className="text-lg font-semibold mb-4 text-gray-300">RAG & Indexing</h3>
          <div className="grid grid-cols-2 gap-4">
            <Select
              label="Embedding Strategy"
              value={form.embeddingStrategy}
              onChange={e => setForm(f => ({ ...f, embeddingStrategy: e.target.value as 'local' | 'codex' | 'hybrid' }))}
              options={[
                { value: 'local', label: 'Local (Free, Fast)' },
                { value: 'codex', label: 'Codex (Higher Quality)' },
                { value: 'hybrid', label: 'Hybrid (Best of Both)' }
              ]}
            />
            <Input
              label="Refresh Interval (minutes)"
              type="number"
              min={1}
              max={60}
              value={form.refreshIntervalMinutes}
              onChange={e => setForm(f => ({ ...f, refreshIntervalMinutes: parseInt(e.target.value) || 1 }))}
            />
          </div>
        </section>

        <div className="pt-4">
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving...' : 'Save Settings'}
          </Button>
        </div>
      </div>
    </div>
  )
}
```

**Step 4: Verify settings page works**

Run: `npm run dev:electron`
Navigate to Settings, change values, click Save
Reload app, verify values persisted

**Step 5: Commit**

```bash
git add -A
git commit -m "feat: implement settings page with persistence"
```

---

## Phase 4: Project Browser (Core Feature)

### Task 4.1: Project Directory Selection

**Files:**
- Modify: `electron/preload.ts`
- Modify: `electron/main.ts`
- Create: `electron/ipc/dialog-handlers.ts`
- Modify: `src/pages/Settings.tsx`
- Modify: `src/types/electron.d.ts`

**Step 1: Create dialog handlers**

Create `electron/ipc/dialog-handlers.ts`:
```typescript
import { ipcMain, dialog } from 'electron'

export function registerDialogHandlers() {
  ipcMain.handle('dialog:selectDirectory', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory']
    })

    if (result.canceled || result.filePaths.length === 0) {
      return null
    }

    return result.filePaths[0]
  })
}
```

**Step 2: Register handlers in main**

Update `electron/main.ts`:
```typescript
import { registerDialogHandlers } from './ipc/dialog-handlers'

// In app.whenReady():
app.whenReady().then(() => {
  initializeDatabase()
  registerDatabaseHandlers()
  registerDialogHandlers()
  createWindow()
})
```

**Step 3: Update preload**

Add to `electron/preload.ts`:
```typescript
selectDirectory: () => ipcRenderer.invoke('dialog:selectDirectory'),
```

**Step 4: Update type declaration**

Add to `src/types/electron.d.ts`:
```typescript
selectDirectory: () => Promise<string | null>
```

**Step 5: Add directory picker to settings**

Update `src/pages/Settings.tsx`, replace the Projects Directory input section:
```typescript
<section>
  <h3 className="text-lg font-semibold mb-4 text-gray-300">Projects</h3>
  <div className="flex gap-2">
    <div className="flex-1">
      <Input
        label="Projects Directory"
        value={form.projectsDirectory}
        onChange={e => setForm(f => ({ ...f, projectsDirectory: e.target.value }))}
        placeholder="/path/to/projects"
      />
    </div>
    <div className="flex items-end">
      <Button
        variant="secondary"
        onClick={async () => {
          const dir = await window.electronAPI.selectDirectory()
          if (dir) {
            setForm(f => ({ ...f, projectsDirectory: dir }))
          }
        }}
      >
        Browse
      </Button>
    </div>
  </div>
</section>
```

**Step 6: Verify directory picker works**

Run: `npm run dev:electron`
Go to Settings, click Browse, select a directory
Expected: Path appears in input field

**Step 7: Commit**

```bash
git add -A
git commit -m "feat: add directory picker for projects folder"
```

---

### Task 4.2: Scan Projects Directory

**Files:**
- Create: `electron/services/project-scanner.ts`
- Create: `electron/ipc/scanner-handlers.ts`
- Modify: `electron/main.ts`
- Modify: `electron/preload.ts`
- Modify: `src/types/electron.d.ts`

**Step 1: Create project scanner service**

Create `electron/services/project-scanner.ts`:
```typescript
import fs from 'fs'
import path from 'path'

interface ScannedProject {
  name: string
  path: string
  languages: string[]
  frameworks: string[]
  hasTests: boolean
  packageManager: string | null
  runCommand: string | null
}

const LANGUAGE_EXTENSIONS: Record<string, string> = {
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.py': 'python',
  '.java': 'java',
  '.go': 'go',
  '.rs': 'rust',
  '.rb': 'ruby',
  '.php': 'php',
  '.cs': 'csharp',
  '.cpp': 'cpp',
  '.c': 'c'
}

function detectLanguages(projectPath: string): string[] {
  const languages = new Set<string>()

  function scanDir(dir: string, depth = 0) {
    if (depth > 3) return // Limit depth

    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true })

      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue

        if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase()
          if (LANGUAGE_EXTENSIONS[ext]) {
            languages.add(LANGUAGE_EXTENSIONS[ext])
          }
        } else if (entry.isDirectory()) {
          scanDir(path.join(dir, entry.name), depth + 1)
        }
      }
    } catch {
      // Ignore permission errors
    }
  }

  scanDir(projectPath)
  return Array.from(languages)
}

function detectFrameworksAndPackageManager(projectPath: string): {
  frameworks: string[]
  packageManager: string | null
  runCommand: string | null
} {
  const frameworks: string[] = []
  let packageManager: string | null = null
  let runCommand: string | null = null

  // Check package.json
  const packageJsonPath = path.join(projectPath, 'package.json')
  if (fs.existsSync(packageJsonPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'))
      const deps = { ...pkg.dependencies, ...pkg.devDependencies }

      if (deps.react) frameworks.push('react')
      if (deps.vue) frameworks.push('vue')
      if (deps.angular) frameworks.push('angular')
      if (deps.express) frameworks.push('express')
      if (deps.fastify) frameworks.push('fastify')
      if (deps.next) frameworks.push('nextjs')
      if (deps.nest) frameworks.push('nestjs')

      // Detect package manager
      if (fs.existsSync(path.join(projectPath, 'pnpm-lock.yaml'))) {
        packageManager = 'pnpm'
      } else if (fs.existsSync(path.join(projectPath, 'yarn.lock'))) {
        packageManager = 'yarn'
      } else if (fs.existsSync(path.join(projectPath, 'package-lock.json'))) {
        packageManager = 'npm'
      }

      // Detect run command
      if (pkg.scripts?.dev) {
        runCommand = `${packageManager || 'npm'} run dev`
      } else if (pkg.scripts?.start) {
        runCommand = `${packageManager || 'npm'} run start`
      }
    } catch {
      // Ignore parse errors
    }
  }

  // Check requirements.txt (Python)
  if (fs.existsSync(path.join(projectPath, 'requirements.txt'))) {
    try {
      const reqs = fs.readFileSync(path.join(projectPath, 'requirements.txt'), 'utf-8')
      if (reqs.includes('flask')) frameworks.push('flask')
      if (reqs.includes('django')) frameworks.push('django')
      if (reqs.includes('fastapi')) frameworks.push('fastapi')
      packageManager = 'pip'
    } catch {
      // Ignore
    }
  }

  // Check Cargo.toml (Rust)
  if (fs.existsSync(path.join(projectPath, 'Cargo.toml'))) {
    packageManager = 'cargo'
    runCommand = 'cargo run'
  }

  // Check go.mod (Go)
  if (fs.existsSync(path.join(projectPath, 'go.mod'))) {
    packageManager = 'go'
    runCommand = 'go run .'
  }

  return { frameworks, packageManager, runCommand }
}

function hasTests(projectPath: string): boolean {
  const testPatterns = ['test', 'tests', '__tests__', 'spec', 'specs']

  try {
    const entries = fs.readdirSync(projectPath)
    return entries.some(e => testPatterns.includes(e.toLowerCase()))
  } catch {
    return false
  }
}

export function scanDirectory(dirPath: string): ScannedProject[] {
  const projects: ScannedProject[] = []

  if (!fs.existsSync(dirPath)) {
    return projects
  }

  const entries = fs.readdirSync(dirPath, { withFileTypes: true })

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue

    const projectPath = path.join(dirPath, entry.name)
    const languages = detectLanguages(projectPath)

    // Only include if it looks like a code project
    if (languages.length === 0) continue

    const { frameworks, packageManager, runCommand } = detectFrameworksAndPackageManager(projectPath)

    projects.push({
      name: entry.name,
      path: projectPath,
      languages,
      frameworks,
      hasTests: hasTests(projectPath),
      packageManager,
      runCommand
    })
  }

  return projects
}
```

**Step 2: Create scanner handlers**

Create `electron/ipc/scanner-handlers.ts`:
```typescript
import { ipcMain } from 'electron'
import { scanDirectory } from '../services/project-scanner'
import * as projectsRepo from '../database/repositories/projects'

export function registerScannerHandlers() {
  ipcMain.handle('scanner:scan', async (_, dirPath: string) => {
    const scanned = scanDirectory(dirPath)
    return scanned
  })

  ipcMain.handle('scanner:syncProjects', async (_, dirPath: string) => {
    const scanned = scanDirectory(dirPath)
    const existing = projectsRepo.getAllProjects()
    const existingPaths = new Set(existing.map(p => p.path))

    const added: string[] = []

    for (const project of scanned) {
      if (!existingPaths.has(project.path)) {
        const created = projectsRepo.createProject({
          path: project.path,
          name: project.name
        })

        if (created) {
          projectsRepo.updateProject(created.id, {
            languages: project.languages,
            frameworks: project.frameworks,
            hasTests: project.hasTests ? 1 : 0,
            packageManager: project.packageManager,
            runCommand: project.runCommand,
            status: 'complete',
            lastIndexed: new Date().toISOString()
          } as any)
          added.push(project.name)
        }
      }
    }

    return { added, total: scanned.length }
  })
}
```

**Step 3: Register handlers**

Update `electron/main.ts`:
```typescript
import { registerScannerHandlers } from './ipc/scanner-handlers'

// In app.whenReady():
registerScannerHandlers()
```

**Step 4: Update preload**

Add to `electron/preload.ts`:
```typescript
scanDirectory: (path: string) => ipcRenderer.invoke('scanner:scan', path),
syncProjects: (path: string) => ipcRenderer.invoke('scanner:syncProjects', path),
```

**Step 5: Update types**

Add to `src/types/electron.d.ts`:
```typescript
scanDirectory: (path: string) => Promise<{
  name: string
  path: string
  languages: string[]
  frameworks: string[]
  hasTests: boolean
  packageManager: string | null
  runCommand: string | null
}[]>
syncProjects: (path: string) => Promise<{ added: string[]; total: number }>
```

**Step 6: Commit**

```bash
git add -A
git commit -m "feat: add project directory scanner"
```

---

### Task 4.3: Build Project Browser UI

**Files:**
- Modify: `src/pages/Projects.tsx`
- Create: `src/components/ProjectCard.tsx`
- Create: `src/hooks/useProjects.ts`

**Step 1: Create projects hook**

Create `src/hooks/useProjects.ts`:
```typescript
import { useState, useEffect, useCallback } from 'react'
import type { Project } from '../types/database'

export function useProjects() {
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await window.electronAPI.getProjects()
      setProjects(data)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  return { projects, loading, reload: load }
}
```

**Step 2: Create ProjectCard component**

Create `src/components/ProjectCard.tsx`:
```typescript
import { useNavigate } from 'react-router-dom'
import type { Project } from '../types/database'

interface ProjectCardProps {
  project: Project
}

export default function ProjectCard({ project }: ProjectCardProps) {
  const navigate = useNavigate()

  const complexityStars = project.complexity
    ? '★'.repeat(project.complexity) + '☆'.repeat(5 - project.complexity)
    : '—'

  return (
    <div
      className="bg-surface-light rounded-lg p-4 cursor-pointer hover:bg-surface-lighter transition-colors"
      onClick={() => navigate(`/projects/${project.id}`)}
    >
      <h3 className="font-semibold text-white mb-2">{project.name}</h3>

      <div className="flex flex-wrap gap-1 mb-3">
        {project.languages.map(lang => (
          <span key={lang} className="px-2 py-0.5 bg-accent/20 text-accent-light text-xs rounded">
            {lang}
          </span>
        ))}
        {project.frameworks.map(fw => (
          <span key={fw} className="px-2 py-0.5 bg-green-500/20 text-green-400 text-xs rounded">
            {fw}
          </span>
        ))}
      </div>

      {project.summary && (
        <p className="text-gray-400 text-sm mb-3 line-clamp-2">{project.summary}</p>
      )}

      <div className="flex justify-between items-center text-sm">
        <span className="text-yellow-500">{complexityStars}</span>
        <span className={`px-2 py-0.5 rounded text-xs ${
          project.status === 'complete' ? 'bg-green-500/20 text-green-400' :
          project.status === 'generating' ? 'bg-blue-500/20 text-blue-400' :
          project.status === 'error' ? 'bg-red-500/20 text-red-400' :
          'bg-gray-500/20 text-gray-400'
        }`}>
          {project.status}
        </span>
      </div>
    </div>
  )
}
```

**Step 3: Build Projects page**

Replace `src/pages/Projects.tsx`:
```typescript
import { useState } from 'react'
import { useProjects } from '../hooks/useProjects'
import { useSettings } from '../hooks/useSettings'
import ProjectCard from '../components/ProjectCard'
import Button from '../components/ui/Button'
import Select from '../components/ui/Select'

export default function Projects() {
  const { projects, loading, reload } = useProjects()
  const { settings } = useSettings()
  const [syncing, setSyncing] = useState(false)
  const [languageFilter, setLanguageFilter] = useState<string>('')
  const [frameworkFilter, setFrameworkFilter] = useState<string>('')

  const handleSync = async () => {
    if (!settings?.projectsDirectory) {
      alert('Please set a projects directory in Settings first')
      return
    }

    setSyncing(true)
    try {
      const result = await window.electronAPI.syncProjects(settings.projectsDirectory)
      if (result.added.length > 0) {
        alert(`Added ${result.added.length} new project(s)`)
      } else {
        alert('No new projects found')
      }
      reload()
    } finally {
      setSyncing(false)
    }
  }

  // Collect all unique languages and frameworks for filters
  const allLanguages = [...new Set(projects.flatMap(p => p.languages))].sort()
  const allFrameworks = [...new Set(projects.flatMap(p => p.frameworks))].sort()

  // Apply filters
  const filteredProjects = projects.filter(p => {
    if (languageFilter && !p.languages.includes(languageFilter)) return false
    if (frameworkFilter && !p.frameworks.includes(frameworkFilter)) return false
    return true
  })

  if (loading) {
    return <div className="text-gray-400">Loading projects...</div>
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold">Projects</h2>
        <Button onClick={handleSync} disabled={syncing}>
          {syncing ? 'Scanning...' : 'Sync Projects'}
        </Button>
      </div>

      {projects.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-gray-400 mb-4">No projects found</p>
          <p className="text-sm text-gray-500">
            Set your projects directory in Settings, then click "Sync Projects"
          </p>
        </div>
      ) : (
        <>
          <div className="flex gap-4 mb-6">
            <Select
              label="Language"
              value={languageFilter}
              onChange={e => setLanguageFilter(e.target.value)}
              options={[
                { value: '', label: 'All Languages' },
                ...allLanguages.map(l => ({ value: l, label: l }))
              ]}
            />
            <Select
              label="Framework"
              value={frameworkFilter}
              onChange={e => setFrameworkFilter(e.target.value)}
              options={[
                { value: '', label: 'All Frameworks' },
                ...allFrameworks.map(f => ({ value: f, label: f }))
              ]}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredProjects.map(project => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>

          {filteredProjects.length === 0 && (
            <p className="text-gray-400 text-center py-8">
              No projects match the current filters
            </p>
          )}
        </>
      )}
    </div>
  )
}
```

**Step 4: Add project detail route**

Update `src/App.tsx` to add the route:
```typescript
import ProjectDetail from './pages/ProjectDetail'

// In routes:
<Route path="projects/:id" element={<ProjectDetail />} />
```

Create `src/pages/ProjectDetail.tsx` (placeholder):
```typescript
import { useParams } from 'react-router-dom'

export default function ProjectDetail() {
  const { id } = useParams()

  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Project Detail</h2>
      <p className="text-gray-400">Project ID: {id}</p>
    </div>
  )
}
```

**Step 5: Verify project browser works**

Run: `npm run dev:electron`
Set projects directory in Settings
Click Sync Projects
Expected: Project cards appear with language/framework tags

**Step 6: Commit**

```bash
git add -A
git commit -m "feat: implement project browser with filtering"
```

---

## Phase 5: Project Lesson View

### Task 5.1: Create Lesson Viewer Component

**Files:**
- Modify: `src/pages/ProjectDetail.tsx`
- Create: `src/components/FileTree.tsx`
- Create: `src/components/LessonViewer.tsx`
- Create: `electron/ipc/filesystem-handlers.ts`

**Step 1: Create filesystem handlers**

Create `electron/ipc/filesystem-handlers.ts`:
```typescript
import { ipcMain } from 'electron'
import fs from 'fs'
import path from 'path'

interface FileNode {
  name: string
  path: string
  type: 'file' | 'directory'
  children?: FileNode[]
}

function buildFileTree(dirPath: string, depth = 0, maxDepth = 4): FileNode[] {
  if (depth >= maxDepth) return []

  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })
    const nodes: FileNode[] = []

    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue

      const fullPath = path.join(dirPath, entry.name)

      if (entry.isDirectory()) {
        nodes.push({
          name: entry.name,
          path: fullPath,
          type: 'directory',
          children: buildFileTree(fullPath, depth + 1, maxDepth)
        })
      } else {
        nodes.push({
          name: entry.name,
          path: fullPath,
          type: 'file'
        })
      }
    }

    // Sort: directories first, then files, alphabetically
    return nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1
      return a.name.localeCompare(b.name)
    })
  } catch {
    return []
  }
}

export function registerFilesystemHandlers() {
  ipcMain.handle('fs:getFileTree', (_, dirPath: string) => {
    return buildFileTree(dirPath)
  })

  ipcMain.handle('fs:readFile', (_, filePath: string) => {
    try {
      return fs.readFileSync(filePath, 'utf-8')
    } catch {
      return null
    }
  })

  ipcMain.handle('fs:fileExists', (_, filePath: string) => {
    return fs.existsSync(filePath)
  })
}
```

**Step 2: Register handlers**

Update `electron/main.ts`:
```typescript
import { registerFilesystemHandlers } from './ipc/filesystem-handlers'

// In app.whenReady():
registerFilesystemHandlers()
```

**Step 3: Update preload**

Add to `electron/preload.ts`:
```typescript
getFileTree: (path: string) => ipcRenderer.invoke('fs:getFileTree', path),
readFile: (path: string) => ipcRenderer.invoke('fs:readFile', path),
fileExists: (path: string) => ipcRenderer.invoke('fs:fileExists', path),
```

**Step 4: Update types**

Add to `src/types/electron.d.ts`:
```typescript
interface FileNode {
  name: string
  path: string
  type: 'file' | 'directory'
  children?: FileNode[]
}

// In electronAPI:
getFileTree: (path: string) => Promise<FileNode[]>
readFile: (path: string) => Promise<string | null>
fileExists: (path: string) => Promise<boolean>
```

**Step 5: Create FileTree component**

Create `src/components/FileTree.tsx`:
```typescript
import { useState } from 'react'

interface FileNode {
  name: string
  path: string
  type: 'file' | 'directory'
  children?: FileNode[]
}

interface FileTreeProps {
  nodes: FileNode[]
  onFileSelect: (path: string) => void
  selectedPath?: string
}

function FileTreeNode({
  node,
  depth,
  onFileSelect,
  selectedPath
}: {
  node: FileNode
  depth: number
  onFileSelect: (path: string) => void
  selectedPath?: string
}) {
  const [expanded, setExpanded] = useState(depth < 2)

  const isSelected = node.path === selectedPath

  if (node.type === 'directory') {
    return (
      <div>
        <div
          className={`flex items-center gap-1 py-1 px-2 cursor-pointer hover:bg-surface-lighter rounded
            ${isSelected ? 'bg-surface-lighter' : ''}`}
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
          onClick={() => setExpanded(!expanded)}
        >
          <span className="text-gray-500">{expanded ? '▼' : '▶'}</span>
          <span className="text-gray-300">{node.name}</span>
        </div>
        {expanded && node.children && (
          <div>
            {node.children.map(child => (
              <FileTreeNode
                key={child.path}
                node={child}
                depth={depth + 1}
                onFileSelect={onFileSelect}
                selectedPath={selectedPath}
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      className={`py-1 px-2 cursor-pointer hover:bg-surface-lighter rounded
        ${isSelected ? 'bg-accent/20 text-accent-light' : 'text-gray-400'}`}
      style={{ paddingLeft: `${depth * 12 + 20}px` }}
      onClick={() => onFileSelect(node.path)}
    >
      {node.name}
    </div>
  )
}

export default function FileTree({ nodes, onFileSelect, selectedPath }: FileTreeProps) {
  return (
    <div className="text-sm">
      {nodes.map(node => (
        <FileTreeNode
          key={node.path}
          node={node}
          depth={0}
          onFileSelect={onFileSelect}
          selectedPath={selectedPath}
        />
      ))}
    </div>
  )
}
```

**Step 6: Create LessonViewer component**

Create `src/components/LessonViewer.tsx`:
```typescript
import { useEffect, useState } from 'react'

interface LessonViewerProps {
  lessonPath: string | null
  projectPath: string
}

export default function LessonViewer({ lessonPath, projectPath }: LessonViewerProps) {
  const [content, setContent] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      setLoading(true)

      // Try lesson file first, then README
      const pathsToTry = [
        lessonPath,
        `${projectPath}/LESSON.md`,
        `${projectPath}/README.md`
      ].filter(Boolean) as string[]

      for (const path of pathsToTry) {
        const exists = await window.electronAPI.fileExists(path)
        if (exists) {
          const text = await window.electronAPI.readFile(path)
          if (text) {
            setContent(text)
            setLoading(false)
            return
          }
        }
      }

      setContent(null)
      setLoading(false)
    }

    load()
  }, [lessonPath, projectPath])

  if (loading) {
    return <div className="text-gray-400 p-4">Loading lesson...</div>
  }

  if (!content) {
    return (
      <div className="text-gray-400 p-4">
        <p>No lesson file found for this project.</p>
        <p className="text-sm mt-2">Generate one using the Inbox, or create a LESSON.md file.</p>
      </div>
    )
  }

  // Simple markdown rendering (could use a proper library later)
  const renderMarkdown = (md: string) => {
    return md.split('\n').map((line, i) => {
      if (line.startsWith('# ')) {
        return <h1 key={i} className="text-2xl font-bold mt-6 mb-4">{line.slice(2)}</h1>
      }
      if (line.startsWith('## ')) {
        return <h2 key={i} className="text-xl font-semibold mt-5 mb-3">{line.slice(3)}</h2>
      }
      if (line.startsWith('### ')) {
        return <h3 key={i} className="text-lg font-medium mt-4 mb-2">{line.slice(4)}</h3>
      }
      if (line.startsWith('- ')) {
        return <li key={i} className="ml-4">{line.slice(2)}</li>
      }
      if (line.startsWith('```')) {
        return null // Skip code fence markers for now
      }
      if (line.trim() === '') {
        return <br key={i} />
      }
      return <p key={i} className="mb-2">{line}</p>
    })
  }

  return (
    <div className="prose prose-invert max-w-none p-4">
      {renderMarkdown(content)}
    </div>
  )
}
```

**Step 7: Build full ProjectDetail page**

Replace `src/pages/ProjectDetail.tsx`:
```typescript
import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import type { Project } from '../types/database'
import FileTree from '../components/FileTree'
import LessonViewer from '../components/LessonViewer'
import Button from '../components/ui/Button'

interface FileNode {
  name: string
  path: string
  type: 'file' | 'directory'
  children?: FileNode[]
}

export default function ProjectDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [project, setProject] = useState<Project | null>(null)
  const [fileTree, setFileTree] = useState<FileNode[]>([])
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [fileContent, setFileContent] = useState<string | null>(null)
  const [view, setView] = useState<'lesson' | 'code'>('lesson')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      if (!id) return

      setLoading(true)
      const p = await window.electronAPI.getProject(id)
      setProject(p)

      if (p) {
        const tree = await window.electronAPI.getFileTree(p.path)
        setFileTree(tree)
      }

      setLoading(false)
    }

    load()
  }, [id])

  useEffect(() => {
    async function loadFile() {
      if (!selectedFile) {
        setFileContent(null)
        return
      }

      const content = await window.electronAPI.readFile(selectedFile)
      setFileContent(content)
    }

    loadFile()
  }, [selectedFile])

  if (loading) {
    return <div className="text-gray-400">Loading project...</div>
  }

  if (!project) {
    return <div className="text-gray-400">Project not found</div>
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-4 mb-4">
        <button
          onClick={() => navigate('/projects')}
          className="text-gray-400 hover:text-white"
        >
          ← Back
        </button>
        <h2 className="text-2xl font-bold">{project.name}</h2>
        <div className="flex gap-2">
          {project.languages.map(lang => (
            <span key={lang} className="px-2 py-0.5 bg-accent/20 text-accent-light text-xs rounded">
              {lang}
            </span>
          ))}
        </div>
      </div>

      {/* View toggle */}
      <div className="flex gap-2 mb-4">
        <Button
          variant={view === 'lesson' ? 'primary' : 'secondary'}
          onClick={() => setView('lesson')}
        >
          Lesson
        </Button>
        <Button
          variant={view === 'code' ? 'primary' : 'secondary'}
          onClick={() => setView('code')}
        >
          Code
        </Button>
        {project.runCommand && (
          <Button variant="secondary" className="ml-auto">
            ▶ Run
          </Button>
        )}
      </div>

      {/* Main content */}
      <div className="flex-1 flex gap-4 min-h-0">
        {/* File tree sidebar */}
        <div className="w-64 bg-surface-light rounded-lg p-2 overflow-auto">
          <FileTree
            nodes={fileTree}
            onFileSelect={path => {
              setSelectedFile(path)
              setView('code')
            }}
            selectedPath={selectedFile || undefined}
          />
        </div>

        {/* Content area */}
        <div className="flex-1 bg-surface-light rounded-lg overflow-auto">
          {view === 'lesson' ? (
            <LessonViewer
              lessonPath={project.lessonFile}
              projectPath={project.path}
            />
          ) : (
            <div className="p-4">
              {fileContent ? (
                <pre className="text-sm text-gray-300 whitespace-pre-wrap font-mono">
                  {fileContent}
                </pre>
              ) : (
                <p className="text-gray-400">Select a file to view its contents</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
```

**Step 8: Verify project detail view works**

Run: `npm run dev:electron`
Sync projects, click on a project card
Expected: File tree on left, lesson/code view on right

**Step 9: Commit**

```bash
git add -A
git commit -m "feat: implement project detail view with file tree and lesson viewer"
```

---

## Remaining Phases (Summary)

The plan continues with these phases. Each follows the same granular task structure:

### Phase 6: Process Management
- Task 6.1: Create process spawning service
- Task 6.2: Build process registry with persistence
- Task 6.3: Add run/stop buttons to project detail
- Task 6.4: Create Running page with terminal view (xterm.js)
- Task 6.5: Handle app restart process re-attachment

### Phase 7: Inbox & Generation Pipeline
- Task 7.1: Build inbox thread list UI
- Task 7.2: Create new project idea form
- Task 7.3: Implement planner agent spawning
- Task 7.4: Build task queue with dependencies
- Task 7.5: Implement generator worker pool
- Task 7.6: Add reviewer agent integration
- Task 7.7: Build iteration loop with quality checks
- Task 7.8: Add checkpointing and resume logic

### Phase 8: RAG Chat System
- Task 8.1: Set up transformers.js for local embeddings
- Task 8.2: Create chunking service for code files
- Task 8.3: Build vector store with SQLite
- Task 8.4: Implement retrieval query pipeline
- Task 8.5: Create chat UI component
- Task 8.6: Wire up chat to Claude/Codex CLI
- Task 8.7: Add chat history persistence

### Phase 9: Learning Progress & Paths
- Task 9.1: Track project views and time spent
- Task 9.2: Aggregate concepts exposed
- Task 9.3: Build "suggested next" algorithm
- Task 9.4: Create dashboard stats display
- Task 9.5: Add concept map visualization

### Phase 10: Self-Documentation
- Task 10.1: Create app self-index on first launch
- Task 10.2: Detect app code changes
- Task 10.3: Trigger lesson regeneration on change

### Phase 11: Polish & Edge Cases
- Task 11.1: Add error boundaries and error states
- Task 11.2: Implement proper loading states
- Task 11.3: Add keyboard shortcuts
- Task 11.4: Handle edge cases (empty states, permissions)
- Task 11.5: Final testing and bug fixes

---

This plan provides the foundation (Phases 1-5) in full detail. Subsequent phases follow the same pattern. Each task is atomic, testable, and commits independently.
