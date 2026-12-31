export function printThermalReceipt(receiptElement: HTMLElement | null): boolean {
  if (!receiptElement) return false

  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '80mm'
  iframe.style.height = '1px'
  iframe.style.border = '0'
  iframe.style.opacity = '0'
  iframe.style.pointerEvents = 'none'
  document.body.appendChild(iframe)

  const printDocument = iframe.contentWindow?.document
  if (!printDocument || !iframe.contentWindow) {
    iframe.remove()
    return false
  }

  printDocument.open()
  printDocument.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      @page { size: 80mm auto; margin: 0; }
      html, body {
        width: 80mm;
        height: auto;
        min-height: 0;
        margin: 0;
        padding: 0;
        background: #fff;
        overflow: visible;
      }
      body {
        print-color-adjust: exact;
        -webkit-print-color-adjust: exact;
      }
      * { box-sizing: border-box; }
      .coupon-receipt-print {
        width: 76mm;
        min-height: 0;
        margin: 0 2mm;
        padding: 1mm 0 2mm;
        color: #000;
        background: #fff;
        font-family: 'Noto Sans Kannada', 'Nirmala UI', Arial, sans-serif;
        font-size: 9.5pt;
        line-height: 1.25;
        break-inside: avoid-page;
      }
      .thermal-receipt-header {
        padding-bottom: 2mm;
        border-bottom: 1px dotted #000;
        text-align: center;
      }
      .thermal-receipt-header h2,
      .thermal-receipt-header p,
      .thermal-receipt-header strong { margin: 0; }
      .thermal-receipt-header h2 { font-size: 14pt; font-weight: 800; line-height: 1.3; }
      .thermal-receipt-header p { margin-top: 0.5mm; font-size: 12pt; line-height: 1.3; }
      .thermal-receipt-header > strong {
        display: block;
        margin-top: 0.5mm;
        font-family: Arial, sans-serif;
        font-size: 11.5pt;
      }
      .thermal-receipt-meta {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 2mm;
        padding: 2mm 0;
        border-bottom: 1px dotted #000;
        font-family: Arial, 'Nirmala UI', sans-serif;
        font-size: 10.5pt;
      }
      .thermal-receipt-meta-left,
      .thermal-receipt-meta-right { display: flex; gap: 1mm; }
      .thermal-receipt-meta-left { align-items: flex-start; flex-wrap: wrap; }
      .thermal-receipt-meta-left strong { font-weight: 800; overflow-wrap: anywhere; }
      .thermal-receipt-meta-right { align-items: flex-start; justify-content: flex-end; text-align: right; }
      .thermal-receipt-meta-right strong { font-size: 10pt; white-space: nowrap; }
      .thermal-receipt-table {
        width: 100%;
        margin-top: 1.5mm;
        border-collapse: collapse;
        table-layout: fixed;
        font-size: 11pt;
        line-height: 1.3;
        break-inside: avoid-page;
      }
      .thermal-receipt-col-number { width: 14%; }
      .thermal-receipt-col-name { width: 46%; }
      .thermal-receipt-col-quantity { width: 14%; }
      .thermal-receipt-col-amount { width: 26%; }
      .thermal-receipt-table th {
        padding: 2mm 0.6mm;
        border-bottom: 1px dotted #000;
        font-size: 11pt;
        font-weight: 800;
        text-align: left;
        vertical-align: bottom;
        overflow-wrap: anywhere;
      }
      .thermal-receipt-table th:first-child {
        padding-right: 1mm;
        text-align: center;
        white-space: nowrap;
        overflow-wrap: normal;
      }
      .thermal-receipt-table th:nth-child(2),
      .thermal-receipt-table td:nth-child(2) { padding-left: 1.4mm; }
      .thermal-receipt-table th:nth-child(3) { white-space: nowrap; }
      .thermal-receipt-table td:first-child { text-align: center; }
      .thermal-receipt-table th:nth-child(3),
      .thermal-receipt-table td:nth-child(3) { text-align: center; }
      .thermal-receipt-table th:nth-child(4),
      .thermal-receipt-table td:nth-child(4) { text-align: right; }
      .thermal-receipt-table td:nth-child(3),
      .thermal-receipt-table td:nth-child(4) { font-size: 12.5pt; font-weight: 800; }
      .thermal-receipt-table td {
        padding: 1.4mm 0.4mm;
        border: 0;
        vertical-align: top;
        overflow-wrap: anywhere;
        font-variant-numeric: tabular-nums;
        font-size: 11.5pt;
      }
      .thermal-receipt-table tr { break-inside: avoid-page; }
      .thermal-receipt-cell-number,
      .thermal-receipt-cell-name { text-align: left; }
      .thermal-receipt-cell-number { font-size: 12pt; font-weight: 800; }
      .thermal-receipt-table .thermal-receipt-cell-name {
        font-size: 11pt;
        font-weight: 700;
        line-height: 1.25;
        white-space: normal;
        overflow-wrap: anywhere;
        word-break: normal;
      }
      .sales-coupon-receipt-print .thermal-receipt-table .sales-coupon-item-row td {
        padding-bottom: 1mm;
        border-bottom: 1px dotted #000;
      }
      .sales-coupon-receipt-print .sales-coupon-item-row td:first-child {
        text-align: center;
      }
      .sales-coupon-receipt-print .sales-coupon-tax-first {
        margin-top: 1mm;
        padding-top: 1mm;
        border-top: 1px dotted #000;
      }
      .sales-coupon-receipt-print .sales-coupon-tax-last {
        padding-bottom: 1mm;
        border-bottom: 1px dotted #000;
      }
      .thermal-receipt-coupon-numbers td {
        padding: 0.5mm 0 1mm;
        border-bottom: 1px dotted #000;
        font-family: Arial, sans-serif;
        font-size: 10pt;
        text-align: left !important;
      }
      .thermal-receipt-coupon-numbers strong {
        display: inline-block;
        margin-right: 2mm;
        font-size: 10pt;
        font-weight: 400;
        overflow-wrap: anywhere;
      }
      .thermal-receipt-total {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        gap: 2mm;
        padding: 2mm 0 0.5mm;
        font-size: 13pt;
        font-weight: 800;
        break-inside: avoid-page;
      }
      .thermal-receipt-payment-mode {
        display: flex;
        justify-content: space-between;
        gap: 3mm;
        padding: 0.5mm 0 1mm;
        font-size: 10.5pt;
        font-weight: 600;
      }
      .thermal-receipt-payment-mode strong { font-size: 11.5pt; font-weight: 700; }
      .thermal-receipt-total strong { font-size: 13.5pt; font-variant-numeric: tabular-nums; }
      .thermal-receipt-tax-row {
        display: flex;
        justify-content: space-between;
        gap: 4mm;
        padding: 1mm 0 0;
        font-family: Arial, sans-serif;
        font-size: 11pt;
        font-variant-numeric: tabular-nums;
      }
      .thermal-receipt-amount-words {
        margin: 0;
        padding: 1mm 0 2mm;
        border-bottom: 1px dotted #000;
        font-family: Arial, sans-serif;
        font-size: 11pt;
        text-align: center;
      }
      .thermal-receipt-thanks {
        padding-top: 2mm;
        font-family: Arial, sans-serif;
        font-size: 12pt;
        font-weight: 700;
        text-align: center;
      }
    </style>
  </head>
  <body>${receiptElement.outerHTML}</body>
</html>`)
  printDocument.close()

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus()
      iframe.contentWindow?.print()
    } finally {
      window.setTimeout(() => iframe.remove(), 1000)
    }
  }, 100)

  return true
}
