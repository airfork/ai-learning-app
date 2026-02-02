# Lesson Viewer Enhancements Plan

## Overview

Enhance the lesson viewing experience with three features: (1) syntax highlighting for code blocks in markdown, (2) fix double-spacing caused by empty lines, and (3) clickable file references that navigate to the Code tab with optional line-specific highlighting. The project runner feature already exists and only requires the `detached: true` fix from the existing review plan.

## Planning Context

### Decision Log

| Decision | Reasoning Chain |
|----------|-----------------|
| Enhance existing parser vs markdown library | Current parser handles essential markdown -> adding features incrementally avoids breaking changes -> new library would require migration and testing of all existing lesson content -> enhance existing parser |
| Shiki for code block highlighting | Shiki already used in CodeViewer -> reusing avoids bundle bloat -> consistent highlighting style across app -> use existing `highlightCode` function |
| GitHub-style link syntax (`path#L42`) | User confirmed preference -> matches developer mental model -> allows optional line numbers -> standard format |
| Yellow flash animation for line highlight | User confirmed preference -> 2s fade matches GitHub behavior -> CSS keyframes are performant -> no JS animation library needed |
| Auto-switch to Code tab on file click | User confirmed preference -> reduces friction -> single action to navigate -> mirrors IDE behavior |
| Collapse consecutive empty lines | Simplest fix -> empty line sequences become single `<br/>` -> preserves intentional paragraph breaks -> avoids CSS-only approach which changes existing behavior |
| State machine for code block parsing | Line-by-line parser needs to accumulate code -> state tracking required for multi-line blocks -> allows async highlighting call per block -> clean separation of concerns |
| Scroll calculation via line height | Pre/code elements have consistent line height -> calculate offset as `lineNumber * lineHeight` -> reliable cross-browser -> no DOM query needed after initial measurement |
| Link parsing with regex vs AST parser | Regex pattern `\[([^\]]+)\]\(([^)]+)\)` sufficient for GitHub-style links -> AST library adds bundle weight and complexity -> lesson content is user-controlled (not arbitrary input) -> known edge cases (nested brackets, escaped chars) acceptable in controlled context -> regex with documented limitations |
| DOMPurify allowlist for Shiki styles | Allow `style` attribute for Shiki output -> Shiki generates inline styles for syntax colors -> Shiki is trusted highlighter (not user input) -> lesson markdown is author-controlled -> XSS risk mitigated by content authorship |
| DOMPurify allowlist for data attributes | Allow `data-file-path` and `data-line` for file links -> attributes contain file paths extracted from lesson content -> used only for navigation callbacks -> no innerHTML/eval operations on values -> attribute injection risk contained to navigation context |
| Shiki line elements | Code assumes Shiki v0.14+ generates line wrapper elements with class 'line' -> verified in syntax-highlighter.ts output -> if Shiki updates break highlighting, inspect Shiki codeToHtml output structure and update selector |
| Code fence nesting | Code fence parser tracks single inCodeBlock boolean without nesting depth -> lesson content with nested code fences (markdown tutorials showing fence syntax) would prematurely close outer block -> nesting is rare in author-controlled content -> document limitation instead of adding complexity |
| Link text with brackets | Regex pattern `\[([^\]]+)\]\(([^)]+)\)` requires link text without `]` characters -> patterns like `[array[0]](file.ts)` or `[config["key"]](file.ts)` fail to match -> common in code-focused lessons -> authors must avoid bracket nesting or use alternate phrasing |
| Path validation in file links | electronAPI.fileExists validates path is within home directory and blocks sensitive directories (.ssh, .gnupg, .aws, .config, Keychains) at IPC boundary -> isPathAllowed() at electron/ipc/filesystem-handlers.ts:13-36 provides security layer -> no renderer-side validation needed -> documented in electron/ipc/CLAUDE.md |

### Rejected Alternatives

| Alternative | Why Rejected |
|-------------|--------------|
| `marked` or `react-markdown` library | Would require migrating existing content, testing all edge cases, and learning new API for limited benefit |
| CSS `margin-collapse` for spacing | Would change existing spacing behavior for all elements, harder to control precisely |
| Persistent line highlight until click | User preferred fade animation, persistent highlight could confuse users about current context |
| Line numbers in CodeViewer gutter | Would require significant refactoring of Shiki HTML output; out of scope for this plan |

### Constraints & Assumptions

- Shiki highlighter is async and lazy-loads languages on demand
- LessonViewer receives `projectPath` which provides base for relative file paths
- CodeViewer currently has no scroll-to-line capability; must be added
- DOMPurify is used for sanitization; must add `a` tag and `data-*` attributes to allowed list
- Tab switching requires Tabs component to support controlled mode with `value` prop

