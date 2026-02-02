# electron/services/

Backend services for business logic and external integrations.

## Files

| File                   | What                                   | When to read                                                              |
| ---------------------- | -------------------------------------- | ------------------------------------------------------------------------- |
| `generation-service.ts`| Claude API integration, task orchestration | Implementing AI features, modifying generation logic, debugging Claude calls |
| `chat-service.ts`      | Chat session management                | Implementing chat features, modifying message handling                    |
| `process-manager.ts`   | Child process spawn/lifecycle          | Implementing process features, debugging process management               |
| `project-scanner.ts`   | Directory scanning, file tree building | Implementing project scanning, debugging file discovery                   |
