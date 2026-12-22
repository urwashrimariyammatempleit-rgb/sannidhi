import { ArrowLeft, Coins } from 'lucide-react'
import Link from 'next/link'
import type { TempleModule } from '@/lib/modules'

export default function ModuleWorkspace({ module }: { module: TempleModule }) {
  const Icon = module.icon

  return (
    <main className="page module-page">
      <Link className="back-link" href="/dashboard">
        <ArrowLeft size={16} />
        Back to dashboard
      </Link>
      <section className="module-placeholder">
        <span className="placeholder-icon">
          <Icon size={27} strokeWidth={1.7} />
        </span>
        <span className="welcome-eyebrow">TEMPLE OPERATIONS</span>
        <h1>{module.name}</h1>
        <p>
          This module has its own workspace. Its workflow will be added after the reference
          screens and operating details are provided.
        </p>
        <div className="module-note">
          <Coins size={16} />
          <span>No rates, categories, or transaction rules have been assumed.</span>
        </div>
        <Link className="primary-button" href="/dashboard">
          Return to dashboard
        </Link>
      </section>
    </main>
  )
}
