# electron/database/

SQLite database layer with better-sqlite3.

## Files

| File         | What                            | When to read                                                            |
| ------------ | ------------------------------- | ----------------------------------------------------------------------- |
| `db.ts`      | Database connection, init       | Modifying DB connection, understanding initialization                   |
| `schema.sql` | Table definitions, migrations   | Adding tables/columns, understanding data model, debugging schema issues|

## Subdirectories

| Directory       | What                           | When to read                                                            |
| --------------- | ------------------------------ | ----------------------------------------------------------------------- |
| `repositories/` | Data access layer, CRUD ops    | Implementing queries, adding repository methods, debugging data access  |
