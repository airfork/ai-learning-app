import { ComponentType } from 'react'
import {
  DiJavascript1,
  DiPython,
  DiRuby,
  DiGo,
  DiRust,
  DiJava,
  DiPhp,
  DiSwift,
  DiHtml5,
  DiCss3,
  DiSass,
  DiReact,
  DiMarkdown,
  DiGit,
  DiDocker,
  DiNpm,
  DiTerminal,
  DiDatabase,
} from 'react-icons/di'
import {
  SiTypescript,
  SiCplusplus,
  SiC,
  SiSharp,
  SiKotlin,
  SiScala,
  SiRubyonrails,
  SiVuedotjs,
  SiSvelte,
  SiAngular,
  SiTailwindcss,
  SiJson,
  SiYaml,
  SiToml,
  SiGraphql,
  SiLua,
  SiElixir,
  SiErlang,
  SiHaskell,
  SiOcaml,
  SiR,
  SiJulia,
  SiTerraform,
  SiKubernetes,
  SiWebpack,
  SiVite,
  SiEslint,
  SiPrettier,
  SiJest,
  SiVitest,
  SiBabel,
  SiEditorconfig,
  SiGnubash,
  SiClojure,
  SiPerl,
  SiDart,
  SiZig,
  SiNim,
  SiAssemblyscript,
  SiSolidity,
  SiJupyter,
} from 'react-icons/si'
import { VscFile, VscGear, VscLock, VscKey, VscSettingsGear } from 'react-icons/vsc'
import { cn } from './utils'

interface IconConfig {
  icon: ComponentType<{ className?: string }>
  color: string
}

