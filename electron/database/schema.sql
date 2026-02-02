-- Projects table
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  path TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',

  -- Auto-detected fields (JSON)
  languages TEXT DEFAULT '[]',
  frameworks TEXT DEFAULT '[]',
  has_tests INTEGER DEFAULT 0,
  package_manager TEXT,
  run_command TEXT,
  assigned_port INTEGER,
  verification_status TEXT,

  -- AI-generated fields
  concepts TEXT DEFAULT '[]',
  patterns TEXT DEFAULT '[]',
  domain TEXT,
  complexity INTEGER,
  prerequisites TEXT DEFAULT '[]',
  teaches TEXT DEFAULT '[]',
  summary TEXT,

  -- Lesson data
  lesson_file TEXT,
  key_files TEXT DEFAULT '[]',
  reading_order TEXT DEFAULT '[]',

  -- Timestamps
  generated_at TEXT,
  last_indexed TEXT,
  generation_thread_id TEXT,

  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Learning progress table
CREATE TABLE IF NOT EXISTS learning_progress (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  viewed_at TEXT,
  lesson_completed INTEGER DEFAULT 0,
  concepts_exposed TEXT DEFAULT '[]',
  time_spent INTEGER DEFAULT 0,
  chat_history_path TEXT,
  notes TEXT,

  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

-- Process runs table (replaces process_registry)
CREATE TABLE IF NOT EXISTS process_runs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  pid INTEGER,
  command TEXT NOT NULL,
  cwd TEXT NOT NULL,
  port INTEGER,
  status TEXT NOT NULL DEFAULT 'running',
  started_at TEXT,
  stopped_at TEXT,
  exit_code INTEGER,
  log_file TEXT,

  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

-- Generation tasks table
CREATE TABLE IF NOT EXISTS generation_tasks (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  task_type TEXT NOT NULL,
  task_data TEXT NOT NULL,
  dependencies TEXT DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  result TEXT,
  error TEXT,
  iteration INTEGER DEFAULT 0,

  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Generation threads table (inbox items)
CREATE TABLE IF NOT EXISTS generation_threads (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  user_prompt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planning',
  plan TEXT,
  current_task_id TEXT,
  iteration_count INTEGER DEFAULT 0,
  quality_score REAL,

  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
);

-- Generation messages table (thread conversation)
CREATE TABLE IF NOT EXISTS generation_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (thread_id) REFERENCES generation_threads(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_generation_messages_thread ON generation_messages(thread_id);

-- Settings table
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
CREATE INDEX IF NOT EXISTS idx_generation_tasks_thread ON generation_tasks(thread_id);
CREATE INDEX IF NOT EXISTS idx_generation_tasks_status ON generation_tasks(status);
CREATE INDEX IF NOT EXISTS idx_process_runs_status ON process_runs(status);
CREATE INDEX IF NOT EXISTS idx_process_runs_project ON process_runs(project_id, started_at);
