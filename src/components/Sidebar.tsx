import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  Inbox,
  FolderOpen,
  Play,
  Settings,
  GraduationCap
} from 'lucide-react'
import { cn } from '@/lib/utils'

const navItems = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/inbox', label: 'Inbox', icon: Inbox },
  { path: '/projects', label: 'Projects', icon: FolderOpen },
  { path: '/running', label: 'Running', icon: Play },
  { path: '/settings', label: 'Settings', icon: Settings },
]

export default function Sidebar() {
  return (
    <nav className="w-56 bg-sidebar h-full p-4 flex flex-col border-r border-sidebar-border">
      <div className="flex items-center gap-2 px-2 mb-8">
        <GraduationCap className="size-6 text-primary" />
        <h1 className="text-lg font-bold text-sidebar-foreground">AI Learning</h1>
      </div>
      <ul className="space-y-1">
        {navItems.map(({ path, label, icon: Icon }) => (
          <li key={path}>
            <NavLink
              to={path}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 px-3 py-2 rounded-lg transition-colors',
                  isActive
                    ? 'bg-sidebar-primary text-sidebar-primary-foreground'
                    : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                )
              }
            >
              <Icon className="size-4" />
              <span>{label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