// Extension to icon mapping
const extensionIcons: Record<string, IconConfig> = {
  // JavaScript family
  js: { icon: DiJavascript1, color: 'text-yellow-400' },
  mjs: { icon: DiJavascript1, color: 'text-yellow-400' },
  cjs: { icon: DiJavascript1, color: 'text-yellow-400' },
  jsx: { icon: DiReact, color: 'text-cyan-400' },

  // TypeScript family
  ts: { icon: SiTypescript, color: 'text-blue-500' },
  tsx: { icon: DiReact, color: 'text-blue-400' },
  mts: { icon: SiTypescript, color: 'text-blue-500' },
  cts: { icon: SiTypescript, color: 'text-blue-500' },
  'd.ts': { icon: SiTypescript, color: 'text-blue-300' },

  // Python
  py: { icon: DiPython, color: 'text-yellow-500' },
  pyw: { icon: DiPython, color: 'text-yellow-500' },
  pyx: { icon: DiPython, color: 'text-yellow-500' },
  pyi: { icon: DiPython, color: 'text-yellow-300' },
  ipynb: { icon: SiJupyter, color: 'text-orange-500' },

  // Ruby
  rb: { icon: DiRuby, color: 'text-red-500' },
  erb: { icon: SiRubyonrails, color: 'text-red-400' },
  rake: { icon: DiRuby, color: 'text-red-500' },
  gemspec: { icon: DiRuby, color: 'text-red-500' },

  // Go
  go: { icon: DiGo, color: 'text-cyan-500' },
  mod: { icon: DiGo, color: 'text-cyan-400' },
  sum: { icon: DiGo, color: 'text-cyan-400' },

  // Rust
  rs: { icon: DiRust, color: 'text-orange-600' },

  // Java/JVM
  java: { icon: DiJava, color: 'text-red-600' },
  kt: { icon: SiKotlin, color: 'text-purple-500' },
  kts: { icon: SiKotlin, color: 'text-purple-500' },
  scala: { icon: SiScala, color: 'text-red-500' },
  groovy: { icon: DiJava, color: 'text-blue-400' },
  clj: { icon: SiClojure, color: 'text-green-500' },
  cljs: { icon: SiClojure, color: 'text-green-500' },

  // C/C++/C#
  c: { icon: SiC, color: 'text-blue-500' },
  h: { icon: SiC, color: 'text-blue-400' },
  cpp: { icon: SiCplusplus, color: 'text-blue-600' },
  cc: { icon: SiCplusplus, color: 'text-blue-600' },
  cxx: { icon: SiCplusplus, color: 'text-blue-600' },
  hpp: { icon: SiCplusplus, color: 'text-blue-500' },
  hxx: { icon: SiCplusplus, color: 'text-blue-500' },
  cs: { icon: SiSharp, color: 'text-purple-600' },

  // PHP
  php: { icon: DiPhp, color: 'text-indigo-400' },
  phtml: { icon: DiPhp, color: 'text-indigo-400' },

  // Swift/Objective-C
  swift: { icon: DiSwift, color: 'text-orange-500' },
  m: { icon: DiSwift, color: 'text-orange-400' },
  mm: { icon: DiSwift, color: 'text-orange-400' },

  // Web
  html: { icon: DiHtml5, color: 'text-orange-500' },
  htm: { icon: DiHtml5, color: 'text-orange-500' },
  css: { icon: DiCss3, color: 'text-blue-500' },
  scss: { icon: DiSass, color: 'text-pink-500' },
  sass: { icon: DiSass, color: 'text-pink-500' },
  less: { icon: DiCss3, color: 'text-blue-400' },
  vue: { icon: SiVuedotjs, color: 'text-green-500' },
  svelte: { icon: SiSvelte, color: 'text-orange-600' },
  angular: { icon: SiAngular, color: 'text-red-500' },

  // Data formats
  json: { icon: SiJson, color: 'text-yellow-500' },
  yaml: { icon: SiYaml, color: 'text-red-400' },
  yml: { icon: SiYaml, color: 'text-red-400' },
  xml: { icon: VscFile, color: 'text-orange-400' },
  toml: { icon: SiToml, color: 'text-gray-400' },
  sql: { icon: DiDatabase, color: 'text-blue-400' },
  graphql: { icon: SiGraphql, color: 'text-pink-500' },
  gql: { icon: SiGraphql, color: 'text-pink-500' },

  // Shell/Scripts
  sh: { icon: DiTerminal, color: 'text-green-400' },
  bash: { icon: SiGnubash, color: 'text-green-500' },
  zsh: { icon: DiTerminal, color: 'text-green-400' },
  fish: { icon: DiTerminal, color: 'text-green-400' },
  ps1: { icon: DiTerminal, color: 'text-blue-500' },
  bat: { icon: DiTerminal, color: 'text-green-300' },
  cmd: { icon: DiTerminal, color: 'text-green-300' },

  // Functional languages
  hs: { icon: SiHaskell, color: 'text-purple-400' },
  lhs: { icon: SiHaskell, color: 'text-purple-400' },
  ml: { icon: SiOcaml, color: 'text-orange-500' },
  mli: { icon: SiOcaml, color: 'text-orange-400' },
  fs: { icon: SiSharp, color: 'text-blue-400' },
  fsx: { icon: SiSharp, color: 'text-blue-400' },
  ex: { icon: SiElixir, color: 'text-purple-500' },
  exs: { icon: SiElixir, color: 'text-purple-400' },
  erl: { icon: SiErlang, color: 'text-red-400' },
  hrl: { icon: SiErlang, color: 'text-red-400' },

  // Scientific
  r: { icon: SiR, color: 'text-blue-500' },
  R: { icon: SiR, color: 'text-blue-500' },
  jl: { icon: SiJulia, color: 'text-purple-500' },
  mat: { icon: SiR, color: 'text-orange-400' },

  // Documentation
  md: { icon: DiMarkdown, color: 'text-gray-400' },
  mdx: { icon: DiMarkdown, color: 'text-yellow-400' },
  rst: { icon: VscFile, color: 'text-gray-400' },
  txt: { icon: VscFile, color: 'text-gray-400' },

  // DevOps
  dockerfile: { icon: DiDocker, color: 'text-blue-500' },
  tf: { icon: SiTerraform, color: 'text-purple-600' },
  hcl: { icon: SiTerraform, color: 'text-purple-600' },

  // Other languages
  lua: { icon: SiLua, color: 'text-blue-400' },
  pl: { icon: SiPerl, color: 'text-blue-300' },
  pm: { icon: SiPerl, color: 'text-blue-300' },
  dart: { icon: SiDart, color: 'text-blue-400' },
  zig: { icon: SiZig, color: 'text-orange-500' },
  nim: { icon: SiNim, color: 'text-yellow-400' },
  wasm: { icon: SiAssemblyscript, color: 'text-purple-500' },
  sol: { icon: SiSolidity, color: 'text-gray-400' },

  // Config files by extension
  env: { icon: VscKey, color: 'text-yellow-500' },
  lock: { icon: VscLock, color: 'text-gray-500' },
  gitignore: { icon: DiGit, color: 'text-orange-500' },
  gitattributes: { icon: DiGit, color: 'text-orange-500' },
  editorconfig: { icon: SiEditorconfig, color: 'text-gray-400' },
}

