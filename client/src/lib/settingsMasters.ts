import {
  BookOpenCheck,
  CalendarDays,
  HandCoins,
  Landmark,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Ticket,
  UserRound,
  UsersRound,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export const sevaMasterOptions: Array<{ slug: string; label: string; icon: LucideIcon }> = [
  { slug: 'deity-master', label: 'Deity Master', icon: Landmark },
  { slug: 'nitya-seva-master', label: 'Nitya Seva Master', icon: BookOpenCheck },
  { slug: 'shashwatha-seva-master', label: 'Shashwatha Seva Master', icon: CalendarDays },
  { slug: 'miscellaneous-receipt-master', label: 'Miscellaneous Receipt Master', icon: ReceiptText },
  { slug: 'donation-type-master', label: 'Donation Type Master', icon: HandCoins },
  { slug: 'coupons-master', label: 'Coupons Master', icon: Ticket },
  { slug: 'sales-master', label: 'Sales Master', icon: ShoppingBag },
]

export type TempleMasterOption = {
  label: string
  icon: LucideIcon
  slug?: string
}

export const templeMasterColumns: TempleMasterOption[][] = [
  [
    { label: 'User Master', icon: UserRound, slug: 'user-master' },
    { label: 'Bank Master', icon: Landmark, slug: 'bank-master' },
  ],
  [
    { label: 'Member Master', icon: UsersRound, slug: 'member-master' },
  ],
  [
    { label: 'User Permission', icon: ShieldCheck, slug: 'user-permission' },
  ],
]

export const settingsSections = [
  { id: 'seva', label: 'Seva / Pooja Master' },
  { id: 'temple', label: 'Temple Master' },
  { id: 'hall', label: 'Hall Booking Settings' },
] as const

export type SettingsSectionId = (typeof settingsSections)[number]['id']
