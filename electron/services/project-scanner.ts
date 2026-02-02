import fs from 'fs'
import path from 'path'

export interface ScannedProject {
  name: string
  path: string
  languages: string[]
  frameworks: string[]
  hasTests: boolean
  packageManager: string | null
  runCommand: string | null
}

const LANGUAGE_EXTENSIONS: Record<string, string> = {
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.py': 'Python',
  '.java': 'Java',
  '.go': 'Go',
  '.rs': 'Rust',
  '.rb': 'Ruby',
  '.php': 'PHP',
  '.c': 'C',
  '.cpp': 'C++',
  '.cs': 'C#',
  '.swift': 'Swift',
  '.kt': 'Kotlin'
}

export function detectLanguages(projectPath: string): string[] {
  const languages = new Set<string>()

  function scanDir(dirPath: string, depth: number) {
    if (depth > 3) return

    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true })

      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'build') {
          continue
        }

        const fullPath = path.join(dirPath, entry.name)

        if (entry.isDirectory()) {
          scanDir(fullPath, depth + 1)
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name)
          const language = LANGUAGE_EXTENSIONS[ext]
          if (language) {
            languages.add(language)
          }
        }
      }
    } catch (err) {
      // Skip directories we can't read
    }
  }

  scanDir(projectPath, 0)
  return Array.from(languages)
}

export function detectFrameworksAndPackageManager(projectPath: string): {
  frameworks: string[]
  packageManager: string | null
  runCommand: string | null
} {
  const frameworks: string[] = []
  let packageManager: string | null = null
  let runCommand: string | null = null

  const packageJsonPath = path.join(projectPath, 'package.json')
  if (fs.existsSync(packageJsonPath)) {
    try {
      const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'))
      const allDeps = {
        ...packageJson.dependencies,
        ...packageJson.devDependencies
      }

      if (allDeps.react) frameworks.push('React')
      if (allDeps.vue) frameworks.push('Vue')
      if (allDeps.angular || allDeps['@angular/core']) frameworks.push('Angular')
      if (allDeps.express) frameworks.push('Express')
      if (allDeps.next) frameworks.push('Next.js')
      if (allDeps.nuxt) frameworks.push('Nuxt')
      if (allDeps.svelte) frameworks.push('Svelte')
      if (allDeps.nest || allDeps['@nestjs/core']) frameworks.push('NestJS')
      if (allDeps.fastify) frameworks.push('Fastify')

      if (fs.existsSync(path.join(projectPath, 'pnpm-lock.yaml'))) {
        packageManager = 'pnpm'
      } else if (fs.existsSync(path.join(projectPath, 'yarn.lock'))) {
        packageManager = 'yarn'
      } else if (fs.existsSync(path.join(projectPath, 'package-lock.json'))) {
        packageManager = 'npm'
      } else {
        packageManager = 'npm'
      }

      if (packageJson.scripts) {
        if (packageJson.scripts.dev) {
          runCommand = `${packageManager} run dev`
        } else if (packageJson.scripts.start) {
          runCommand = `${packageManager} start`
        }
      }
    } catch (err) {
      // Invalid package.json
    }
  }

  const requirementsPath = path.join(projectPath, 'requirements.txt')
  if (fs.existsSync(requirementsPath)) {
    try {
      const requirements = fs.readFileSync(requirementsPath, 'utf-8')
      if (requirements.includes('flask')) frameworks.push('Flask')
      if (requirements.includes('django')) frameworks.push('Django')
      if (requirements.includes('fastapi')) frameworks.push('FastAPI')

      packageManager = 'pip'
    } catch (err) {
      // Invalid requirements.txt
    }
  }

  const cargoTomlPath = path.join(projectPath, 'Cargo.toml')
  if (fs.existsSync(cargoTomlPath)) {
    packageManager = 'cargo'
    runCommand = 'cargo run'
  }

  const goModPath = path.join(projectPath, 'go.mod')
  if (fs.existsSync(goModPath)) {
    packageManager = 'go'
    runCommand = 'go run .'
  }

  return { frameworks, packageManager, runCommand }
}

function hasTests(projectPath: string): boolean {
  const testDirs = ['test', 'tests', '__tests__', 'spec']

  for (const testDir of testDirs) {
    if (fs.existsSync(path.join(projectPath, testDir))) {
      return true
    }
  }

  return false
}

export function scanDirectory(dirPath: string): ScannedProject[] {
  const projects: ScannedProject[] = []

  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true })

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) {
        continue
      }

      const projectPath = path.join(dirPath, entry.name)
      const languages = detectLanguages(projectPath)

      if (languages.length === 0) {
        continue
      }

      const { frameworks, packageManager, runCommand } = detectFrameworksAndPackageManager(projectPath)
      const hasTestsResult = hasTests(projectPath)

      projects.push({
        name: entry.name,
        path: projectPath,
        languages,
        frameworks,
        hasTests: hasTestsResult,
        packageManager,
        runCommand
      })
    }
  } catch (err) {
    // Directory not accessible
  }

  return projects
}
