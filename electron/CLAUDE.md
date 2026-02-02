# electron/

Electron main process: IPC handlers, SQLite database, and backend services.

## Files

| File         | What                                | When to read                                                            |
| ------------ | ----------------------------------- | ----------------------------------------------------------------------- |
| `main.ts`    | Electron app bootstrap, window mgmt | Modifying app lifecycle, window creation, debugging startup             |
| `preload.ts` | Context bridge, IPC API exposure    | Adding IPC channels, modifying renderer API, debugging IPC communication|

## Subdirectories

| Directory      | What                              | When to read                                                              |
| -------------- | --------------------------------- | ------------------------------------------------------------------------- |
| `database/`    | SQLite schema and repositories    | Implementing data persistence, modifying schemas, debugging DB queries    |
| `ipc/`         | IPC handler registration          | Adding IPC handlers, modifying request/response handling                  |
| `services/`    | Business logic, Claude integration| Implementing features, modifying AI generation, debugging service behavior|
