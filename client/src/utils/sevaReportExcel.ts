import type { Cell, SheetData } from 'write-excel-file/universal'
import type { NityaSevaBooking } from '@/types/nityaSevaBooking'

export const sevaReportHeadings = [
  'Receipt No.', 'Full Name', 'Deity', 'Seva', 'Payment Type',
  'Amount (Rs.)', 'Receipt Date', 'Status', 'Cancellation Reason', 'Cancellation Date',
]

export const sevaReportWidths = [22, 24, 24, 36, 22, 18, 18, 16, 32, 18]

export const nityaSevaReportHeadings = [
  sevaReportHeadings[0], 'Receipt Date', 'Token Number', 'Full Name', 'Mobile Number',
  'Seva', 'Deity', 'Payment Type', 'Amount (Rs.)', 'Status', 'Cancellation Reason',
  'Cancellation Date',
]
export const nityaSevaReportWidths = [22, 18, 20, 24, 18, 36, 24, 22, 18, 16, 32, 18]

type ReportValue = string | number | Date

type ReportSummaryRow = {
  label: string
  value: ReportValue
  currency?: boolean
}

type ReportWorkbook = {
  sheetName: string
  headings: string[]
  widths: number[]
  rows: ReportValue[][]
  currencyColumns: number[]
  totalColumn: number
  total: number
  totals?: Partial<Record<number, number>>
  summaryRows?: ReportSummaryRow[]
}

export function sevaItemNames(booking: NityaSevaBooking, field: 'deityName' | 'sevaName'): string {
  return booking.items.map((item) => item[field]).filter(Boolean).join(', ')
}

export function sevaItemTokenNumbers(booking: NityaSevaBooking): string {
  return booking.items
    .filter((item) => item.tokenNumber !== undefined)
    .map((item) => item.tokenPrefix ? `${item.tokenPrefix}-${item.tokenNumber}` : String(item.tokenNumber))
    .join(', ')
}

export function reportExcelDate(value: string): Date {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) throw new Error(`Invalid report date: ${value}`)
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).formatToParts(date)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((item) => item.type === type)?.value)
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day')))
}

export async function buildReportWorkbook(
  report: ReportWorkbook,
  additionalSheets: ReportWorkbook[] = [],
): Promise<Blob> {
  const reports = [report, ...additionalSheets]
  reports.forEach((currentReport) => {
    if (currentReport.headings.length < 1 || currentReport.headings.length > 26 ||
      currentReport.widths.length !== currentReport.headings.length ||
      currentReport.totalColumn < 0 || currentReport.totalColumn >= currentReport.headings.length ||
      currentReport.rows.some((row) => row.length !== currentReport.headings.length)) {
      throw new Error('Invalid Excel report structure.')
    }
  })
  const { default: writeXlsxFile } = await import('write-excel-file/universal')
  const border = { borderStyle: 'thin' as const, borderColor: '#D8CBBB' }
  const currencyFormat = '"₹"#,##0.00'
  const filterRanges = new Map<number, string>()
  const sheets = reports.map((currentReport, sheetIndex) => {
    const headerRow = (currentReport.summaryRows?.length ?? 0) + 1
    const lastColumn = String.fromCharCode(64 + currentReport.headings.length)
    if (currentReport.rows.length > 0) {
      filterRanges.set(sheetIndex, `A${headerRow}:${lastColumn}${headerRow + currentReport.rows.length}`)
    }
    const summaryRows: SheetData = (currentReport.summaryRows ?? []).map(({ label, value, currency }) =>
      currentReport.headings.map((_, index) => ({
        value: index === 0 ? label : index === 1 ? value : '',
        ...border,
        alignVertical: 'center' as const,
        ...(index === 0 ? { backgroundColor: '#F1E4D7', fontWeight: 'bold' as const } : {}),
        ...(index === 1 && currency && typeof value === 'number'
          ? { format: currencyFormat, align: 'right' as const }
          : {}),
        ...(index === 1 && value instanceof Date ? { format: 'dd-mm-yyyy' } : {}),
      })),
    )
    const header: Cell[] = currentReport.headings.map((value) => ({
      value, ...border, backgroundColor: '#705F52', textColor: '#FFFFFF',
      fontWeight: 'bold', alignVertical: 'center', wrap: true, height: 32,
    }))
    const rows: SheetData = currentReport.rows.map((row) => row.map((value, index) => ({
      value, ...border, alignVertical: 'center',
      ...(currentReport.currencyColumns.includes(index) && typeof value === 'number'
        ? { format: currencyFormat, align: 'right' as const }
        : {}),
      ...(value instanceof Date ? { format: 'dd-mm-yyyy' } : {}),
    })))
    const total: Cell[] = currentReport.headings.map((_, index) => {
      const value = index === 0
        ? 'GRAND TOTAL'
        : currentReport.totals?.[index] ?? (index === currentReport.totalColumn ? currentReport.total : '')
      return {
        value,
        ...border, backgroundColor: '#F1E4D7', fontWeight: 'bold',
        topBorderStyle: 'medium', topBorderColor: '#A98F78',
        bottomBorderStyle: 'medium', bottomBorderColor: '#A98F78',
        ...(currentReport.currencyColumns.includes(index) && typeof value === 'number'
          ? { format: currencyFormat, align: 'right' as const }
          : {}),
      }
    })
    return {
      data: [...summaryRows, header, ...rows, total],
      sheet: currentReport.sheetName,
      columns: currentReport.widths.map((width) => ({ width })),
      stickyRowsCount: headerRow,
      orientation: 'landscape' as const,
    }
  })
  const filterFeature = {
    files: {
      transform: {
        'xl/worksheets/sheet{id}.xml': {
          transform: (content: string, _options: unknown, properties: { sheetIndex: number }) => {
            const filterRange = filterRanges.get(properties.sheetIndex)
            if (!filterRange) return content
            const end = '</sheetData>'
            if (!content.includes(end)) throw new Error('Unable to add Excel report filters.')
            return content.replace(end, `${end}<autoFilter ref="${filterRange}"/>`)
          },
        },
      },
    },
  }
  return writeXlsxFile(sheets, {
    fontFamily: 'Nirmala UI',
    fontSize: 10,
    features: [filterFeature],
  }).toBlob()
}

export async function downloadReportWorkbook(
  report: ReportWorkbook,
  filename: string,
  additionalSheets: ReportWorkbook[] = [],
): Promise<void> {
  const blob = await buildReportWorkbook(report, additionalSheets)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
