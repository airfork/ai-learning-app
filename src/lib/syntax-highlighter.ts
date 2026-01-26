import { createHighlighter, type Highlighter, type BundledLanguage } from 'shiki'

// Type for languages we support (subset of BundledLanguage plus plaintext)
type SupportedLanguage = BundledLanguage | 'plaintext'

// Language mappings from file extensions to shiki language identifiers
const languageMap: Record<string, BundledLanguage> = {
  // JavaScript/TypeScript family
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  tsx: 'tsx',
  mts: 'typescript',
  cts: 'typescript',

  // Python
  py: 'python',
  pyw: 'python',
  pyx: 'python',
  pyi: 'python',

  // Ruby
  rb: 'ruby',
  erb: 'erb',
  rake: 'ruby',
  gemspec: 'ruby',

  // Go
  go: 'go',
  mod: 'go',

  // Rust
  rs: 'rust',

  // Java/JVM
  java: 'java',
  kt: 'kotlin',
  kts: 'kotlin',
  scala: 'scala',
  groovy: 'groovy',
  clj: 'clojure',
  cljs: 'clojure',

  // C/C++/C#
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  hxx: 'cpp',
  cs: 'csharp',

  // PHP
  php: 'php',
  phtml: 'php',

  // Swift/Objective-C
  swift: 'swift',
  m: 'objective-c',
  mm: 'objective-cpp',

  // Web
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'scss',
  sass: 'sass',
  less: 'less',
  vue: 'vue',
  svelte: 'svelte',

  // Data formats
  json: 'json',
  jsonc: 'jsonc',
  yaml: 'yaml',
  yml: 'yaml',
  xml: 'xml',
  toml: 'toml',
  sql: 'sql',
  graphql: 'graphql',
  gql: 'graphql',

  // Shell/Scripts
  sh: 'shellscript',
  bash: 'shellscript',
  zsh: 'shellscript',
  fish: 'fish',
  ps1: 'powershell',
  bat: 'bat',
  cmd: 'bat',

  // Functional languages
  hs: 'haskell',
  lhs: 'haskell',
  ml: 'ocaml',
  mli: 'ocaml',
  fs: 'fsharp',
  fsx: 'fsharp',
  ex: 'elixir',
  exs: 'elixir',
  erl: 'erlang',

  // Scientific
  r: 'r',
  R: 'r',
  jl: 'julia',
  mat: 'matlab',

  // Documentation
  md: 'markdown',
  mdx: 'mdx',

  // DevOps
  dockerfile: 'dockerfile',
  tf: 'hcl',
  hcl: 'hcl',

  // Other languages
  lua: 'lua',
  pl: 'perl',
  pm: 'perl',
  dart: 'dart',
  zig: 'zig',
  nim: 'nim',
  wasm: 'wasm',
  sol: 'solidity',

  // Config files
  env: 'shellscript',
  ini: 'ini',
  conf: 'ini',
  cfg: 'ini',

  // Markup
  tex: 'latex',
  latex: 'latex',
  log: 'log',

  // Misc
  makefile: 'make',
  cmake: 'cmake',
  diff: 'diff',
  patch: 'diff',
  asm: 'asm',
  s: 'asm',
  prisma: 'prisma',
  proto: 'proto',
  nginx: 'nginx',
  coffee: 'coffeescript',
  elm: 'elm',
  haml: 'haml',
  pug: 'pug',
  jade: 'pug',
  styl: 'stylus',
  vim: 'viml',
  reg: 'reg',
  csv: 'csv',
  tsv: 'csv',
}

// Special filename mappings
const filenameLanguageMap: Record<string, BundledLanguage> = {
  Dockerfile: 'dockerfile',
  Makefile: 'make',
  CMakeLists: 'cmake',
  Jenkinsfile: 'groovy',
  Vagrantfile: 'ruby',
  Gemfile: 'ruby',
  Rakefile: 'ruby',
  '.gitignore': 'shellscript',
  '.gitattributes': 'shellscript',
  '.editorconfig': 'ini',
  '.env': 'shellscript',
  '.env.local': 'shellscript',
  '.env.development': 'shellscript',
  '.env.production': 'shellscript',
  '.env.test': 'shellscript',
  '.env.example': 'shellscript',
}

