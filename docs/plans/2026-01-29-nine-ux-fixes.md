# Nine UX Fixes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix 9 user-reported issues spanning process management, terminal UX, lesson rendering, and project naming.

**Architecture:** These are independent fixes across the renderer (LessonViewer, TerminalView, Running page), the main process (process-manager, generation-service), and the database schema (projects table). No shared state between fixes, so they can be implemented in any order.

**Tech Stack:** React 19, xterm.js v6, Shiki syntax highlighter, Electron IPC, SQLite (better-sqlite3), DOMPurify

---

### Task 1: Show project name on Running Processes page

The Running page shows only the command (e.g., `npm run dev`) with no indication of which project it belongs to. `ProcessRecord` has a `projectId` field — use it to fetch and display the project name.

**Files:**
- Modify: `src/pages/Running.tsx`

**Step 1: Fetch project names for running processes**

In `Running.tsx`, after loading processes, fetch the project name for each process. Add a state map and fetch in `loadProcesses`:

```tsx
const [projectNames, setProjectNames] = useState<Record<string, string>>({})

const loadProcesses = useCallback(async () => {
  try {
    const allProcesses = await window.electronAPI.getRunningProcesses()
    setProcesses(allProcesses)

    // Fetch project names for all processes
    const names: Record<string, string> = {}
    for (const proc of allProcesses) {
      if (proc.projectId) {
        try {
          const project = await window.electronAPI.getProject(proc.projectId)
          if (project) names[proc.projectId] = project.name
        } catch { /* ignore */ }
      }
    }
    setProjectNames(names)

    setSelectedProcessId(current => {
      if (!current && allProcesses.length > 0) return allProcesses[0].id
      if (current && allProcesses.some(p => p.id === current)) return current
      return allProcesses.length > 0 ? allProcesses[0].id : null
    })
  } catch (error) {
    console.error('Failed to load processes:', error)
  } finally {
    setLoading(false)
  }
}, [])
```

**Step 2: Display project name in tab buttons and card header**

In the tab button area (~line 118), replace the command display:

```tsx
<span className="max-w-[150px] truncate">
  {projectNames[proc.projectId] || proc.command.split('/').pop()?.split(' ')[0] || proc.command}
</span>
```

In the CardTitle (~line 161-162), show both project name and command:

```tsx
<CardTitle className="text-sm">
  {projectNames[selectedProc.projectId] || 'Project'}
</CardTitle>
<CardDescription className="text-xs mt-1 font-mono">
  {selectedProc.command} | PID: {selectedProc.pid} | CWD: {selectedProc.cwd}
</CardDescription>
```

**Step 3: Verify**

Run `npm run dev:electron`, generate a project, run it, navigate to Running page. Confirm the project name is displayed instead of just the command.

**Step 4: Commit**

```bash
git add src/pages/Running.tsx
git commit -m "fix: show project name on running processes page"
```

---

### Task 2: Fix process stop not killing child process trees

`processManager.kill()` sends `SIGTERM` to the parent process only. Because processes are spawned with `detached: true`, child processes (like the Vite dev server) survive and keep the port occupied. Use negative PID to kill the entire process group.

**Files:**
- Modify: `electron/services/process-manager.ts`

**Step 1: Kill process group instead of single process**

In `process-manager.ts`, modify the `kill` method to kill the process group using negative PID:

```typescript
kill(id: string): boolean {
  const info = this.processInfo.get(id)
  if (!info) return false

  const proc = this.processes.get(id)
  if (proc && proc.pid) {
    // Kill the entire process group (negative PID) since we spawn with detached: true
    try {
      process.kill(-proc.pid, 'SIGTERM')
    } catch {
      // Fallback to killing just the process
      try { proc.kill('SIGTERM') } catch { /* already exited */ }
    }
    this.processes.delete(id)
  } else if (info.pid) {
    // Fallback to PID-based killing for reattached processes
    try {
      process.kill(-info.pid, 'SIGTERM')
    } catch {
      try { process.kill(info.pid, 'SIGTERM') } catch { /* already exited */ }
    }
  }

  info.status = 'stopped'

  // Clean up poll interval if exists
  const pollInterval = this.pollIntervals.get(id)
  if (pollInterval) {
    clearInterval(pollInterval)
    this.pollIntervals.delete(id)
  }

  return true
}
```

