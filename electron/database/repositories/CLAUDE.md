# electron/database/repositories/

Repository pattern implementations for database access.

## Files

| File                      | What                                  | When to read                                                               |
| ------------------------- | ------------------------------------- | -------------------------------------------------------------------------- |
| `projects.ts`             | Project CRUD, directory tracking      | Implementing project features, modifying project queries                   |
| `settings.ts`             | App settings persistence              | Adding settings, modifying settings storage                                |
| `processes.ts`            | Process tracking, lifecycle state     | Implementing process management, debugging process state                   |
| `learning-progress.ts`    | User progress, lesson completion      | Implementing progress tracking, modifying learning features                |
| `generation-threads.ts`   | AI generation thread state            | Implementing generation features, debugging thread lifecycle               |
| `generation-tasks.ts`     | AI task queue, task state tracking    | Implementing task management, debugging generation queue                   |
| `generation-messages.ts`  | AI message history persistence        | Implementing chat history, querying message logs                           |