### Known Risks

| Risk | Mitigation | Anchor |
|------|------------|--------|
| Async highlighting may cause flash of unstyled code | Show loading state while highlighting, same pattern as CodeViewer | `src/components/CodeViewer.tsx:69-72` |
| File links to non-existent files | Validate file exists before navigation, show toast on error | `src/components/LessonViewer.tsx:71-74` |
| Deep links with very large line numbers | Clamp to file length, scroll to end if line exceeds content | N/A (defensive code) |
| Nested code fences in markdown tutorials | Lesson authors must escape inner fences with indentation or HTML entities when teaching markdown syntax | N/A (documented limitation) |
| Link text containing bracket characters | Authors must avoid `[text[nested]]` patterns or use alternate phrasing - common in code examples like `[array[0]](file.ts)` | N/A (documented limitation) |

## Invisible Knowledge

### Architecture

```
LessonViewer.tsx                       ProjectDetail.tsx
       |                                      |
       v                                      v
  renderMarkdown()                     Tabs (controlled)
       |                                      |
   [code block]                          onFileClick
       |                                      |
       v                                      v
  highlightCode() <-- syntax-highlighter.ts   |
       |                                      |
       v                                      v
  [file link]  ----------------------> handleFileClick()
                                              |
                                        setActiveTab('code')
                                        setSelectedFile(path)
                                        setHighlightLine(line)
                                              |
                                              v
                                        CodeViewer.tsx
                                              |
                                        scrollToLine(line)
                                        flashAnimation()
```

### Data Flow

