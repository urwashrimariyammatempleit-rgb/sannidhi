import { NamedMaster } from '@/components/settings/NamedMaster'
import { miscellaneousReceiptItemsApi } from '@/services/namedMasters'

export function MiscellaneousReceiptMaster() {
  return (
    <NamedMaster
      title="Miscellaneous Receipt Master"
      entryLabel="Receipt Item"
      description="Manage the items available for miscellaneous receipts."
      filePrefix="miscellaneous-receipt-items"
      api={miscellaneousReceiptItemsApi}
    />
  )
}
