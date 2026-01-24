import { useParams } from 'react-router-dom'

export default function ProjectDetail() {
  const { id } = useParams()

  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Project Detail</h2>
      <p className="text-gray-400">Project ID: {id}</p>
    </div>
  )
}
