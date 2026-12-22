import {
  BookOpenCheck,
  CalendarDays,
  ChartNoAxesCombined,
  HandCoins,
  Landmark,
  ReceiptText,
  Settings,
  Ticket,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type TempleModule = {
  name: string
  path: string
  icon: LucideIcon
  description: string
}

export const sevaModules: TempleModule[] = [
  {
    name: 'Nitya Seva',
    path: '/nitya-seva',
    icon: BookOpenCheck,
    description: 'Daily seva booking',
  },
  {
    name: 'Shashwatha Seva',
    path: '/shashwat-seva',
    icon: Landmark,
    description: 'Long-term seva records',
  },
  {
    name: 'Donation',
    path: '/donation',
    icon: HandCoins,
    description: 'Donation receipts',
  },
  {
    name: 'Miscellaneous Receipts',
    path: '/miscellaneous-receipts',
    icon: ReceiptText,
    description: 'Other receipt types',
  },
  {
    name: 'Coupons',
    path: '/coupons',
    icon: Ticket,
    description: 'Coupon management',
  },
]

export const otherModules: TempleModule[] = [
  {
    name: 'Reports',
    path: '/reports',
    icon: ChartNoAxesCombined,
    description: 'Collections and activity',
  },
  {
    name: 'Settings',
    path: '/settings',
    icon: Settings,
    description: 'Temple ERP configuration',
  },
  {
    name: 'Hall Booking',
    path: '/hall-booking',
    icon: CalendarDays,
    description: 'Hall booking records',
  },
]

export const allModules: TempleModule[] = [...sevaModules, ...otherModules]
export const workspaceModules = allModules.filter(
  (module) => module.path !== '/settings' && module.path !== '/coupons',
)