// Theme to use for syntax highlighting
const THEME = 'one-dark-pro'

// Singleton highlighter instance
let highlighterInstance: Highlighter | null = null
let highlighterPromise: Promise<Highlighter> | null = null

// Set of loaded languages
const loadedLanguages = new Set<string>()

/**
 * Get language identifier from filename
 */
export function getLanguageFromFilename(filename: string): SupportedLanguage {
  // Check exact filename match first
  if (filenameLanguageMap[filename]) {
    return filenameLanguageMap[filename]
  }

  // Check for special files without extensions
  const basename = filename.split('/').pop() || filename
  if (filenameLanguageMap[basename]) {
    return filenameLanguageMap[basename]
  }

  // Handle .d.ts files
  if (filename.endsWith('.d.ts')) {
    return 'typescript'
  }

  // Get extension
  const lastDot = filename.lastIndexOf('.')
  if (lastDot === -1) {
    // No extension - check common extensionless files
    const lowerBasename = basename.toLowerCase()
    if (lowerBasename === 'dockerfile') return 'dockerfile'
    if (lowerBasename === 'makefile') return 'make'
    if (lowerBasename === 'cmakelists.txt') return 'cmake'
    return 'plaintext'
  }

  const ext = filename.slice(lastDot + 1).toLowerCase()
  return languageMap[ext] || 'plaintext'
}

/**
 * Get singleton highlighter instance
 * Lazy loads languages as needed
 */
export async function getHighlighter(): Promise<Highlighter> {
  // Return existing instance if available
  if (highlighterInstance) {
    return highlighterInstance
  }

  // Return existing promise if initialization is in progress
  if (highlighterPromise) {
    return highlighterPromise
  }

  // Create new highlighter with minimal initial languages
  highlighterPromise = createHighlighter({
    themes: [THEME],
    langs: [], // Start with no languages, load on demand
  })

  highlighterInstance = await highlighterPromise
  return highlighterInstance
}

/**
 * Ensure a language is loaded in the highlighter
 */
async function ensureLanguageLoaded(
  highlighter: Highlighter,
  lang: SupportedLanguage
): Promise<void> {
  if (lang === 'plaintext' || loadedLanguages.has(lang)) {
    return
  }

  try {
    await highlighter.loadLanguage(lang)
    loadedLanguages.add(lang)
  } catch {
    // Language not available, will fall back to plaintext
    console.warn(`Failed to load language: ${lang}`)
  }
}

/**
 * Highlight code with syntax colors
 * Returns HTML string with syntax highlighting
 */
export async function highlightCode(
  code: string,
  filename: string,
  theme: string = THEME
): Promise<string> {
  const highlighter = await getHighlighter()
  const lang = getLanguageFromFilename(filename)

  // Ensure the language is loaded
  await ensureLanguageLoaded(highlighter, lang)

  // Check if language was successfully loaded
  const loadedLangs = highlighter.getLoadedLanguages()
  const effectiveLang = loadedLangs.includes(lang) ? lang : 'plaintext'

  try {
    const html = highlighter.codeToHtml(code, {
      lang: effectiveLang,
      theme,
    })
    return html
  } catch (error) {
    console.error('Failed to highlight code:', error)
    // Return escaped code as fallback
    const escaped = code
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
    return `<pre class="shiki"><code>${escaped}</code></pre>`
  }
}

/**
 * Check if a file is likely to have syntax highlighting support
 */
export function hasSyntaxSupport(filename: string): boolean {
  const lang = getLanguageFromFilename(filename)
  return lang !== 'plaintext'
}