// Special filename mappings (exact match)
const filenameIcons: Record<string, IconConfig> = {
  // Package managers
  'package.json': { icon: DiNpm, color: 'text-red-500' },
  'package-lock.json': { icon: DiNpm, color: 'text-red-400' },
  'yarn.lock': { icon: VscLock, color: 'text-blue-400' },
  'pnpm-lock.yaml': { icon: VscLock, color: 'text-orange-500' },
  'bun.lockb': { icon: VscLock, color: 'text-pink-400' },
  'Cargo.toml': { icon: DiRust, color: 'text-orange-600' },
  'Cargo.lock': { icon: DiRust, color: 'text-orange-500' },
  'go.mod': { icon: DiGo, color: 'text-cyan-500' },
  'go.sum': { icon: DiGo, color: 'text-cyan-400' },
  'Gemfile': { icon: DiRuby, color: 'text-red-500' },
  'Gemfile.lock': { icon: DiRuby, color: 'text-red-400' },
  'requirements.txt': { icon: DiPython, color: 'text-yellow-500' },
  'Pipfile': { icon: DiPython, color: 'text-yellow-500' },
  'Pipfile.lock': { icon: DiPython, color: 'text-yellow-400' },
  'pyproject.toml': { icon: DiPython, color: 'text-yellow-500' },
  'setup.py': { icon: DiPython, color: 'text-yellow-500' },
  'composer.json': { icon: DiPhp, color: 'text-indigo-400' },
  'composer.lock': { icon: DiPhp, color: 'text-indigo-300' },

  // TypeScript configs
  'tsconfig.json': { icon: SiTypescript, color: 'text-blue-500' },
  'tsconfig.node.json': { icon: SiTypescript, color: 'text-blue-500' },
  'tsconfig.app.json': { icon: SiTypescript, color: 'text-blue-500' },
  'jsconfig.json': { icon: DiJavascript1, color: 'text-yellow-400' },

  // Build tools
  'vite.config.ts': { icon: SiVite, color: 'text-purple-500' },
  'vite.config.js': { icon: SiVite, color: 'text-purple-500' },
  'webpack.config.js': { icon: SiWebpack, color: 'text-blue-400' },
  'webpack.config.ts': { icon: SiWebpack, color: 'text-blue-400' },
  'rollup.config.js': { icon: VscGear, color: 'text-red-500' },
  'rollup.config.ts': { icon: VscGear, color: 'text-red-500' },
  'esbuild.config.js': { icon: VscGear, color: 'text-yellow-500' },
  '.babelrc': { icon: SiBabel, color: 'text-yellow-400' },
  'babel.config.js': { icon: SiBabel, color: 'text-yellow-400' },
  'babel.config.json': { icon: SiBabel, color: 'text-yellow-400' },

  // Linters/Formatters
  '.eslintrc': { icon: SiEslint, color: 'text-purple-500' },
  '.eslintrc.js': { icon: SiEslint, color: 'text-purple-500' },
  '.eslintrc.json': { icon: SiEslint, color: 'text-purple-500' },
  '.eslintrc.cjs': { icon: SiEslint, color: 'text-purple-500' },
  'eslint.config.js': { icon: SiEslint, color: 'text-purple-500' },
  'eslint.config.mjs': { icon: SiEslint, color: 'text-purple-500' },
  '.prettierrc': { icon: SiPrettier, color: 'text-pink-400' },
  '.prettierrc.js': { icon: SiPrettier, color: 'text-pink-400' },
  '.prettierrc.json': { icon: SiPrettier, color: 'text-pink-400' },
  'prettier.config.js': { icon: SiPrettier, color: 'text-pink-400' },
  '.editorconfig': { icon: SiEditorconfig, color: 'text-gray-400' },

  // Testing
  'jest.config.js': { icon: SiJest, color: 'text-red-400' },
  'jest.config.ts': { icon: SiJest, color: 'text-red-400' },
  'vitest.config.ts': { icon: SiVitest, color: 'text-green-500' },
  'vitest.config.js': { icon: SiVitest, color: 'text-green-500' },

  // Docker
  'Dockerfile': { icon: DiDocker, color: 'text-blue-500' },
  'docker-compose.yml': { icon: DiDocker, color: 'text-blue-500' },
  'docker-compose.yaml': { icon: DiDocker, color: 'text-blue-500' },
  '.dockerignore': { icon: DiDocker, color: 'text-blue-400' },

  // Kubernetes
  'kubernetes.yml': { icon: SiKubernetes, color: 'text-blue-500' },
  'kubernetes.yaml': { icon: SiKubernetes, color: 'text-blue-500' },

  // Git
  '.gitignore': { icon: DiGit, color: 'text-orange-500' },
  '.gitattributes': { icon: DiGit, color: 'text-orange-500' },
  '.gitmodules': { icon: DiGit, color: 'text-orange-500' },

  // Tailwind
  'tailwind.config.js': { icon: SiTailwindcss, color: 'text-cyan-400' },
  'tailwind.config.ts': { icon: SiTailwindcss, color: 'text-cyan-400' },
  'tailwind.config.cjs': { icon: SiTailwindcss, color: 'text-cyan-400' },

  // Environment
  '.env': { icon: VscKey, color: 'text-yellow-500' },
  '.env.local': { icon: VscKey, color: 'text-yellow-500' },
  '.env.development': { icon: VscKey, color: 'text-yellow-500' },
  '.env.production': { icon: VscKey, color: 'text-yellow-500' },
  '.env.test': { icon: VscKey, color: 'text-yellow-500' },
  '.env.example': { icon: VscKey, color: 'text-yellow-400' },

  // Database
  'schema.sql': { icon: DiDatabase, color: 'text-blue-400' },
  'schema.prisma': { icon: DiDatabase, color: 'text-teal-500' },

  // Misc
  'Makefile': { icon: VscSettingsGear, color: 'text-orange-400' },
  'CMakeLists.txt': { icon: VscSettingsGear, color: 'text-blue-400' },
  'README.md': { icon: DiMarkdown, color: 'text-blue-400' },
  'LICENSE': { icon: VscFile, color: 'text-yellow-500' },
  'LICENSE.md': { icon: VscFile, color: 'text-yellow-500' },
  'CHANGELOG.md': { icon: DiMarkdown, color: 'text-green-400' },
  'CONTRIBUTING.md': { icon: DiMarkdown, color: 'text-purple-400' },
}