Also update `killByPid` for consistency:

```typescript
killByPid(pid: number): boolean {
  try {
    process.kill(-pid, 'SIGTERM')
    return true
  } catch {
    try {
      process.kill(pid, 'SIGTERM')
      return true
    } catch {
      return false
    }
  }
}
```

**Step 2: Verify**

Run a project (e.g., Vite dev server), confirm it occupies a port. Click Stop. Confirm the port is released (`lsof -i :5176` returns nothing).

**Step 3: Commit**

```bash
git add electron/services/process-manager.ts
git commit -m "fix: kill entire process group when stopping processes"
```

---

### Task 3: Make URLs clickable in terminal output

Install the `@xterm/addon-web-links` package and load it in `TerminalView.tsx`. This addon automatically detects URLs in terminal output and makes them clickable.

**Files:**
- Modify: `src/components/TerminalView.tsx`
- Modify: `package.json` (via npm install)

**Step 1: Install the addon**

```bash
npm install @xterm/addon-web-links
```

**Step 2: Load the addon in TerminalView**

In `TerminalView.tsx`, add the import and load it alongside the FitAddon:

```tsx
import { WebLinksAddon } from '@xterm/addon-web-links'
```

In the terminal initialization effect (after `terminal.loadAddon(fit)`), add:

```tsx
const webLinks = new WebLinksAddon((_event, uri) => {
  window.open(uri, '_blank')
})
terminal.loadAddon(webLinks)
```

Note: In Electron, `window.open` opens the URL in the user's default browser via `shell.openExternal` if properly configured. If not, use `window.electronAPI.openExternal(uri)` and add a corresponding IPC handler.

**Step 3: Verify IPC for opening external URLs**

Check if `openExternal` exists in preload. If not, add it:

In `electron/preload.ts`:
```typescript
openExternal: (url: string) => ipcRenderer.invoke('shell:openExternal', url)
```

In `electron/main.ts` or a handler file:
```typescript
ipcMain.handle('shell:openExternal', (_event, url: string) => {
  // Only allow http/https URLs
  if (url.startsWith('http://') || url.startsWith('https://')) {
    shell.openExternal(url)
  }
})
```

Then use `window.electronAPI.openExternal(uri)` in the WebLinksAddon handler instead of `window.open`.

**Step 4: Verify**

Run a project that outputs a localhost URL. Confirm the URL is underlined/clickable in the terminal and opens in the default browser.

**Step 5: Commit**

```bash
git add package.json package-lock.json src/components/TerminalView.tsx electron/preload.ts electron/main.ts
git commit -m "feat: make URLs clickable in terminal output"
```

---

### Task 4: Add run instructions to lesson generation prompt

The lesson prompt doesn't tell Claude to include run instructions. The user doesn't know where the project folder is. Add instructions to the prompt and include the project path.

**Files:**
- Modify: `electron/services/generation-service.ts` (the `finalizeProject` method, around line 450)

**Step 1: Update the lesson prompt**

Replace the existing `lessonPrompt` in `finalizeProject`:

```typescript
const lessonPrompt = `Based on this project, create a LESSON.md file that teaches the key concepts.
The lesson should:
1. Introduce what the student will learn
2. Walk through the code file by file
3. Explain the key patterns and concepts
4. Include a "Running the Project" section with step-by-step instructions:
   - The project is located at: ${projectPath}
   - Include the exact terminal commands to install dependencies and run the project
   - Mention any prerequisites (Node.js version, etc.)
5. Include exercises and challenges
6. Provide a summary

Make it engaging and educational.

First, read the project files to understand what was created, then use the Write tool to create LESSON.md directly.`
```

**Step 2: Verify**

Generate a new project. Check the resulting LESSON.md for a "Running the Project" section with the correct path and commands.

**Step 3: Commit**

```bash
git add electron/services/generation-service.ts
git commit -m "feat: include run instructions with project path in generated lessons"
```

---

### Task 5: Fix HTML entity escaping in lesson viewer headings and text

The issue: `escapeHtml()` runs on every text node, converting `'` to `&#39;`. This is correct for building HTML strings. The problem is that `escapeHtml` is being applied to text that's then rendered via `dangerouslySetInnerHTML` — the entities show literally because they're double-escaped or the markdown content already has these entities.

