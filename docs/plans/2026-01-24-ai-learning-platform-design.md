# AI Learning Platform - Design Document

**Date:** 2026-01-24
**Status:** Draft

## Overview

A desktop application for accelerated learning through AI-generated coding projects. Users describe project ideas, the app autonomously generates complete codebases with learning materials, and presents them in an organized, curriculum-aware interface.

### Core Value Proposition

Generate projects specifically to learn from them, with:
- Pre-generated conceptual explanations and code walkthroughs
- Learning path suggestions based on what you've already explored
- RAG-powered chat for clarifying questions
- Centralized project management and process control

## Architecture

### High-Level System Design

```
┌─────────────────────────────────────────────────────────────────┐
│                        Electron App                             │
│  ┌───────────────┐  ┌───────────────┐  ┌─────────────────────┐ │
│  │   React UI    │  │  Process Mgr  │  │  Index/DB Layer     │ │
│  │  (renderer)   │  │   (main)      │  │  (main)             │ │
│  └───────────────┘  └───────────────┘  └─────────────────────┘ │
└─────────────────────────────────────────────────────────────────┘
           │                  │                      │
           ▼                  ▼                      ▼
    ┌────────────┐    ┌─────────────┐        ┌─────────────┐
    │  Local DB  │    │ Claude Code │        │  Projects   │
    │  (SQLite)  │    │ / Codex CLI │        │  Directory  │
    └────────────┘    └─────────────┘        └─────────────┘
```

### Technology Stack

| Component | Technology | Rationale |
|-----------|------------|-----------|
| Desktop framework | Electron | Familiar web tech, good ecosystem, filesystem access |
| Frontend | React + TypeScript | Modern, productive, type-safe |
| Database | SQLite | File-based, no server, handles query patterns needed |
| Terminal emulation | xterm.js | Full terminal in Electron, well-supported |
| Vector store | SQLite + vector extension | Lightweight, local, sufficient for per-project RAG |
| Embeddings | Local (transformers.js) + Codex hybrid | No extra billing, good enough quality |
| CLI orchestration | Claude Code + Codex CLI | Uses existing plans, no additional costs |

## Generation Pipeline

### Overview

Fire-and-forget project generation using a multi-agent pipeline:

```
[User Idea] → [Planner] → [Task Queue] → [Generator Workers] → [Reviewer] → [Complete]
                                              ↑                      │
                                              └──── iterate ─────────┘
```

### Agent Roles

| Agent | Tool | Responsibility |
|-------|------|----------------|
| **Planner** | Claude Code | Takes vague idea → structured spec with learning objectives, tech choices, complexity target. Outputs task graph with dependencies and parallelization hints. |
| **Generator Workers** | Claude Code | Execute individual tasks from queue. Each worker gets: project spec + its specific task + relevant existing files only. Multiple can run in parallel where dependencies allow. |
| **Reviewer** | Codex or Claude | Rates output on checklist and quality criteria. Can request iterations or approve completion. |

### Task Decomposition

The Planner produces a task graph:

```
[ ] scaffold project         (no deps)
[ ] implement auth service   (depends: scaffold)
[ ] implement user routes    (depends: scaffold)      ← can parallelize
[ ] implement tests          (depends: auth, routes)
[ ] write lesson: auth       (depends: auth)
[ ] write lesson: overview   (depends: tests)
```

**Benefits:**
- Smaller context per generator (focused task + relevant files only)
- Task-level checkpointing (resume from exact failed task)
- Parallel execution where dependencies allow

### Completion Criteria

| Criterion | Details |
|-----------|---------|
| **Checklist** | `[code_runs, tests_pass, lesson_exists, tags_valid, readme_exists]` |
| **Quality score** | Reviewer rates 1-5 on clarity, accuracy, pedagogical value |
| **Threshold** | All checklist items pass + average score ≥ 3.5 |
| **Iteration cap** | Max 3 iterations, then mark "needs review" for human attention |

### Checkpointing & Resilience

- State saved to SQLite after each task completion
- If interrupted (token limit, app closed), resumes from last checkpoint
- Each task is a separate CLI invocation - natural boundaries
- Graceful degradation when limits hit: checkpoint and queue for later

### Tunable Settings

| Setting | Default | Description |
|---------|---------|-------------|
| Max parallel generators | 2 | Respect CLI rate limits |
| Max iterations per task | 3 | Prevent infinite loops |
| Quality threshold | 3.5 | Minimum score to pass |
| Max total tasks per project | 20 | Guardrail against runaway plans |

## Data Model

### Project Record

```
PROJECT
├── id: uuid
├── path: string ("/projects/note-taking-app")
├── name: string
├── status: "complete" | "generating" | "needs_review" | "error"
│
├── AUTO-DETECTED
│   ├── languages: string[]
│   ├── frameworks: string[]
│   ├── hasTests: boolean
│   ├── packageManager: string
│   └── runCommand: string
│
├── AI-GENERATED
│   ├── concepts: string[]
│   ├── patterns: string[]
│   ├── domain: string
│   ├── complexity: number (1-5)
│   ├── prerequisites: string[]
│   ├── teaches: string[]
│   └── summary: string
│
├── LESSON DATA
│   ├── lessonFile: string
│   ├── keyFiles: string[]
│   └── readingOrder: string[]
│
├── generatedAt: timestamp
├── lastIndexed: timestamp
└── generationThreadId: uuid
```

### Learning Progress

