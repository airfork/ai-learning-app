import { HashRouter, Routes, Route } from 'react-router-dom'
import { Toaster } from 'sonner'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Inbox from './pages/Inbox'
import InboxDetail from './pages/InboxDetail'
import Projects from './pages/Projects'
import ProjectDetail from './pages/ProjectDetail'
import Running from './pages/Running'
import Settings from './pages/Settings'

export default function App() {
  return (
    <>
      <HashRouter>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="inbox" element={<Inbox />} />
            <Route path="inbox/:id" element={<InboxDetail />} />
            <Route path="projects" element={<Projects />} />
            <Route path="projects/:id" element={<ProjectDetail />} />
            <Route path="running" element={<Running />}>
              <Route index element={null} />
              <Route path=":projectId" element={null} />
            </Route>
            <Route path="settings" element={<Settings />} />
          </Route>
        </Routes>
      </HashRouter>
      <Toaster richColors position="bottom-right" />
    </>
  )
}