Actually, looking more carefully: the real issue is that inline formatting regexes (bold, italic, inline code, links) at lines 131-157 call `escapeHtml` on their captured groups, but these captured groups were ALREADY escaped when the line was processed at line 121. This causes double-escaping: `'` → `&#39;` (from line 121) → `&amp;#39;` (from line 131+).

**Files:**
- Modify: `src/components/LessonViewer.tsx`

**Step 1: Fix the double-escaping**

The inline replacements at lines 131-136 operate on already-escaped HTML. Remove the `escapeHtml` calls from the inline replacement callbacks since the text was already escaped when the paragraph/heading was created:

```typescript
// These operate on already-escaped HTML, so don't re-escape the captured text
html = html.replace(/`([^`]+)`/g, (_match, code) => `<code class="bg-secondary px-1.5 py-0.5 rounded text-sm font-mono">${code}</code>`)

html = html.replace(/\*\*([^*]+)\*\*/g, (_match, text) => `<strong class="font-semibold text-foreground">${text}</strong>`)

html = html.replace(/\*([^*]+)\*/g, (_match, text) => `<em>${text}</em>`)
```

Similarly for the link regex at line 140:
```typescript
html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, linkText, href) => {
  if (href.startsWith('http://') || href.startsWith('https://')) {
    return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="text-primary underline">${linkText}</a>`
  }
  // ... rest of file link handling, remove escapeHtml from filePath and linkText
})
```

**Step 2: Verify**

Load a lesson containing apostrophes (e.g., "What's Happening"). Confirm it renders as `What's Happening`, not `What&#39;s Happening`.

**Step 3: Commit**

```bash
git add src/components/LessonViewer.tsx
git commit -m "fix: remove double HTML entity escaping in lesson viewer"
```

---

### Task 6: Add visual distinction to syntax-highlighted code blocks

Shiki-highlighted code blocks have `background-color: transparent !important` in `index.css`, so they blend into the page. Plain code blocks use `bg-secondary` and look fine. Apply the same container styling to highlighted blocks.

**Files:**
- Modify: `src/components/LessonViewer.tsx`

**Step 1: Wrap highlighted code in a styled container**

In `parseCodeBlocks`, when Shiki highlighting succeeds (line 48-49 area), wrap the output in the same container as plain code blocks:

```typescript
if (codeBlockLang) {
  try {
    const highlighted = await highlightCode(code, 'file.' + codeBlockLang)
    highlightedHtml = `<pre class="bg-secondary rounded-lg p-4 my-4 overflow-x-auto">${highlighted}</pre>`
  } catch (error) {
    console.error('Failed to highlight code block:', error)
    highlightedHtml = PLAIN_CODE_TEMPLATE(code)
  }
}
```

**Step 2: Verify the CSS doesn't conflict**

The existing `.shiki pre { @apply m-0 p-0; }` in `index.css` resets Shiki's inner `<pre>` margins. Since we're wrapping in our own `<pre>`, the inner Shiki `<pre>` will just reset its own padding which is fine. The outer `<pre>` provides the visible container.

However, check that the `.shiki` class's `background-color: transparent !important` doesn't override the outer `<pre>`. Since the `.shiki` class is on a child element, it only makes the inner element transparent, not the wrapper. This should work.

**Step 3: Verify**

Load a lesson with both plain (```` ``` ````) and language-specific (```` ```tsx ````) code blocks. Both should have the same dark background container with rounded corners and padding.

**Step 4: Commit**

```bash
git add src/components/LessonViewer.tsx
git commit -m "fix: add background container to syntax-highlighted code blocks"
```

---

### Task 7: Use Claude-generated project name as display name

The planner prompt already asks for a `"name"` field in its JSON output (line 213: `"name": "project name"`), but it's never used — the project is named by `generateProjectName()` which creates slugs like `simple-counter-using-mkxc7eva`. Use the planner's name to update the project's display name after parsing the plan.

**Files:**
- Modify: `electron/services/generation-service.ts`

**Step 1: Update project name from planner output**

After the plan is parsed in `runPlanner` (~line 258), if the plan has a `name` field, update the project name:

```typescript
log('runPlanner', 'Plan parsed successfully', { taskCount: plan.tasks.length })

// Update project with AI-generated name if available
if (plan.name) {
  const thread = threadsRepo.getThreadById(threadId)
  if (thread?.projectId) {
    projectsRepo.updateProject(thread.projectId, { name: plan.name })
    log('runPlanner', 'Updated project name', { name: plan.name })
  }
}
```

Do the same in `runPlannerWithGuidance` if that path also parses a plan with a `name` field.

**Step 2: Verify the planner prompt asks for a good name**

The existing prompt says `"name": "project name"` which is vague. Make the description clearer:

In the planner prompt (~line 213), change the example:
```
"name": "A descriptive, human-readable project title (e.g., 'React Counter with State Management')",
```

Similarly update `runPlannerWithGuidance` if it has its own prompt.

**Step 3: Verify**

Generate a new project. Confirm the project card shows a descriptive name like "React Counter App" instead of `simple-counter-using-mkxc7eva`. The filesystem directory name stays the slug (that's fine).

**Step 4: Commit**

```bash
git add electron/services/generation-service.ts
git commit -m "feat: use AI-generated display name for projects"
```

---

### Task 8: Add GFM table rendering to lesson viewer

The custom markdown parser doesn't handle tables. Add table parsing to `renderMarkdown` in `LessonViewer.tsx`. Tables are pipe-delimited rows with a separator row (`| --- | --- |`).

**Files:**
- Modify: `src/components/LessonViewer.tsx`

**Step 1: Add table parsing to renderMarkdown**

Add a table accumulation state machine before the existing line processing loop. Detect table rows (lines starting with `|`) and separator rows. Accumulate consecutive table lines, then render them as an HTML `<table>` when the table ends.

In `renderMarkdown`, replace the loop body with table-aware logic:

```typescript
let tableLines: string[] = []

for (const line of parsedLines) {
  // Check if this line is a table row
  const isTableRow = line.trimStart().startsWith('|') && line.trimEnd().endsWith('|')

  if (isTableRow) {
    tableLines.push(line)
    continue
  }

  // If we were accumulating table lines and hit a non-table line, flush the table
  if (tableLines.length > 0) {
    htmlParts.push(renderTable(tableLines))
    tableLines = []
    previousLineWasEmpty = false
  }

  // ... existing line processing (headings, lists, paragraphs, etc.)
}

// Flush any remaining table at end of content
if (tableLines.length > 0) {
  htmlParts.push(renderTable(tableLines))
}
```

Add the `renderTable` helper function:

```typescript
function renderTable(lines: string[]): string {
  const rows = lines.map(line =>
    line.split('|').slice(1, -1).map(cell => cell.trim())
  )

  // Skip separator rows (contain only dashes, colons, spaces)
  const dataRows = rows.filter(row =>
    !row.every(cell => /^[-:\s]+$/.test(cell))
  )

  if (dataRows.length === 0) return ''

  const headerRow = dataRows[0]
  const bodyRows = dataRows.slice(1)

  let html = '<table class="w-full my-4 text-sm border-collapse">'
  html += '<thead><tr>'
  for (const cell of headerRow) {
    html += `<th class="border border-border px-3 py-2 text-left font-semibold text-foreground bg-secondary">${escapeHtml(cell)}</th>`
  }
  html += '</tr></thead>'

  if (bodyRows.length > 0) {
    html += '<tbody>'
    for (const row of bodyRows) {
      html += '<tr>'
      for (const cell of row) {
        html += `<td class="border border-border px-3 py-2 text-muted-foreground">${escapeHtml(cell)}</td>`
      }
      html += '</tr>'
    }
    html += '</tbody>'
  }

  html += '</table>'
  return html
}
```

**Step 2: Update DOMPurify allowed tags**

Add `table`, `thead`, `tbody`, `tr`, `th`, `td` to the `ALLOWED_TAGS` array in the `DOMPurify.sanitize` call:

```typescript
ALLOWED_TAGS: ['h1', 'h2', 'h3', 'p', 'br', 'ul', 'li', 'pre', 'code', 'strong', 'em', 'span', 'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
```

**Step 3: Verify**

Load a lesson containing a markdown table. Confirm it renders as a styled HTML table with borders and header styling.

**Step 4: Commit**

```bash
git add src/components/LessonViewer.tsx
git commit -m "feat: render GFM tables in lesson viewer"
```

---

### Task 9: Fix backticks inside code blocks causing nested scrollable regions

The inline code regex (line 131) runs on the full HTML string including code blocks. A backtick inside a `<pre>` block gets matched by the `` `([^`]+)` `` regex and wrapped in `<code>`, creating a nested `<code>` inside `<pre><code>`. This creates an independently scrollable element.

**Files:**
- Modify: `src/components/LessonViewer.tsx`

**Step 1: Skip code blocks when applying inline formatting**

The inline replacements (lines 131-157) currently run on the entire HTML string. They need to skip content inside `<pre>...</pre>` blocks. Split the HTML into segments, apply inline formatting only to non-code segments, then rejoin:

```typescript
// Apply inline formatting only outside <pre> blocks
function applyInlineFormatting(html: string): string {
  // Split on <pre> blocks to avoid modifying code content
  const segments = html.split(/(<pre[\s\S]*?<\/pre>)/g)

  return segments.map(segment => {
    // Skip <pre> blocks entirely
    if (segment.startsWith('<pre')) return segment

    // Apply inline formatting to non-code segments
    let formatted = segment

    // Inline code (must come before bold/italic to avoid conflicts)
    formatted = formatted.replace(/`([^`]+)`/g, (_match, code) =>
      `<code class="bg-secondary px-1.5 py-0.5 rounded text-sm font-mono">${code}</code>`)

    // Bold
    formatted = formatted.replace(/\*\*([^*]+)\*\*/g, (_match, text) =>
      `<strong class="font-semibold text-foreground">${text}</strong>`)

    // Italic
    formatted = formatted.replace(/\*([^*]+)\*/g, (_match, text) =>
      `<em>${text}</em>`)

    // Links
    formatted = formatted.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, linkText, href) => {
      if (href.startsWith('http://') || href.startsWith('https://')) {
        return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="text-primary underline">${linkText}</a>`
      }
      const lineMatch = href.match(/#L(\d+)$/)
      const filePath = lineMatch ? href.slice(0, href.lastIndexOf('#L')) : href
      const lineNumber = lineMatch ? lineMatch[1] : null
      const dataAttrs = lineNumber
        ? `data-file-path="${filePath}" data-line="${lineNumber}"`
        : `data-file-path="${filePath}"`
      return `<a href="#" ${dataAttrs} class="text-primary underline file-link">${linkText}</a>`
    })

    return formatted
  }).join('')
}
```

Then replace lines 127-157 in `renderMarkdown` with:

```typescript
let html = htmlParts.join('\n')
html = html.replace(/(<li.*<\/li>\n)+/g, (match) => `<ul class="mb-4 list-disc list-inside space-y-1">${match}</ul>`)
html = applyInlineFormatting(html)
```

**Step 2: Verify**

Load a lesson where a code block contains backticks (e.g., template literals in JavaScript). Confirm the code block renders as a single scrollable unit without nested scrollable regions.

**Step 3: Commit**

```bash
git add src/components/LessonViewer.tsx
git commit -m "fix: prevent inline formatting from modifying code block contents"
```

---

## Implementation Notes

- Tasks 5 and 9 both modify inline formatting in `LessonViewer.tsx` — implement them together to avoid merge conflicts. Task 9's `applyInlineFormatting` function subsumes Task 5's changes (since it removes the double-escaping as a side effect of restructuring).
- Task 8 also modifies `LessonViewer.tsx` — coordinate with Tasks 5/9.
- Tasks 1, 2, 3, 4, 7 are fully independent and can be done in any order.
- Task 6 is a small CSS/template change in `LessonViewer.tsx` but doesn't conflict with the other lesson viewer changes.

## Suggested implementation order

1. **Task 2** (process stop) — most impactful bug fix
2. **Task 7** (project names) — quick, high-visibility improvement
3. **Task 1** (process page display) — depends on having good project names
4. **Task 3** (clickable URLs) — new feature, npm install required
5. **Tasks 5+9** (entity escaping + backtick nesting) — do together, same area
6. **Task 8** (tables) — same file, builds on refactored inline formatting
7. **Task 6** (code block styling) — small CSS fix
8. **Task 4** (lesson run instructions) — prompt change, verify with new generation
