# Generation Thread Chat & Auto-Start Design

**Date:** 2026-01-24
**Status:** Approved

## Overview

Two changes to the generation thread system:

1. **Auto-start generation** when a thread is created (no manual "Start Generation" button)
2. **Add chat/guidance functionality** to generation threads - users can send messages during generation that trigger immediate re-planning

## Data Model

### New Table: `generation_messages`

```sql
CREATE TABLE generation_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES generation_threads(id) ON DELETE CASCADE,
  role TEXT NOT NULL,  -- 'user' or 'system'
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_generation_messages_thread ON generation_messages(thread_id);
```

- Original `user_prompt` remains on `generation_threads` as the initial prompt
- Follow-up guidance messages stored in `generation_messages`
- System messages (e.g., "Re-planning triggered...") use role: 'system'

## Generation Flow

### Auto-Start on Thread Creation

When `createGenerationThread` is called:

1. Create the thread record (status: `'planning'`)
2. Immediately call `generationService.startGeneration(threadId)`
3. Return the thread to the UI

The "Start Generation" button is removed from the UI.

### Re-Planning on User Message

When user sends a guidance message:

1. Store the message in `generation_messages`
2. Emit `'replanning'` event
3. Cancel current generation:
   - Kill active Claude process
   - Mark running task as `'cancelled'`
   - Mark pending tasks as `'cancelled'`
4. Build new planner prompt including:
   - Original prompt (`user_prompt`)
   - All user messages from `generation_messages` as "User feedback"
   - Current project state (list of files that already exist)
5. Re-run planner to get new task list
6. Create new tasks from the updated plan
7. Emit `'plan_updated'` event
8. Resume generation with new plan

### Task Execution Context

When executing individual tasks, the prompt includes a summary of user guidance messages so file content respects feedback like "use TypeScript" or "add more comments".

## API Changes

### New IPC Handlers

```typescript
// Get all messages for a thread
ipcMain.handle('generation:messages:getByThread', (_, threadId: string) => {
  return messagesRepo.getMessagesByThreadId(threadId)
})

// Send a guidance message (triggers re-plan)
ipcMain.handle('generation:messages:send', async (_, threadId: string, content: string) => {
  const message = messagesRepo.createMessage({ threadId, role: 'user', content })
  await generationService.handleUserGuidance(threadId, content)
  return { message, replanning: true }
})
```

### New Preload API

```typescript
getGenerationMessages: (threadId: string) => ipcRenderer.invoke('generation:messages:getByThread', threadId)
sendGenerationMessage: (threadId: string, content: string) => ipcRenderer.invoke('generation:messages:send', threadId, content)
```

### Modified Thread Creation

`generation:threads:create` handler now:

1. Creates thread
2. Calls `generationService.startGeneration(threadId)` (fire-and-forget, don't await)
3. Returns thread immediately

### New GenerationEvent Types

```typescript
type: 'replanning'    // Emitted when user message triggers re-plan
type: 'plan_updated'  // Emitted when new plan is ready
```

## UI Changes

### InboxDetail.tsx Layout

```
+----------------------------------+
| Header (back, status, cancel)    |
+----------------------------------+
| Messages (scrollable)            |
|  - Original prompt               |
|  - User guidance messages        |
|  - System messages               |
+----------------------------------+
| [Message input] [Send]           |
+----------------------------------+
| Tasks (scrollable)               |
|  - Task 1 complete               |
|  - Task 2 (running)              |
|  - Task 3 (pending)              |
+----------------------------------+
```

### Component Changes

1. **Remove "Start Generation" button** - No longer needed

2. **Add message list** - ScrollArea showing:
   - Original prompt as first message
   - User guidance messages with timestamps
   - System messages (styled differently)

3. **Add message input** - Textarea + Send button:
   - Enabled when status is `planning`, `generating`, or `reviewing`
   - Disabled when `complete`, `error`, or `cancelled`
   - Placeholder: "Add guidance to refine the generation..."

4. **Re-plan feedback** - When message sent:
   - Optimistically add message to list
   - Show indicator that re-planning is happening
   - Tasks list updates when `plan_updated` event received

## Files to Modify

### Database Layer
- `electron/database/schema.sql` - Add `generation_messages` table
- `electron/database/repositories/generation-messages.ts` - New repository (create)
- `electron/database/repositories/generation-threads.ts` - No changes needed

### Service Layer
- `electron/services/generation-service.ts` - Add `handleUserGuidance()` method, modify planner prompt building

### IPC Layer
- `electron/ipc/generation-handlers.ts` - Add message handlers, modify thread creation to auto-start
- `electron/preload.ts` - Add new API methods

### Frontend
- `src/pages/InboxDetail.tsx` - Add message UI, remove start button
- `src/types/electron.d.ts` - Add new types

## Migration

For existing threads without messages, the UI will show `user_prompt` as the initial message. No data migration needed - the system is backwards compatible.
