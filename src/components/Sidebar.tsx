import { useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Inbox,
  FolderOpen,
  Play,
  Settings,
  GraduationCap,
  PanelLeftClose,
  PanelLeft
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

const navItems = [
  { path: '/', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/inbox', label: 'Inbox', icon: Inbox },
  { path: '/projects', label: 'Projects', icon: FolderOpen },
  { path: '/running', label: 'Running', icon: Play },
  { path: '/settings', label: 'Settings', icon: Settings },
]

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false)
  const location = useLocation()

  const isActive = (path: string) => {
    if (path === '/') {
      return location.pathname === '/'
    }
    return location.pathname.startsWith(path)
  }

  return (
    <nav className={cn(
      "bg-sidebar h-full flex flex-col border-r border-sidebar-border transition-all duration-200",
      collapsed ? "w-[72px] p-3" : "w-56 p-4"
    )}>
      <div className={cn(
        "flex items-center mb-6",
        collapsed ? "justify-center" : "gap-2 px-2"
      )}>
        <GraduationCap className={cn("text-primary shrink-0", collapsed ? "size-7" : "size-6")} />
        {!collapsed && (
          <h1 className="text-lg font-bold text-sidebar-foreground">AI Learning</h1>
        )}
      </div>

      <TooltipProvider delayDuration={0}>
        <ul className={cn("flex-1", collapsed ? "flex flex-col items-center gap-4" : "space-y-1")}>
          {navItems.map(({ path, label, icon: Icon }) => {
            const active = isActive(path)

            return (
              <li key={path}>
                {collapsed ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Link
                        to={path}
                        className={cn(
                          'flex items-center justify-center size-11 rounded-xl transition-all cursor-pointer outline-none',
                          active
                            ? 'bg-primary text-primary-foreground shadow-md'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        )}
                      >
                        <Icon className="size-5" />
                      </Link>
                    </TooltipTrigger>
                    <TooltipContent side="right" sideOffset={12}>
                      {label}
                    </TooltipContent>
                  </Tooltip>
                ) : (
                  <NavLink
                    to={path}
                    end={path === '/'}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 px-3 py-2 rounded-lg transition-colors cursor-pointer',
                        isActive
                          ? 'bg-primary text-primary-foreground'
                          : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                      )
                    }
                  >
                    <Icon className="size-4" />
                    <span>{label}</span>
                  </NavLink>
                )}
              </li>
            )
          })}
        </ul>
      </TooltipProvider>

      {/* Collapse toggle button */}
      <div className={cn(collapsed && "flex justify-center")}>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setCollapsed(!collapsed)}
          className={cn(
            "mt-auto text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent",
            collapsed ? "size-11 p-0" : ""
          )}
        >
          {collapsed ? (
            <PanelLeft className="size-5" />
          ) : (
            <>
              <PanelLeftClose className="size-4" />
              <span className="ml-2">Collapse</span>
            </>
          )}
        </Button>
      </div>
    </nav>
  )
}
