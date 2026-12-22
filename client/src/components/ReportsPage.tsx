'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import NityaSevaReport from '@/components/NityaSevaReport'
import CouponsReport from '@/components/CouponsReport'
import StandardReport from '@/components/StandardReport'
import CompleteSevaReport from '@/components/CompleteSevaReport'
import BhatCommissionReport from '@/components/BhatCommissionReport'
import HallBookingReport from '@/components/HallBookingReport'
import SalesReport from '@/components/SalesReport'
import BankCollectionsReport from '@/components/BankCollectionsReport'

const reportOptions = [
  { value: 'complete', label: 'Complete Seva Receipt' },
  { value: 'bank', label: 'Bank Collections' },
  { value: 'bhat', label: 'Bhat Commission Report' },
  { value: 'nitya', label: 'Nitya Seva' },
  { value: 'shashwatha', label: 'Shashwatha Seva' },
  { value: 'miscellaneous', label: 'Miscellaneous' },
  { value: 'donation', label: 'Donation' },
  { value: 'coupons', label: 'Coupons' },
  { value: 'hall', label: 'Hall Booking Report' },
  { value: 'sales', label: 'Sales Report' },
] as const

type ReportSelection = (typeof reportOptions)[number]['value']

export default function ReportsPage() {
  const [report, setReport] = useState<ReportSelection>('complete')

  return (
    <main className="page module-page reports-index-page">
      <Link className="back-link" href="/dashboard">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to dashboard
      </Link>
      <div className="reports-selector-bar">
        <label htmlFor="report-category">Report</label>
        <select
          id="report-category"
          value={report}
          onChange={(event) => setReport(event.target.value as ReportSelection)}
        >
          {reportOptions.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </div>
      {report === 'complete' ? <CompleteSevaReport /> :
        report === 'bank' ? <BankCollectionsReport /> :
        report === 'nitya' ? <NityaSevaReport /> :
        report === 'coupons' ? <CouponsReport /> :
        report === 'shashwatha' ? <StandardReport kind="shashwatha" /> :
        report === 'donation' ? <StandardReport kind="donation" /> :
        report === 'miscellaneous' ? <StandardReport kind="miscellaneous" /> :
        report === 'bhat' ? <BhatCommissionReport /> :
        report === 'hall' ? <HallBookingReport /> :
        report === 'sales' ? <SalesReport /> :
          <CompleteSevaReport />}
    </main>
  )
}