```
LEARNING_PROGRESS
├── projectId: uuid
├── viewedAt: timestamp
├── lessonCompleted: boolean
├── conceptsExposed: string[]
├── timeSpent: number (seconds)
├── chatHistory: string (path to JSON)
└── notes: string (user's personal notes)
```

### Learning Path Queries

| Query | Implementation |
|-------|----------------|
| What concepts has user seen? | Aggregate `conceptsExposed` across all progress records |
| What's next? | Find projects where `prerequisites` ⊆ seen concepts, order by complexity |
| More examples of X? | Filter by `teaches` containing target concept |

## RAG Chat System

### Architecture

```
[Project Files] → [Chunk + Embed] → [Vector Store]
                                          │
[User Question] → [Embed] → [Find relevant chunks]
                                          │
                            [Build prompt: chunks + question + lesson context]
                                          │
                            [Send to Claude/Codex] → [Stream response]
```

### Embedding Strategy

| Layer | Technology | Use Case |
|-------|------------|----------|
| Primary | Local model (transformers.js, all-MiniLM-L6-v2) | Fast, free, offline |
| Fallback | Codex embeddings | Higher quality when needed |

Configurable in settings. Default to local, upgrade if quality lacking.

### Constraints

- **Read-only**: Chat can reference code but never edit it
- **Project-scoped**: Each chat is bound to one project's context
- **History preserved**: Chat history saved per project for continuity

## Process Management

### Process Registry

```
PROCESS_REGISTRY
├── id: uuid
├── projectId: uuid
├── pid: number
├── command: string
├── cwd: string
├── startedAt: timestamp
├── status: "running" | "stopped" | "crashed"
├── port: number (if detected)
└── logFile: string
```

### Lifecycle

**Starting a process:**
1. Spawn child process
2. Capture PID
3. Write to registry
4. Pipe stdout/stderr to log file
5. Stream to terminal UI

**Stopping a process:**
1. Send SIGTERM to PID
2. Wait grace period (5s)
3. SIGKILL if still alive
4. Update registry status

**App launch:**
1. Read registry
2. For each "running" entry: check if PID still alive
3. Update status if crashed
4. Re-attach to log stream for survivors

### Edge Cases

| Scenario | Handling |
|----------|----------|
| App closed while process running | Process keeps running, re-attached on reopen |
| Process crashes | Detected via exit event or on next app launch |
| Multiple projects running | Each tracked separately, dashboard shows all |

## User Interface

### Navigation

```
[Dashboard]  [Inbox]  [Projects]  [Running]  [Settings]
```

### Views

#### 1. Dashboard
- Learning stats (projects completed, concepts learned, time spent)
- Recent projects
- Suggested next project based on learning path
- Visual concept map showing what you've explored

#### 2. Inbox (Email Metaphor)
- New project idea button
- Thread list showing all generation requests
- Status indicators: generating, complete, needs review
- Thread view: original request + system updates + user replies
- Reply to add adjustments or request status

#### 3. Project Browser
- Filter sidebar: technology, pattern, domain, complexity
- Card grid of projects
- Quick metadata visible (tech stack, complexity rating)

#### 4. Project Lesson View
- File tree sidebar with Run/Stop buttons
- Main panel: clean lesson reader
- Lesson content: concepts, code walkthrough, key files
- Bottom: RAG chat input for questions

#### 5. Running Processes
- List of active processes
- Stop button per process
- Terminal tab per process
- Log viewer

#### 6. Settings
- Generation tuning (iterations, thresholds, parallelism)
- Embedding strategy toggle
- Projects directory path
- Refresh intervals

## Self-Documentation

The app indexes itself as a project.

### Bootstrap

**First launch:**
1. Detect no LESSON.md exists for self
2. Trigger generation pipeline on own codebase
3. Create initial lesson explaining architecture

**Subsequent launches:**
1. Check if source files changed (hash comparison)
2. If unchanged → do nothing
3. If changed → queue lesson regeneration (lower priority than user projects)

### Content

| Section | Content |
|---------|---------|
| Overview | What the app does, how to use it |
| Architecture | Electron + React, SQLite, process management, RAG |
| Key Files | Entry points, important modules |
| How Generation Works | Planner → Generator → Reviewer flow |
| How Learning Paths Work | Concept tracking and suggestions |

## Project Refresh Strategy

Since the projects directory is app-managed:

| Trigger | Action |
|---------|--------|
| Generation complete | Immediate re-index of that project |
| Periodic (configurable) | Background check for changes |
| Manual | User-triggered refresh button |
| App focus | Optional check on window focus |

No complex file watchers needed - the app knows when it finishes generating.

## Open Questions / Future Considerations

1. **Multi-machine sync**: Could projects/progress sync across devices? (Out of scope for v1)
2. **Export/share**: Could you export a learning path or project for others? (Nice to have)
3. **Custom lesson templates**: Let users define what a "good lesson" looks like? (Settings v2)
4. **Collaborative generation**: Multiple users contributing to same project? (Out of scope)

## Implementation Approach

Suggested implementation order:

1. **Scaffold Electron + React app** - Basic shell with navigation
2. **SQLite integration** - Schema for projects, progress, processes
3. **Project browser** - Manual project import, basic metadata display
4. **Simple generation** - Single-agent generation without parallelization
5. **Lesson viewer** - Display pre-generated lessons
6. **Process management** - Run/stop projects
7. **Full pipeline** - Planner + parallel generators + reviewer
8. **RAG chat** - Embeddings + retrieval + chat UI
9. **Learning paths** - Progress tracking + suggestions
10. **Self-documentation** - App indexes itself
11. **Polish** - Settings, edge cases, UX refinement
