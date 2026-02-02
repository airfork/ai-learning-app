# Component Architecture

## LessonViewer

Renders markdown lesson content with Shiki syntax highlighting and file navigation.

### Props

- `projectPath: string` - Project root for resolving relative file paths
- `lessonPath?: string | null` - Optional lesson file path (falls back to LESSON.md or README.md)
- `onFileClick?: (filePath: string, line?: number) => void` - Callback for file link navigation

### Behavior

**Async rendering**: The component renders markdown asynchronously to support Shiki code block highlighting. An abort mechanism prevents race conditions when users rapidly switch lessons.

**File links**: Markdown links with file paths (`[text](path/to/file.ts#L42)`) are intercepted and converted to navigation callbacks. External URLs (`http://`, `https://`) render as normal links. File paths are resolved relative to `projectPath`.

**Empty line collapsing**: Consecutive empty lines in markdown collapse to a single `<br/>` tag. This prevents excessive spacing while preserving intentional paragraph breaks.

**Security**: DOMPurify sanitizes rendered HTML. Shiki inline styles and file link data attributes are allowed because lesson content is author-controlled (not user input).

### Known Limitations

**Code fence nesting**: Markdown tutorials showing fence syntax cannot nest code fences (outer block closes prematurely). Authors must escape inner fences with indentation or HTML entities.

**Link text brackets**: Regex pattern `\[([^\]]+)\]\(([^)]+)\)` fails on link text containing `]` characters. Patterns like `[array[0]](file.ts)` do not match. Authors must avoid bracket nesting in link text.

## CodeViewer

Displays syntax-highlighted code with optional line highlighting and smooth scrolling.

### Props

- `filename: string` - File path for language detection and display
- `content: string` - Code content to highlight
- `className?: string` - Optional CSS class
- `highlightLine?: number` - 1-indexed line number to highlight with animation
- `onHighlightComplete?: (completedLine: number) => void` - Callback after animation completes

### Behavior

**Line highlighting**: When `highlightLine` is set, the component scrolls to the target line and applies a yellow flash animation (2s fade). Highlighting uses CSS `@keyframes fadeOut` defined in `src/index.css`.

**Scroll calculation**: Line scroll position is calculated as `(lineNumber - 1) * 20px`. The LINE_HEIGHT_PX constant (20px) must match the CSS height of Shiki .line elements. If CSS changes, update the constant at CodeViewer.tsx:64. No build-time verification exists - mismatch causes incorrect scroll positioning.

**Shiki line structure**: Line highlighting depends on Shiki v0.14+ wrapping each line in an element with class `line`. If Shiki updates break this assumption, the component logs a warning and calls `onHighlightComplete` immediately.

**Bounds validation**: Line numbers exceeding file length trigger scroll to bottom. Line numbers below 1 are clamped to 1.

**Animation cleanup**: Timeout is cleared and highlight class removed when `highlightLine` changes or component unmounts. This prevents stale highlights when users rapidly click multiple file links.

## Interaction Flow

```
LessonViewer                     ProjectDetail                CodeViewer
     |                                |                              |
  [file link]                         |                              |
     |------- onFileClick(path, line) -->                            |
     |                                |                              |
     |                          validate file                        |
     |                          load content                         |
     |                          setActiveTab('code')                 |
     |                          setHighlightLine(line)               |
     |                                |-- highlightLine prop ------->|
     |                                |                              |
     |                                |                    scroll + animate (2s)
     |                                |                              |
     |                                |<-- onHighlightComplete(line) |
     |                                |                              |
     |                          setHighlightLine(null)               |
```

File links in lesson content trigger tab switching and code navigation. ProjectDetail orchestrates state (active tab, selected file, highlight line). CodeViewer handles scroll and animation internally.

## Design Decisions

**Why async markdown rendering**: Code block highlighting requires async Shiki calls. Converting `renderMarkdown` to async ensures all code blocks are highlighted before display. Alternative (highlight after initial render) would cause flashing unstyled content.

**Why state machine for code blocks**: Line-by-line markdown parser must accumulate code between ``` fences before calling Shiki. State tracking (`inCodeBlock`, `codeBlockLang`, `codeBlockLines`) isolates fence detection logic and allows async highlighting per block.

**Why event delegation for file links**: Click handler on LessonViewer root avoids attaching listeners to individual links. Link data attributes (`data-file-path`, `data-line`) carry navigation context. This scales to arbitrary link counts without ref management.

**Why controlled tabs in ProjectDetail**: File link navigation requires programmatic tab switching. Controlled mode (`value={activeTab}`, `onValueChange={setActiveTab}`) lifts tab state to parent for external control.

**Why line highlight in CodeViewer**: Encapsulating scroll and animation in CodeViewer keeps LessonViewer stateless. CodeViewer owns scroll container ref and manages animation lifecycle. Alternative (scroll from parent) would require exposing refs and complicating prop interface.

**Why 2s fade animation**: Matches GitHub line highlight behavior. Yellow background provides visual confirmation without persistent distraction. CSS keyframes are more performant than JS animation libraries for simple fades.
