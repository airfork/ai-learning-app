# electron/ipc/

IPC handler registration for renderer-main communication.

## Files

| File                     | What                                   | When to read                                                             |
| ------------------------ | -------------------------------------- | ------------------------------------------------------------------------ |
| `database-handlers.ts`   | DB CRUD IPC handlers                   | Adding database operations, debugging data persistence                   |
| `generation-handlers.ts` | AI generation IPC handlers             | Implementing generation features, debugging Claude API calls             |
| `process-handlers.ts`    | Process spawn/kill IPC handlers        | Implementing process management, debugging child processes               |
| `filesystem-handlers.ts` | File read/write IPC handlers           | Implementing file operations, debugging filesystem access                |
| `progress-handlers.ts`   | Learning progress IPC handlers         | Implementing progress features, debugging progress tracking              |
| `chat-handlers.ts`       | Chat message IPC handlers              | Implementing chat features, debugging message handling                   |
| `dialog-handlers.ts`     | Native dialog IPC handlers             | Implementing file dialogs, debugging native UI                           |
| `scanner-handlers.ts`    | Project directory scanning handlers    | Implementing project scanning, debugging directory traversal             |
