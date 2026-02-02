# ai-learning-platform/

Electron + React desktop app for AI-assisted learning with Claude integration.

## Files

| File                   | What                                   | When to read                                                            |
| ---------------------- | -------------------------------------- | ----------------------------------------------------------------------- |
| `package.json`         | Dependencies, npm scripts              | Adding dependencies, running dev/build commands, understanding stack    |
| `vite.config.ts`       | Vite bundler configuration             | Modifying build settings, adding plugins, debugging build issues        |
| `tsconfig.json`        | TypeScript compiler options            | Modifying TS settings, debugging type errors                            |
| `tsconfig.node.json`   | TS config for Electron main process    | Modifying Electron build, debugging main process compilation            |
| `electron-builder.json`| Electron packaging configuration       | Building releases, modifying app packaging                              |
| `components.json`      | shadcn/ui component configuration      | Adding UI components, customizing component paths                       |
| `claude.md`            | Claude Code project instructions       | Understanding project conventions, modifying AI assistant behavior      |

## Subdirectories

| Directory   | What                                  | When to read                                                                |
| ----------- | ------------------------------------- | --------------------------------------------------------------------------- |
| `electron/` | Main process: IPC, DB, services       | Implementing backend logic, adding IPC handlers, modifying database         |
| `src/`      | React renderer: pages, components     | Building UI, adding features, modifying frontend                            |
| `docs/`     | Code reviews, implementation plans    | Understanding past decisions, reviewing implementation history              |

## Commands

```bash
# Development
npm run dev              # Start Vite dev server only
npm run dev:electron     # Start full Electron app with hot reload

# Build
npm run build            # Build for production and package
```

## Debugging

### Generation Service Logs

The generation service writes detailed logs to a file (overwritten on each app start):

```bash
# macOS - find actual path with:
node -e "console.log(require('os').tmpdir() + '/ai-learning-platform-generation.log')"

# Typically something like:
# /var/folders/x6/.../T/ai-learning-platform-generation.log
```

**Log contents:**
- `[INFO]` - Key events: generation start, process spawn/close, plan parsing, timing
- `[DEBUG]` - Full prompts sent to Claude, full outputs received, timing breakdowns, model used
- `[ERROR]` - Parse failures, process errors

**Key timing metrics in logs:**
- `spawnTimeMs` - Time to spawn Claude CLI process (should be <10ms)
- `timeToFirstDataMs` - Time until Claude starts responding (API latency, typically 5-30s)
- `totalTimeMs` - Total task execution time

**View logs:**
```bash
# Get the log path
LOG=$(node -e "console.log(require('os').tmpdir() + '/ai-learning-platform-generation.log')")

# Follow in real-time while testing
tail -f "$LOG"

# Read full log after a test
cat "$LOG"
```