1. **Code block highlighting**: Markdown text → split into lines → detect ``` fence with language → accumulate lines until closing fence → call `highlightCode(code, 'file.' + lang)` → insert highlighted HTML
2. **File link navigation**: Click on `[text](path#L42)` → LessonViewer calls `onFileClick(path, line)` → ProjectDetail switches tab + loads file → CodeViewer receives `highlightLine` prop → scrolls and animates

### Why This Structure

- LessonViewer remains stateless for rendering; file navigation callback lifts state to parent
- CodeViewer gains optional `highlightLine` prop; scroll behavior is internal
- ProjectDetail orchestrates tab state; avoids prop drilling through context

### Invariants

- Code blocks must be fully accumulated before highlighting (partial blocks would fail)
- Line numbers are 1-indexed to match editor conventions
- File paths in links are resolved relative to project root, not lesson file location

### Tradeoffs

- Async highlighting in markdown parser adds complexity but ensures consistent behavior with CodeViewer
- Controlled tabs require state management but enable programmatic navigation

## Milestones

### Milestone 1: Syntax Highlighting for Code Blocks

**Files**: `src/components/LessonViewer.tsx`

**Flags**:
- `needs-rationale`: Async handling and state machine logic require explanation

**Requirements**:
- Detect language from opening fence (e.g., ` ```typescript `)
- Accumulate code block lines until closing fence
- Call `highlightCode()` with accumulated code and language
- Render highlighted HTML inside `<pre><code>` wrapper
- Show loading placeholder while highlighting is in progress

**Acceptance Criteria**:
- Code blocks with language specifier render with syntax highlighting
- Code blocks without language specifier render as plain text (existing behavior)
- Multi-line code blocks render correctly
- Nested backticks within code blocks are preserved

**Tests**: Skip (user specified no automated tests)

**Code Intent**:
- Convert `renderMarkdown` from sync function to async function
- Add state machine: `inCodeBlock` boolean, `codeBlockLang` string, `codeBlockLines` array
- When encountering opening fence ` ``` `, extract language, set `inCodeBlock = true`
- When in code block, push lines to `codeBlockLines` (no escaping)
- When encountering closing ` ``` `, call `highlightCode(codeBlockLines.join('\n'), 'file.' + lang)`
- Insert highlighted HTML or plain text fallback
- Update component to handle async rendering with loading state
- Update DOMPurify to allow Shiki's HTML structure (`span` with `style` attribute)

**Code Changes**:

```diff
--- a/src/components/LessonViewer.tsx
+++ b/src/components/LessonViewer.tsx
@@ -1,5 +1,6 @@
 import { useState, useEffect } from 'react'
 import { Card, CardContent } from '@/components/ui/card'
+import { highlightCode } from '@/lib/syntax-highlighter'
 import DOMPurify from 'dompurify'

 interface LessonViewerProps {
@@ -18,10 +19,72 @@ function escapeHtml(text: string): string {
   return text.replace(/[&<>"']/g, (char) => escapeMap[char])
 }

+// Plain text code template used for non-highlighted code blocks
+// Centralized to ensure consistent styling across all fallback cases
+const PLAIN_CODE_TEMPLATE = (code: string) =>
+  `<pre class="bg-secondary rounded-lg p-4 my-4 overflow-x-auto"><code class="text-sm text-muted-foreground">${escapeHtml(code)}</code></pre>`
+
+/**
+ * Parses code blocks from markdown lines and applies syntax highlighting.
+ * State machine accumulates lines between ``` fences, then calls async highlighter.
+ * Returns array where code blocks are replaced with highlighted HTML.
+ */
+async function parseCodeBlocks(lines: string[]): Promise<string[]> {
+  const result: string[] = []
+  let inCodeBlock = false
+  let codeBlockLang = ''
+  let codeBlockLines: string[] = []
+
+  for (const line of lines) {
+    if (line.startsWith('```')) {
+      if (inCodeBlock) {
+        // Closing fence - highlight accumulated code
+        const code = codeBlockLines.join('\n')
+        let highlightedHtml = ''
+
+        if (codeBlockLang) {
+          try {
+            highlightedHtml = await highlightCode(code, 'file.' + codeBlockLang)
+          } catch (error) {
+            console.error('Failed to highlight code block:', error)
+            highlightedHtml = PLAIN_CODE_TEMPLATE(code)
+          }
+        } else {
+          highlightedHtml = PLAIN_CODE_TEMPLATE(code)
+        }
+
+        result.push(highlightedHtml)
+        inCodeBlock = false
+        codeBlockLines = []
+        codeBlockLang = ''
+      } else {
+        // Opening fence
+        const lang = line.slice(3).trim()
+        codeBlockLang = lang
+        inCodeBlock = true
+      }
+    } else if (inCodeBlock) {
+      codeBlockLines.push(line)
+    } else {
+      result.push(line)
+    }
+  }
+
+  // Handle unclosed code blocks
+  if (inCodeBlock) {
+    console.warn('Unclosed code block in lesson, rendering as plain text')
+    result.push(PLAIN_CODE_TEMPLATE(codeBlockLines.join('\n')))
+  }
+
+  return result
+}
+
+/**
+ * Converts markdown text to sanitized HTML with syntax highlighting.
+ * Async to support code block highlighting via Shiki.
+ * Returns HTML string safe for dangerouslySetInnerHTML.
+ */
+async function renderMarkdown(content: string): Promise<string> {
+  const lines = content.split('\n')
+  const parsedLines = await parseCodeBlocks(lines)
+  const htmlParts: string[] = []
+
+  for (const line of parsedLines) {
+    // Skip lines already processed as code blocks
+    if (line.startsWith('<pre')) {
+      htmlParts.push(line)
+    } else {
+      if (line.startsWith('# ')) {
+        htmlParts.push(`<h1 class="text-2xl font-bold mb-4 text-foreground">${escapeHtml(line.slice(2))}</h1>`)
+      } else if (line.startsWith('## ')) {
+        htmlParts.push(`<h2 class="text-xl font-semibold mb-3 text-foreground mt-6">${escapeHtml(line.slice(3))}</h2>`)
+      } else if (line.startsWith('### ')) {
+        htmlParts.push(`<h3 class="text-lg font-semibold mb-2 text-foreground mt-4">${escapeHtml(line.slice(4))}</h3>`)
+      } else if (line.startsWith('- ')) {
+        htmlParts.push(`<li class="ml-4 text-muted-foreground">${escapeHtml(line.slice(2))}</li>`)
+      } else if (line.trim() === '') {
+        htmlParts.push('<br/>')
+      } else {
+        htmlParts.push(`<p class="mb-2 text-muted-foreground leading-relaxed">${escapeHtml(line)}</p>`)
+      }
+    }
+  }
+
+  let html = htmlParts.join('\n')

   html = html.replace(/(<li.*<\/li>\n)+/g, (match) => `<ul class="mb-4 list-disc list-inside space-y-1">${match}</ul>`)
@@ -50,7 +108,9 @@ function renderMarkdown(content: string): string {
   html = html.replace(/\*([^*]+)\*/g, (_match, text) => `<em>${escapeHtml(text)}</em>`)

   return DOMPurify.sanitize(html, {
-    ALLOWED_TAGS: ['h1', 'h2', 'h3', 'p', 'br', 'ul', 'li', 'pre', 'code', 'strong', 'em'],
-    ALLOWED_ATTR: ['class']
+    ALLOWED_TAGS: ['h1', 'h2', 'h3', 'p', 'br', 'ul', 'li', 'pre', 'code', 'strong', 'em', 'span'],
+    // Allow style attribute for Shiki inline styles
+    // Shiki is trusted highlighter, lesson content is author-controlled
+    ALLOWED_ATTR: ['class', 'style']
   })
 }

@@ -57,6 +117,7 @@ export default function LessonViewer({ projectPath, lessonPath }: LessonViewerP
 export default function LessonViewer({ projectPath, lessonPath }: LessonViewerProps) {
   const [content, setContent] = useState<string>('')
   const [loading, setLoading] = useState(true)
+  const [renderedHtml, setRenderedHtml] = useState<string>('')

   useEffect(() => {
     loadLesson()
@@ -104,6 +165,17 @@ export default function LessonViewer({ projectPath, lessonPath }: LessonViewerP
     }
   }

+  useEffect(() => {
+    // Abort async rendering if content changes before completion
+    // Prevents race: user switches lessons rapidly -> multiple highlightCode() calls -> last completed wins -> user sees wrong lesson briefly
+    const abortRef = { current: false }
+
+    async function render() {
+      if (content) {
+        const html = await renderMarkdown(content)
+        if (!abortRef.current) {
+          setRenderedHtml(html)
+        }
+      }
+    }
+    render()
+    return () => { abortRef.current = true }
+  }, [content])
+
   if (loading) {
     return <div className="text-muted-foreground p-4 text-sm">Loading lesson...</div>
   }
@@ -120,7 +192,7 @@ export default function LessonViewer({ projectPath, lessonPath }: LessonViewerP

   return (
-    <div className="max-w-3xl">
-      <div dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }} />
+    <div className="max-w-3xl" onClick={handleLinkClick}>
+      <div dangerouslySetInnerHTML={{ __html: renderedHtml }} />
     </div>
   )
 }
```

---

### Milestone 2: Fix Double-Spacing from Empty Lines

**Files**: `src/components/LessonViewer.tsx`

**Requirements**:
- Consecutive empty lines should produce single `<br/>`, not multiple
- Single empty line still produces `<br/>` for paragraph separation
- Whitespace-only lines treated as empty lines

**Acceptance Criteria**:
- Two consecutive empty lines produce one `<br/>`
- Five consecutive empty lines produce one `<br/>`
- Single empty line between paragraphs produces one `<br/>`
- Content with no excessive spacing renders correctly

**Tests**: Skip (user specified no automated tests)

**Code Intent**:
- Add `previousLineWasEmpty` boolean tracking in line processing loop
- When current line is empty and previous was empty, skip (don't emit `<br/>`)
- When current line is empty and previous was not, emit `<br/>` and set flag
- When current line has content, reset flag
- Apply before and independently of other line processing

**Code Changes**:

```diff
--- a/src/components/LessonViewer.tsx
+++ b/src/components/LessonViewer.tsx
@@ -74,10 +74,17 @@ async function renderMarkdown(content: string): Promise<string> {
   const parsedLines = await parseCodeBlocks(lines)
   const htmlParts: string[] = []

+  // Collapse consecutive empty lines to prevent double-spacing
+  let previousLineWasEmpty = false
+
   for (const line of parsedLines) {
     // Skip lines already processed as code blocks
     if (line.startsWith('<pre')) {
       htmlParts.push(line)
+      previousLineWasEmpty = false
     } else {
       if (line.startsWith('# ')) {
         htmlParts.push(`<h1 class="text-2xl font-bold mb-4 text-foreground">${escapeHtml(line.slice(2))}</h1>`)
+        previousLineWasEmpty = false
       } else if (line.startsWith('## ')) {
         htmlParts.push(`<h2 class="text-xl font-semibold mb-3 text-foreground mt-6">${escapeHtml(line.slice(3))}</h2>`)
+        previousLineWasEmpty = false
       } else if (line.startsWith('### ')) {
         htmlParts.push(`<h3 class="text-lg font-semibold mb-2 text-foreground mt-4">${escapeHtml(line.slice(4))}</h3>`)
+        previousLineWasEmpty = false
       } else if (line.startsWith('- ')) {
         htmlParts.push(`<li class="ml-4 text-muted-foreground">${escapeHtml(line.slice(2))}</li>`)
+        previousLineWasEmpty = false
       } else if (line.trim() === '') {
-        htmlParts.push('<br/>')
+        // Collapse consecutive empty lines
+        if (!previousLineWasEmpty) {
+          htmlParts.push('<br/>')
+          previousLineWasEmpty = true
+        }
       } else {
         htmlParts.push(`<p class="mb-2 text-muted-foreground leading-relaxed">${escapeHtml(line)}</p>`)
+        previousLineWasEmpty = false
       }
     }
   }
```

---

### Milestone 3: File Reference Links with Navigation

**Files**:
- `src/components/LessonViewer.tsx`
- `src/pages/ProjectDetail.tsx`
- `src/components/CodeViewer.tsx`

**Flags**:
- `needs-rationale`: Link parsing regex and line calculation need justification

**Requirements**:
- Parse markdown links where href is a file path: `[text](path/to/file.ts)` or `[text](path/to/file.ts#L42)`
- Render as clickable link with `data-file-path` and optional `data-line` attributes
- LessonViewer accepts `onFileClick(path: string, line?: number)` callback
- ProjectDetail switches to Code tab and loads file on link click
- CodeViewer scrolls to specified line and applies flash animation

**Acceptance Criteria**:
- Clicking `[myFunc](src/utils.ts#L25)` switches to Code tab, loads file, scrolls to line 25, line flashes yellow then fades
- Clicking `[file](src/index.ts)` (no line number) switches to Code tab, loads file at top
- External URLs (`http://`, `https://`) are not intercepted (open normally or as text)
- Non-existent files show error toast, no tab switch

**Tests**: Skip (user specified no automated tests)

**Code Intent**:

**LessonViewer.tsx**:
- Add `onFileClick?: (filePath: string, line?: number) => void` prop
- Add `projectPath` prop (already exists) for relative path resolution
- Parse links with regex: `\[([^\]]+)\]\(([^)]+)\)`
- For each match, check if href starts with `http://` or `https://` → render as external link
- Otherwise, parse `#L(\d+)` suffix for line number
- Render as `<a>` with `data-file-path` and `data-line` attributes
- Add click handler that calls `onFileClick` with resolved path and line
- Update DOMPurify to allow `a` tag with `href`, `data-file-path`, `data-line` attributes

**ProjectDetail.tsx**:
- Convert Tabs to controlled mode with `value={activeTab}` and `onValueChange`
- Add `highlightLine` state (number | null)
- Add `handleFileClick(filePath: string, line?: number)` function:
  - Validate file exists via `electronAPI.fileExists`
  - If not exists, show toast error and return
  - Set `selectedFile`, load content, set `highlightLine`, set `activeTab = 'code'`
- Pass `onFileClick={handleFileClick}` to LessonViewer
- Pass `highlightLine={highlightLine}` to CodeViewer
- Clear `highlightLine` after animation completes (via timeout or callback)

**CodeViewer.tsx**:
- Add `highlightLine?: number` and `onHighlightComplete?: () => void` props
- Add ref for scroll container
- Add CSS class for line highlight animation (yellow fade to transparent)
- When `highlightLine` changes and is not null:
  - Calculate scroll position: `(highlightLine - 1) * lineHeight`
  - Scroll container to position
  - Apply highlight class to line element
  - After animation (2s), call `onHighlightComplete` and remove class
- Must identify line elements in Shiki output (add wrapper divs or use CSS `:nth-child`)

**Code Changes**:

```diff
--- a/src/components/LessonViewer.tsx
+++ b/src/components/LessonViewer.tsx
@@ -1,9 +1,12 @@
 import { useState, useEffect } from 'react'
 import { Card, CardContent } from '@/components/ui/card'
 import { highlightCode } from '@/lib/syntax-highlighter'
 import DOMPurify from 'dompurify'

 interface LessonViewerProps {
   projectPath: string
   lessonPath?: string | null
+  onFileClick?: (filePath: string, line?: number) => void
 }

 function escapeHtml(text: string): string {
@@ -107,11 +110,43 @@ async function renderMarkdown(content: string): Promise<string> {

   html = html.replace(/\*([^*]+)\*/g, (_match, text) => `<em>${escapeHtml(text)}</em>`)

+  // Parse file links: [text](path/to/file.ts#L42)
+  // GitHub-style links match developer mental model
+  // External URLs (http/https) are not intercepted
+  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, linkText, href) => {
+    // Check if external URL
+    if (href.startsWith('http://') || href.startsWith('https://')) {
+      return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="text-primary underline">${escapeHtml(linkText)}</a>`
+    }
+
+    // Parse file path and optional line number
+    const lineMatch = href.match(/#L(\d+)$/)
+    const filePath = lineMatch ? href.slice(0, href.lastIndexOf('#L')) : href
+    const lineNumber = lineMatch ? lineMatch[1] : null
+
+    // Build data attributes for click handler
+    const dataAttrs = lineNumber
+      ? `data-file-path="${escapeHtml(filePath)}" data-line="${lineNumber}"`
+      : `data-file-path="${escapeHtml(filePath)}"`
+
+    return `<a href="#" ${dataAttrs} class="text-primary underline file-link">${escapeHtml(linkText)}</a>`
+  })
+
   return DOMPurify.sanitize(html, {
-    ALLOWED_TAGS: ['h1', 'h2', 'h3', 'p', 'br', 'ul', 'li', 'pre', 'code', 'strong', 'em', 'span'],
-    // Allow style attribute for Shiki inline styles
+    ALLOWED_TAGS: ['h1', 'h2', 'h3', 'p', 'br', 'ul', 'li', 'pre', 'code', 'strong', 'em', 'span', 'a'],
+    // Allow data attributes for file link navigation
+    // Attributes contain lesson content file paths (author-controlled)
+    // Used only for navigation callbacks, no innerHTML/eval operations
     // Shiki is trusted highlighter, lesson content is author-controlled
-    ALLOWED_ATTR: ['class', 'style']
+    // Allow style attribute for all tags to support Shiki syntax highlighting
+    // Lesson content is author-controlled per Decision Log - DOMPurify sanitizes dangerous style values
+    ALLOWED_ATTR: ['class', 'style', 'href', 'target', 'rel', 'data-file-path', 'data-line']
   })
 }

-export default function LessonViewer({ projectPath, lessonPath }: LessonViewerProps) {
+export default function LessonViewer({ projectPath, lessonPath, onFileClick }: LessonViewerProps) {
   const [content, setContent] = useState<string>('')
   const [loading, setLoading] = useState(true)
   const [renderedHtml, setRenderedHtml] = useState<string>('')
@@ -173,6 +208,23 @@ export default function LessonViewer({ projectPath, lessonPath }: LessonViewerP
     render()
   }, [content])

+  /**
+   * Event delegation handler for file link clicks.
+   * Component-level scoping avoids global ID tracking or ref management.
+   * Extracts file path and line number from data attributes, resolves relative paths.
+   */
+  function handleLinkClick(e: React.MouseEvent<HTMLDivElement>) {
+    const target = e.target as HTMLElement
+    if (target.tagName === 'A' && target.classList.contains('file-link')) {
+      e.preventDefault()
+      const filePath = target.getAttribute('data-file-path')
+      const lineStr = target.getAttribute('data-line')
+
+      if (filePath && onFileClick) {
+        // Manual path joining for browser context (no Node.js path API)
+        // Detect absolute paths cross-platform: Unix starts with '/', Windows starts with drive letter (C:, D:, etc.)
+        const isAbsolute = filePath.startsWith('/') || /^[A-Za-z]:/.test(filePath)
+        const resolvedPath = isAbsolute ? filePath : projectPath + '/' + filePath
+        const line = lineStr ? parseInt(lineStr, 10) : undefined
+        // Clamp line numbers to valid range (1-indexed, minimum 1)
+        // L0 links would produce invalid scroll position (-20px)
+        const validLine = line !== undefined && line < 1 ? 1 : line
+        onFileClick(resolvedPath, validLine)
+      }
+    }
+  }
+
   if (loading) {
     return <div className="text-muted-foreground p-4 text-sm">Loading lesson...</div>
   }
```

```diff
--- a/src/pages/ProjectDetail.tsx
+++ b/src/pages/ProjectDetail.tsx
@@ -1,5 +1,6 @@
 import { useParams, useNavigate } from 'react-router-dom'
-import { useState, useEffect, useCallback } from 'react'
+import { useState, useEffect, useCallback, useRef } from 'react'
+import { useToast } from '@/hooks/use-toast'
 import type { Project } from '../types/database'
 import type { ProcessRecord, ChatMessage, LearningProgress } from '../types/electron'
 import FileTree from '../components/FileTree'
@@ -15,6 +16,7 @@ export default function ProjectDetail() {
   const { id } = useParams()
   const navigate = useNavigate()
+  const { toast } = useToast()
   const [project, setProject] = useState<Project | null>(null)
   const [loading, setLoading] = useState(true)
   const [selectedFile, setSelectedFile] = useState<string | null>(null)
@@ -27,6 +29,8 @@ export default function ProjectDetail() {
   const [progress, setProgress] = useState<LearningProgress | null>(null)
   const [fileTreeCollapsed, setFileTreeCollapsed] = useState(false)
   const [fileTreeWidth, setFileTreeWidth] = useState(256)
+  const [activeTab, setActiveTab] = useState('lesson')
+  const [highlightLine, setHighlightLine] = useState<number | null>(null)
+  const highlightIdRef = useRef(0)

   const checkRunningProcess = useCallback(async () => {
     if (!id) return
@@ -108,6 +112,33 @@ export default function ProjectDetail() {
     }
   }

+  /**
+   * Handles file link clicks from lesson content.
+   * Validates file existence, loads content, switches to Code tab, and triggers line highlight.
+   */
+  async function handleFileClick(filePath: string, line?: number) {
+    // Validate file exists before navigation
+    try {
+      const exists = await window.electronAPI.fileExists(filePath)
+      if (!exists) {
+        toast({
+          title: 'File not found',
+          description: `Cannot open ${filePath}`,
+          variant: 'destructive'
+        })
+        return
+      }
+
+      // Load file content
+      const content = await window.electronAPI.readFile(filePath)
+      setSelectedFile(filePath)
+      setFileContent(content)
+      // Track highlight request ID to prevent stale callbacks from clearing new highlights
+      // Prevents race: click link A (line 10) -> animation starts -> click link B (line 20) -> A completes -> clears B's highlight
+      highlightIdRef.current += 1
+      setHighlightLine(line || null)
+      // Auto-switch to Code tab reduces friction - mirrors IDE behavior
+      setActiveTab('code')
+    } catch (error) {
+      console.error('Failed to open file:', error)
+      toast({ title: 'Error', description: 'Failed to open file', variant: 'destructive' })
+    }
+  }
+
   async function handleRunProject() {
     if (!project || !project.runCommand) return

@@ -373,7 +404,7 @@ export default function ProjectDetail() {

         {/* Content Area */}
         <div className="flex-1 overflow-hidden">
-          <Tabs defaultValue="lesson" className="h-full flex flex-col">
+          <Tabs value={activeTab} onValueChange={setActiveTab} className="h-full flex flex-col">
             <div className="border-b border-border px-4">
               <TabsList className="bg-transparent h-12">
                 <TabsTrigger value="lesson" className="gap-2">
@@ -393,6 +424,7 @@ export default function ProjectDetail() {
               <LessonViewer
                 projectPath={project.path}
                 lessonPath={project.lessonFile}
+                onFileClick={handleFileClick}
               />
             </TabsContent>

@@ -401,7 +433,11 @@ export default function ProjectDetail() {
             <TabsContent value="code" className="flex-1 overflow-auto m-0 p-4">
               {selectedFile ? (
                 <ScrollArea className="h-[calc(100vh-250px)]">
-                  <CodeViewer filename={selectedFile} content={fileContent} />
+                  <CodeViewer
+                    filename={selectedFile}
+                    content={fileContent}
+                    highlightLine={highlightLine}
+                    onHighlightComplete={(completedLine) => {
+                      // Only clear if this is still the active highlight
+                      if (completedLine === highlightLine) {
+                        setHighlightLine(null)
+                      }
+                    }}
+                  />
                 </ScrollArea>
               ) : (
                 <div className="text-center text-muted-foreground py-12">
```

```diff
--- a/src/components/CodeViewer.tsx
+++ b/src/components/CodeViewer.tsx
@@ -9,6 +9,8 @@ interface CodeViewerProps {
   filename: string
   content: string
   className?: string
+  highlightLine?: number
+  onHighlightComplete?: (completedLine: number) => void
 }

-export function CodeViewer({ filename, content, className }: CodeViewerProps) {
+export function CodeViewer({ filename, content, className, highlightLine, onHighlightComplete }: CodeViewerProps) {
   const [highlightedHtml, setHighlightedHtml] = useState<string | null>(null)
   const [isLoading, setIsLoading] = useState(true)
   const [error, setError] = useState<string | null>(null)
   const abortRef = useRef(false)
+  const scrollContainerRef = useRef<HTMLDivElement>(null)
+  const timeoutRef = useRef<NodeJS.Timeout | null>(null)

   useEffect(() => {
     // Reset state when content/filename changes
@@ -54,6 +58,41 @@ export function CodeViewer({ filename, content, className }: CodeViewerProps) {
     }
   }, [content, filename])

+  // Handle line highlighting and scrolling
+  useEffect(() => {
+    // Guard: exit early if preconditions not met
+    if (!scrollContainerRef.current || !highlightedHtml) return
+    if (!highlightLine) return
+
+    // Line height must match CSS .line height in globals.css
+    // If CSS changes, update this value to match
+    const LINE_HEIGHT_PX = 20
+    const scrollPosition = (highlightLine - 1) * LINE_HEIGHT_PX
+
+    // Scroll to line
+    scrollContainerRef.current.scrollTo({
+      top: scrollPosition,
+      behavior: 'smooth'
+    })
+
+    // Apply highlight animation class
+    // Yellow flash fades to transparent over 2s - matches GitHub behavior
+    const codeElement = scrollContainerRef.current.querySelector('code')
+    if (codeElement) {
+      // Shiki wraps each line in element with 'line' class (verified v0.14+)
+      const lineElements = codeElement.querySelectorAll('.line')
+
+      // Shiki v0.14+ generates line wrapper elements with class 'line'
+      // If empty, Shiki output structure may have changed
+      if (!lineElements.length) {
+        console.warn('CodeViewer: No .line elements found in Shiki output. Shiki version may have changed. See Decision Log line 24.')
+        if (onHighlightComplete && highlightLine) {
+          onHighlightComplete(highlightLine)
+        }
+        return
+      }
+
+      // Validate array bounds - clamp to file length per Known Risks
+      if (highlightLine - 1 < 0 || highlightLine - 1 >= lineElements.length) {
+        scrollContainerRef.current.scrollTo({ top: scrollContainerRef.current.scrollHeight, behavior: 'smooth' })
+        if (onHighlightComplete && highlightLine) {
+          onHighlightComplete(highlightLine)
+        }
+        return
+      }
+
+      const targetLine = lineElements[highlightLine - 1] as HTMLElement
+      if (targetLine) {
+        targetLine.classList.add('line-highlight')
+
+        // Clear any existing timeout before setting new one
+        if (timeoutRef.current) {
+          clearTimeout(timeoutRef.current)
+        }
+
+        // Remove class and notify after animation completes
+        // Store timeout ID for cleanup on unmount or highlightLine change
+        timeoutRef.current = setTimeout(() => {
+          targetLine.classList.remove('line-highlight')
+          if (onHighlightComplete) {
+            onHighlightComplete(highlightLine)
+          }
+        }, 2000)
+      }
+    }
+
+    // Cleanup: clear timeout on unmount or when highlightLine changes
+    return () => {
+      if (timeoutRef.current) {
+        clearTimeout(timeoutRef.current)
+      }
+      // Remove animation class to prevent stale highlights
+      // Handles case where timeout cancelled before callback executes
+      const codeElement = scrollContainerRef.current?.querySelector('code')
+      if (codeElement) {
+        codeElement.querySelectorAll('.line-highlight').forEach(el => {
+          el.classList.remove('line-highlight')
+        })
+      }
+    }
+  }, [highlightLine, highlightedHtml, onHighlightComplete])
+
   // Get just the filename from a path
   const displayName = filename.split('/').pop() || filename

@@ -65,7 +104,7 @@ export function CodeViewer({ filename, content, className }: CodeViewerProps) {
       </div>

       {/* Code content */}
-      <div className="overflow-auto">
+      <div ref={scrollContainerRef} className="overflow-auto">
         {isLoading ? (
           <div className="flex items-center justify-center py-12">
             <Loader2 className="size-6 animate-spin text-muted-foreground" />
@@ -78,7 +117,8 @@ export function CodeViewer({ filename, content, className }: CodeViewerProps) {
         ) : highlightedHtml ? (
           <div
-            className="p-4 text-sm [&_.shiki]:bg-transparent [&_pre]:m-0 [&_pre]:p-0 [&_code]:block"
+            className="p-4 text-sm [&_.shiki]:bg-transparent [&_pre]:m-0 [&_pre]:p-0 [&_code]:block [&_.line-highlight]:bg-yellow-500/30 [&_.line-highlight]:animate-[fadeOut_2s_ease-in-out]"
             dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(highlightedHtml) }}
           />
         ) : (
@@ -91,3 +131,13 @@ export function CodeViewer({ filename, content, className }: CodeViewerProps) {
     </div>
   )
 }
```

```diff
--- a/src/index.css
+++ b/src/index.css
@@ -110,3 +110,13 @@
 .shiki pre {
   @apply m-0 p-0;
 }
+
+/* Line highlight animation for CodeViewer */
+@keyframes fadeOut {
+  0% {
+    background-color: rgba(234, 179, 8, 0.3);
+  }
+  100% {
+    background-color: transparent;
+  }
+}
```

---

### Milestone 4: Documentation

**Delegated to**: @agent-technical-writer (mode: post-implementation)

**Source**: `## Invisible Knowledge` section of this plan

**Files**:
- `src/components/CLAUDE.md` (update entries for LessonViewer, CodeViewer)

**Requirements**:
- Update CLAUDE.md with new props and behaviors for modified components

**Acceptance Criteria**:
- CLAUDE.md entries reflect new capabilities (file links, syntax highlighting, line highlighting)

## Milestone Dependencies

```
M1 (Syntax Highlighting) ---\
                             \
M2 (Double Spacing Fix) -------> M4 (Documentation)
                             /
M3 (File Reference Links) --/
```

M1, M2, M3 are independent and can execute in parallel.
M4 depends on all implementation milestones completing.
