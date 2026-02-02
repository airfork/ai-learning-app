# src/

React renderer process: UI components and pages.

## Files

| File        | What                              | When to read                                                            |
| ----------- | --------------------------------- | ----------------------------------------------------------------------- |
| `App.tsx`   | Root component, router setup      | Modifying routing, adding top-level providers                           |
| `main.tsx`  | React entry point, DOM mounting   | Modifying app bootstrap, adding global providers                        |
| `index.css` | Global styles, Tailwind imports   | Modifying global styles, adding CSS variables                           |
| `index.html`| HTML template                     | Modifying HTML meta, adding external scripts                            |

## Subdirectories

| Directory     | What                              | When to read                                                            |
| ------------- | --------------------------------- | ----------------------------------------------------------------------- |
| `pages/`      | Route-level page components       | Implementing pages, modifying page layouts                              |
| `components/` | Reusable UI components            | Building UI features, modifying shared components                       |
| `hooks/`      | Custom React hooks                | Implementing state logic, adding shared hooks                           |
| `lib/`        | Utility functions, helpers        | Adding utilities, modifying helper functions                            |
| `types/`      | TypeScript type definitions       | Adding types, understanding data shapes                                 |