// Default icon config
const defaultIcon: IconConfig = {
  icon: VscFile,
  color: 'text-muted-foreground',
}

/**
 * Get icon configuration for a filename
 */
export function getFileIconConfig(filename: string): IconConfig {
  // Check exact filename match first
  if (filenameIcons[filename]) {
    return filenameIcons[filename]
  }

  // Check for .d.ts files
  if (filename.endsWith('.d.ts')) {
    return extensionIcons['d.ts']
  }

  // Get extension
  const lastDot = filename.lastIndexOf('.')
  if (lastDot === -1) {
    // No extension - check for special files like Makefile, Dockerfile
    const lowerName = filename.toLowerCase()
    if (lowerName === 'dockerfile') {
      return extensionIcons.dockerfile
    }
    if (lowerName === 'makefile') {
      return filenameIcons['Makefile']
    }
    return defaultIcon
  }

  const ext = filename.slice(lastDot + 1).toLowerCase()

  // Check extension mapping
  if (extensionIcons[ext]) {
    return extensionIcons[ext]
  }

  return defaultIcon
}

interface FileIconProps {
  filename: string
  className?: string
  size?: 'sm' | 'md' | 'lg'
}

const sizeClasses = {
  sm: 'size-3.5',
  md: 'size-4',
  lg: 'size-5',
}

/**
 * File icon component that renders the appropriate icon based on filename
 */
export function FileIcon({ filename, className, size = 'sm' }: FileIconProps) {
  const { icon: Icon, color } = getFileIconConfig(filename)

  return <Icon className={cn(sizeClasses[size], 'shrink-0', color, className)} />
}
