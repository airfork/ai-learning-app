import { InputHTMLAttributes } from 'react'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
}

export default function Input({ label, className = '', ...props }: InputProps) {
  return (
    <label className="block">
      <span className="text-sm text-gray-400 mb-1 block">{label}</span>
      <input
        className={`w-full bg-surface-lighter border border-surface-lighter rounded-lg px-3 py-2
          text-white focus:outline-none focus:border-accent ${className}`}
        {...props}
      />
    </label>
  )
}
