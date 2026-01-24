import { NavLink } from 'react-router-dom'

const navItems = [
  { path: '/', label: 'Dashboard', icon: '📊' },
  { path: '/inbox', label: 'Inbox', icon: '📥' },
  { path: '/projects', label: 'Projects', icon: '📁' },
  { path: '/running', label: 'Running', icon: '▶️' },
  { path: '/settings', label: 'Settings', icon: '⚙️' },
]

export default function Sidebar() {
  return (
    <nav className="w-56 bg-surface-light h-full p-4 flex flex-col">
      <h1 className="text-xl font-bold text-white mb-8 px-2">AI Learning</h1>
      <ul className="space-y-1">
        {navItems.map(({ path, label, icon }) => (
          <li key={path}>
            <NavLink
              to={path}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-lg transition-colors ${
                  isActive
                    ? 'bg-accent text-white'
                    : 'text-gray-400 hover:bg-surface-lighter hover:text-white'
                }`
              }
            >
              <span>{icon}</span>
              <span>{label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
