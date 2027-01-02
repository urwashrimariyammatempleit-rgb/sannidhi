const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const test = require('node:test')
const ts = require('typescript')
const { unzipSync, strFromU8 } = Module.createRequire(require.resolve('write-excel-file/universal'))('fflate')

const client = path.resolve(__dirname, '..')
const utilityPath = path.join(client, 'src', 'utils', 'sevaReportExcel.ts')
const compiledUtility = ts.transpileModule(fs.readFileSync(utilityPath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText
const utilityModule = new Module(utilityPath, module)
utilityModule.filename = utilityPath
utilityModule.paths = Module._nodeModulePaths(path.dirname(utilityPath))
utilityModule._compile(compiledUtility, utilityPath)
const utility = utilityModule.exports

function extractFunction(component, name, dependencies) {
  const file = path.join(client, 'src', 'components', component)
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  let declaration
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) declaration = node
    ts.forEachChild(node, visit)
  }
  visit(source)
  assert.ok(declaration, `${name} must exist in ${component}`)
  const js = ts.transpileModule(declaration.getText(source), {
    compilerOptions: { target: ts.ScriptTarget.ES2020 },
  }).outputText
  return new Function(...Object.keys(dependencies), `${js}\nreturn ${name};`)(...Object.values(dependencies))
}

function captureExport(component, dependencies) {
  let captured
  const errors = []
  const exportExcel = extractFunction(component, 'exportExcel', {
    downloadReportWorkbook: async (report, filename) => { captured = { report, filename } },
    reportExcelDate: utility.reportExcelDate,
    sevaItemNames: utility.sevaItemNames,
    sevaItemTokenNumbers: utility.sevaItemTokenNumbers,
    sevaReportHeadings: utility.sevaReportHeadings,
    sevaReportWidths: utility.sevaReportWidths,
    nityaSevaReportHeadings: utility.nityaSevaReportHeadings,
    nityaSevaReportWidths: utility.nityaSevaReportWidths,
    setExportError: (error) => { if (error) errors.push(error) },
    setError: (error) => { if (error) errors.push(error) },
    ...dependencies,
  })
  return async () => {
    await exportExcel()
    assert.deepEqual(errors, [])
    assert.ok(captured)
    return captured
  }
}

async function workbookFiles(report, sampleName) {
  const blob = await utility.buildReportWorkbook(report)
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  const bytes = new Uint8Array(await blob.arrayBuffer())
  if (process.env.SEVA_TEST_SAMPLES_DIR) {
    fs.writeFileSync(path.join(process.env.SEVA_TEST_SAMPLES_DIR, sampleName), bytes)
  }
  const files = unzipSync(bytes)
  return Object.fromEntries(Object.entries(files).map(([name, data]) => [name, strFromU8(data)]))
}

function assertWorkbook(files, lastColumn, lastDataRow, lastRow) {
  const sheet = files['xl/worksheets/sheet1.xml']
  const styles = files['xl/styles.xml']
  assert.match(sheet, new RegExp(`<autoFilter ref="A1:${lastColumn}${lastDataRow}"\\s*/>`))
  assert.match(sheet, /ySplit="1"/)
  assert.match(sheet, /state="frozen"/)
  assert.match(sheet, new RegExp(`<row r="${lastRow}"`))
  assert.match(styles, /705F52/i)
  assert.match(styles, /F1E4D7/i)
  assert.match(styles, /dd-mm-yyyy/i)
  assert.match(styles, /₹/)
  assert.match(styles, /0\.00/)
  assert.match(styles, /<left style="thin"/)
}

function completeSevaPaymentHelpers() {
  const emptyPayment = () => ({
    cash: 0, cheque: 0, online: 0, pos: 0, upi: 0, other: 0, total: 0,
  })
  const distributeAmountByItemWeights = extractFunction(
    'CompleteSevaReport.tsx',
    'distributeAmountByItemWeights',
    {},
  )
  const distributePaymentByItems = extractFunction(
    'CompleteSevaReport.tsx',
    'distributePaymentByItems',
    { distributeAmountByItemWeights, emptyPayment },
  )
  return { emptyPayment, distributePaymentByItems }
}

test('Nitya export includes saved token numbers without changing the Shashwatha layout', async () => {
  const booking = {
    receiptNumber: 'NS-001',
    sevedar: { firstName: 'ಲಕ್ಷ್ಮೀ', lastName: 'ದೇವಿ', primaryMobile: '9876543210' },
    items: [
      { deityName: 'ಮಾರಿಯಮ್ಮ', sevaName: 'ಅರ್ಚನೆ', tokenPrefix: 'MONTH', tokenNumber: 125 },
      { deityName: 'ಗಣಪತಿ', sevaName: 'ಪೂಜೆ', tokenPrefix: '', tokenNumber: 2 },
    ],
    payment: { mode: 'UPI', amountReceivedRupees: 40 },
    totalAmountRupees: 125.5,
    createdAt: '2026-12-12T20:00:00Z',
    status: 'ACTIVE',
  }
  const cancelled = {
    ...booking, receiptNumber: 'NS-002', totalAmountRupees: 50, status: 'CANCELLED',
    items: booking.items.map(({ deityName, sevaName, tokenPrefix }) => ({ deityName, sevaName, tokenPrefix })),
    cancellationReason: 'ರದ್ದು', cancelledAt: '2026-12-13T04:30:00Z',
  }
  const nitya = await captureExport('NityaSevaReport.tsx', {
    filteredBookings: [booking, cancelled],
    paymentTypeWithBank: () => 'UPI',
    reportFromDate: '2026-12-12', reportToDate: '2026-12-13',
  })()
  assert.equal(nitya.filename, 'nitya-seva-report-2026-12-12-to-2026-12-13.xlsx')
  assert.deepEqual(nitya.report.headings.slice(0, 7), [
    'Receipt No.', 'Receipt Date', 'Token Number', 'Full Name', 'Mobile Number', 'Seva', 'Deity',
  ])
  assert.deepEqual(nitya.report.rows[0].slice(0, 9), [
    'NS-001',
    new Date('2026-12-13T00:00:00.000Z'),
    'MONTH-125, 2',
    'ಲಕ್ಷ್ಮೀ ದೇವಿ',
    '9876543210',
    'ಅರ್ಚನೆ, ಪೂಜೆ',
    'ಮಾರಿಯಮ್ಮ, ಗಣಪತಿ',
    'UPI',
    125.5,
  ])
  assert.equal(nitya.report.rows[1][2], '')
  assert.equal(nitya.report.rows[1][9], 'CANCELLED')
  assert.equal(nitya.report.rows[1][10], 'ರದ್ದು')
  assert.equal(nitya.report.total, 125.5)

  const shashwatha = await captureExport('StandardReport.tsx', {
    kind: 'shashwatha',
    filteredRows: [{
      receiptNumber: 'SS-001', fullName: 'ಲಕ್ಷ್ಮೀ ದೇವಿ', deityName: 'ಮಾರಿಯಮ್ಮ',
      sevaName: 'ಅರ್ಚನೆ', mode: 'UPI', amount: 40, date: booking.createdAt, status: 'ACTIVE',
    }],
    paymentModeLabel: (mode) => mode,
    totals: { total: 40 },
    appliedFilters: { fromDate: '2026-12-12', toDate: '2026-12-13' },
  })()
  assert.equal(shashwatha.report.headings.length, nitya.report.headings.length - 2)
  assert.equal(shashwatha.report.rows[0][5], 40)
  assert.equal(shashwatha.report.total, 40)

  const nityaFiles = await workbookFiles(nitya.report, 'nitya-sample.xlsx')
  const shashwathaFiles = await workbookFiles(shashwatha.report, 'shashwatha-sample.xlsx')
  assertWorkbook(nityaFiles, 'L', 3, 4)
  assertWorkbook(shashwathaFiles, 'J', 2, 3)
  assert.match(nityaFiles['xl/worksheets/sheet1.xml'], /<c r="I2"[^>]*><v>125\.5<\/v><\/c>/)
  assert.match(nityaFiles['xl/worksheets/sheet1.xml'], /<c r="I4"[^>]*><v>125\.5<\/v><\/c>/)
  assert.match(nityaFiles['xl/worksheets/sheet1.xml'], /<c r="C2"[^>]*t="s"><v>\d+<\/v><\/c>/)
  assert.match(nityaFiles['xl/worksheets/sheet1.xml'], /<c r="C3"[^>]*\/>/)
  assert.match(shashwathaFiles['xl/worksheets/sheet1.xml'], /<c r="F2"[^>]*><v>40<\/v><\/c>/)
  for (const files of [nityaFiles, shashwathaFiles]) {
    assert.match(files['xl/sharedStrings.xml'], /ಮಾರಿಯಮ್ಮ/)
    assert.match(files['xl/sharedStrings.xml'], /ಅರ್ಚನೆ/)
    assert.match(files['xl/sharedStrings.xml'], /ಲಕ್ಷ್ಮೀ ದೇವಿ/)
    assert.match(files['xl/sharedStrings.xml'], /Receipt No\./)
    assert.match(files['xl/sharedStrings.xml'], /Cancellation Date/)
  }
  assert.match(nityaFiles['xl/sharedStrings.xml'], /Token Number/)
  assert.match(nityaFiles['xl/sharedStrings.xml'], /MONTH-125, 2/)
})

test('Bhat commission export preserves quantities, configured rates, and the total in its amount column', async () => {
  const commission = await captureExport('BhatCommissionReport.tsx', {
    filteredRows: [{
      receiptNumber: 'BH-001', receiptDate: '2026-12-12T20:00:00Z', source: 'Nitya Seva',
      deityName: 'ಮಾರಿಯಮ್ಮ', sevaName: 'ಅರ್ಚನೆ', devoteeName: 'ಲಕ್ಷ್ಮೀ ದೇವಿ',
      quantity: 3, configuredCommission: 12.5, commissionAmount: 37.5,
    }],
    totalCommission: 37.5,
    appliedFilters: { fromDate: '2026-12-12', toDate: '2026-12-13' },
  })()
  assert.deepEqual(commission.report.rows[0].slice(6), [3, 12.5, 37.5])
  assert.equal(commission.report.totalColumn, 8)
  assert.equal(commission.report.total, 37.5)
  const files = await workbookFiles(commission.report, 'commission-sample.xlsx')
  assertWorkbook(files, 'I', 2, 3)
  assert.match(files['xl/worksheets/sheet1.xml'], /<c r="G2"[^>]*><v>3<\/v><\/c>/)
  assert.match(files['xl/worksheets/sheet1.xml'], /<c r="H2"[^>]*><v>12\.5<\/v><\/c>/)
  assert.match(files['xl/worksheets/sheet1.xml'], /<c r="I2"[^>]*><v>37\.5<\/v><\/c>/)
  assert.match(files['xl/worksheets/sheet1.xml'], /<c r="I3"[^>]*><v>37\.5<\/v><\/c>/)
  assert.match(files['xl/sharedStrings.xml'], /ಮಾರಿಯಮ್ಮ/)
  assert.match(files['xl/sharedStrings.xml'], /ಅರ್ಚನೆ/)
})

test('Shashwatha Puja Date report filters by Puja Date, totals active seva quantities, and exports those dates', async () => {
  const isValidPujaDate = extractFunction('StandardReport.tsx', 'isValidPujaDate', {})
  const shashwathaPujaDateRows = extractFunction('StandardReport.tsx', 'shashwathaPujaDateRows', {
    isValidPujaDate,
  })
  const templeDateKey = extractFunction('StandardReport.tsx', 'templeDateKey', {})
  const filterReportRows = extractFunction('StandardReport.tsx', 'filterReportRows', { templeDateKey })
  const filterPujaDateRows = extractFunction('StandardReport.tsx', 'filterPujaDateRows', {})
  const pujaDateReportTotals = extractFunction('StandardReport.tsx', 'pujaDateReportTotals', {})
  const formatPujaDate = extractFunction('StandardReport.tsx', 'formatPujaDate', {})
  const pujaDateExcelRows = extractFunction('StandardReport.tsx', 'pujaDateExcelRows', {
    paymentModeLabel: (mode) => mode,
  })
  const booking = {
    id: 'booking-december',
    receiptNumber: 'SHW-2026-001',
    createdAt: '2026-12-13T04:30:00.000Z',
    sevedar: { firstName: 'Queen', lastName: 'Devi' },
    payment: { mode: 'UPI', amountReceivedRupees: 100 },
    items: [
      {
        id: 'march-seva', deityName: 'Mariyamma', sevaName: 'Queen Puja',
        performanceDate: '2027-03-15', quantity: 2, totalAmountRupees: 200,
      },
      {
        id: 'april-seva', deityName: 'Mariyamma', sevaName: 'Gadhike Puja',
        performanceDate: '2027-04-04', quantity: 1, totalAmountRupees: 100,
      },
      {
        id: 'january-seva', deityName: 'Mariyamma', sevaName: 'Annual January Puja',
        performanceDate: '2027-01-18', quantity: 1, totalAmountRupees: 200,
      },
      {
        id: 'missing-date', deityName: 'Mariyamma', sevaName: 'Undated Puja',
        performanceDate: '', quantity: 1, totalAmountRupees: 50,
      },
    ],
  }
  const cancelledBooking = {
    ...booking,
    id: 'booking-cancelled',
    receiptNumber: 'SHW-2026-002',
    status: 'CANCELLED',
    items: [{
      id: 'cancelled-march-seva', deityName: 'Mariyamma', sevaName: 'Cancelled Puja',
      performanceDate: '2027-03-20', quantity: 3, totalAmountRupees: 300,
    }],
  }

  const annualBookings = [
    {
      ...booking,
      id: 'january-2026',
      receiptNumber: 'SHW-2026-003',
      sevedar: { firstName: 'Maya', lastName: 'Devi' },
      items: [{
        id: 'january-five', deityName: 'Mariyamma', sevaName: 'January Five',
        performanceDate: '2026-01-05', quantity: 1, totalAmountRupees: 50,
      }],
    },
    {
      ...booking,
      id: 'january-2029',
      receiptNumber: 'SHW-2029-004',
      sevedar: { firstName: 'Rani', lastName: 'Devi' },
      items: [{
        id: 'january-thirty-one', deityName: 'Mariyamma', sevaName: 'January Thirty One',
        performanceDate: '2029-01-31', quantity: 1, totalAmountRupees: 60,
      }],
    },
    {
      ...booking,
      id: 'february-2026',
      receiptNumber: 'SHW-2026-005',
      sevedar: { firstName: 'Sita', lastName: 'Devi' },
      items: [{
        id: 'february-five', deityName: 'Mariyamma', sevaName: 'February Five',
        performanceDate: '2026-02-05', quantity: 1, totalAmountRupees: 70,
      }],
    },
  ]

  const receiptRows = extractFunction('StandardReport.tsx', 'shashwathaRows', {})([booking])
  assert.equal(receiptRows[0].date, booking.createdAt)
  assert.equal(utility.reportExcelDate(receiptRows[0].date).toISOString(), '2026-12-13T00:00:00.000Z')
  assert.equal(filterReportRows(receiptRows, {
    fromDate: '2027-03-01', toDate: '2027-03-31', deityId: 'all', sevaId: 'all',
  }).length, 0)
  assert.equal(filterReportRows(receiptRows, {
    fromDate: '2026-12-01', toDate: '2026-12-31', deityId: 'all', sevaId: 'all',
  }).length, 1)

  const allPujaRows = shashwathaPujaDateRows([booking, cancelledBooking, ...annualBookings])
  assert.equal(allPujaRows.length, 7)
  const marchRows = filterPujaDateRows(allPujaRows, '2028-03-01', '2028-03-31')
  assert.deepEqual(marchRows.map((row) => row.pujaDate), ['2027-03-15', '2027-03-20'])
  assert.equal(marchRows[0].receiptDate, booking.createdAt)
  assert.equal(marchRows.some((row) => row.sevaName === 'Undated Puja'), false)

  const totals = pujaDateReportTotals(marchRows)
  assert.deepEqual(totals, { scheduledQuantity: 2, totalAmount: 200 })

  const january2028Rows = filterPujaDateRows(allPujaRows, '2028-01-01', '2028-01-31')
  const january2029Rows = filterPujaDateRows(allPujaRows, '2029-01-01', '2029-01-31')
  const februaryRows = filterPujaDateRows(allPujaRows, '2028-02-01', '2028-02-28')
  const expectedJanuaryDates = ['2026-01-05', '2027-01-18', '2029-01-31']
  assert.deepEqual(january2028Rows.map((row) => row.pujaDate), expectedJanuaryDates)
  assert.deepEqual(january2029Rows.map((row) => row.pujaDate), expectedJanuaryDates)
  assert.deepEqual(februaryRows.map((row) => row.pujaDate), ['2026-02-05'])
  assert.equal(formatPujaDate('2027-01-18'), '18 Jan')

  const headings = [
    'Receipt Number', 'Full Name', 'Deity', 'Seva Name', 'Puja Date',
    'Payment Type', 'Amount (Rs.)', 'Receipt Date', 'Status',
  ]
  const excelRows = pujaDateExcelRows(january2028Rows, formatPujaDate, utility.reportExcelDate)
  assert.deepEqual(excelRows.map((row) => row[4]), ['05 Jan', '18 Jan', '31 Jan'])
  assert.deepEqual(excelRows.map((row) => row[0]), [
    'SHW-2026-003', 'SHW-2026-001', 'SHW-2029-004',
  ])
  assert.equal(excelRows[1][6], 200)
  assert.equal(excelRows[1][7].toISOString(), '2026-12-13T00:00:00.000Z')
  assert.equal(excelRows.some((row) => row[3] === 'February Five'), false)

  const files = await workbookFiles({
    sheetName: 'Shashwatha Puja Date',
    headings,
    widths: [23, 24, 23, 34, 16, 20, 18, 18, 16],
    rows: excelRows,
    currencyColumns: [6],
    totalColumn: 6,
    total: pujaDateReportTotals(january2028Rows).totalAmount,
  }, 'shashwatha-puja-date.xlsx')
  assertWorkbook(files, 'I', 4, 5)
  assert.match(files['xl/worksheets/sheet1.xml'], /<c r="G3"[^>]*><v>200<\/v><\/c>/)
  assert.match(files['xl/worksheets/sheet1.xml'], /<c r="G5"[^>]*><v>310<\/v><\/c>/)
  assert.match(files['xl/sharedStrings.xml'], /18 Jan/)
  assert.match(files['xl/sharedStrings.xml'], /Annual January Puja/)
  assert.match(files['xl/sharedStrings.xml'], /January Thirty One/)
})

test('Nitya Seva receipt renders token number separately and preserves legacy Shashwatha token display', () => {
  const formatEveryYearDate = extractFunction('NityaSevaReceipt.tsx', 'formatEveryYearDate', {})
  const recurringMonthDay = extractFunction('NityaSevaBooking.tsx', 'recurringMonthDay', {})
  const tokenLabel = extractFunction('NityaSevaReceipt.tsx', 'tokenLabel', {})
  assert.equal(formatEveryYearDate('2027-01-02'), '02-01 every year')
  assert.equal(recurringMonthDay('2027-01-02'), '02-01 every year')
  assert.equal(tokenLabel({
    nityaSevaId: 'nitya-1',
    tokenPrefix: 'MONTH',
    tokenNumber: 125,
    sevaName: 'Monthly Puja',
  }), 'MONTH-125')
  assert.equal(tokenLabel({
    nityaSevaId: 'nitya-1',
    tokenPrefix: '',
    tokenNumber: 1,
    sevaName: 'Monthly Puja',
  }), '1')
  assert.equal(tokenLabel({
    shashwathaSevaId: 'shashwatha-1',
    tokenPrefix: '',
    sevaName: 'Shashwatha Puja',
  }), '—')
})

test('Complete Seva coupon export splits one, two, and three items without repeating receipt payments', () => {
  const { distributePaymentByItems } = completeSevaPaymentHelpers()
  const couponReportRows = extractFunction('CompleteSevaReport.tsx', 'couponReportRows', {
    distributePaymentByItems,
  })
  const scenarios = [
    [{ name: 'Queen Puja', quantity: 4, amount: 400 }],
    [
      { name: 'Coupon A', quantity: 1, amount: 300 },
      { name: 'Coupon B', quantity: 1, amount: 20 },
    ],
    [
      { name: 'Queen Puja', quantity: 4, amount: 400 },
      { name: 'Gadhike Puja', quantity: 3, amount: 300 },
      { name: 'Archana', quantity: 2, amount: 100 },
    ],
    [
      { name: 'Coupon C', quantity: 3, amount: 60 },
      { name: 'Coupon D', quantity: 2, amount: 40 },
    ],
    [
      { name: 'Coupon E', quantity: 4, amount: 80 },
      { name: 'Coupon F', quantity: 1, amount: 20 },
    ],
  ]
  const paymentBuckets = ['cash', 'upi', 'cash', 'cheque', 'online']

  scenarios.forEach((couponItems, scenarioIndex) => {
    const receiptNumber = `CUP-2026-00${scenarioIndex + 1}`
    const transactionTotal = couponItems.reduce((sum, item) => sum + item.amount, 0)
    const paymentBucket = paymentBuckets[scenarioIndex]
    const receiptPayment = {
      cash: 0, cheque: 0, online: 0, pos: 0, upi: 0, other: 0, total: transactionTotal,
      [paymentBucket]: transactionTotal,
    }
    const rows = couponReportRows([{
      id: `transaction-${scenarioIndex + 1}`,
      category: 'coupons',
      receiptNumber,
      receiptAmount: transactionTotal,
      quantity: couponItems.reduce((sum, item) => sum + item.quantity, 0),
      payment: receiptPayment,
      summaryItems: couponItems.map((item, index) => ({
        deityId: `deity-${index + 1}`,
        deityName: `Deity ${index + 1}`,
        sevaName: item.name,
        quantity: item.quantity,
        amount: item.amount,
        unitPriceRupees: item.amount / item.quantity,
        sevaKey: `coupons:${index + 1}`,
      })),
    }], (amount) => `₹${amount}`)

    assert.equal(rows.length, couponItems.length)
    assert.deepEqual(rows.map((row) => row.receiptNumber), couponItems.map(() => receiptNumber))
    assert.deepEqual(rows.map((row) => row.sevaName), couponItems.map((item) =>
      `${item.name} @ ₹${item.amount / item.quantity} x${item.quantity}`,
    ))
    assert.deepEqual(rows.map((row) => row.quantity), couponItems.map((item) => item.quantity))
    assert.deepEqual(rows.map((row) => row.receiptAmount), couponItems.map((item) => item.amount))
    assert.equal(rows.reduce((sum, row) => sum + row.quantity, 0),
      couponItems.reduce((sum, item) => sum + item.quantity, 0))
    assert.equal(rows.reduce((sum, row) => sum + row.receiptAmount, 0), transactionTotal)
    for (const paymentField of Object.keys(receiptPayment)) {
      assert.equal(rows.reduce((sum, row) => sum + row.payment[paymentField], 0), receiptPayment[paymentField])
    }
    assert.deepEqual(rows.map((row) => row.payment[paymentBucket]), couponItems.map((item) => item.amount))
    for (const otherPayment of Object.keys(receiptPayment).filter((field) =>
      field !== paymentBucket && field !== 'total')) {
      assert.deepEqual(rows.map((row) => row.payment[otherPayment]), couponItems.map(() => 0))
    }
    assert.deepEqual(rows.map((row) => row.payment.total), couponItems.map((item) => item.amount))
  })
})

test('Complete Seva item payments allocate each mode proportionally without losing cents', () => {
  const { distributePaymentByItems } = completeSevaPaymentHelpers()
  const allocations = distributePaymentByItems({
    cash: 10.01,
    cheque: 0,
    online: 0,
    pos: 0,
    upi: 5.01,
    other: 0,
    total: 15.02,
  }, [{ amount: 70 }, { amount: 30 }])

  assert.deepEqual(allocations.map(({ cash, upi, total }) => ({ cash, upi, total })), [
    { cash: 7.01, upi: 3.51, total: 10.52 },
    { cash: 3, upi: 1.5, total: 4.5 },
  ])
  assert.equal(allocations.reduce((sum, item) => sum + item.cash, 0), 10.01)
  assert.equal(allocations.reduce((sum, item) => sum + item.upi, 0), 5.01)
  assert.equal(allocations.reduce((sum, item) => sum + item.total, 0), 15.02)
})

test('Complete Seva workbook shows allocated methods in the detailed summary and totals', async () => {
  const { distributePaymentByItems } = completeSevaPaymentHelpers()
  const emptyPayment = () => ({
    cash: 0, cheque: 0, online: 0, pos: 0, upi: 0, other: 0, total: 0,
  })
  const addPaymentTotals = extractFunction('CompleteSevaReport.tsx', 'addPaymentTotals', {})
  const row = {
    category: 'nitya',
    status: 'ACTIVE',
    createdAt: '2026-12-13',
    receiptAmount: 15.02,
    payment: { cash: 10.01, cheque: 0, online: 0, pos: 0, upi: 5.01, other: 0, total: 15.02 },
    summaryItems: [
      { sevaName: 'ಅನ್ನದಾನ ಸೇವೆ', quantity: 1, amount: 70, sevaKey: 'nitya:one' },
      { sevaName: 'ಅನ್ನದಾನ ಸೇವೆ', quantity: 1, amount: 30, sevaKey: 'nitya:two' },
    ],
  }
  const hallRow = {
    ...row,
    category: 'hall',
    hallDetails: [
      { hallName: 'Main Hall', chargeName: 'Rent', lineTotalRupees: 70 },
      { hallName: 'Main Hall', chargeName: 'Cleaning', lineTotalRupees: 30 },
    ],
  }
  const exportExcel = extractFunction('CompleteSevaReport.tsx', 'exportExcel', {
    appliedFilters: { fromDate: '2026-12-13', toDate: '2026-12-13', deityId: 'all', sevaKey: 'all' },
    categoryLabels: {
      nitya: 'Nitya Seva', shashwatha: 'Shashwatha Seva', donation: 'Donation',
      miscellaneous: 'Miscellaneous', coupons: 'Coupons', hall: 'Hall Booking', photo: 'Photo Sales',
    },
    categoryRows: () => [],
    categoryTotals: emptyPayment,
    completeSevaReceiptHeadings: () => [],
    completeSevaReceiptRows: () => [],
    coupons: [],
    filteredRows: [row, hallRow],
    formatDate: () => '2026-12-13',
    formatDateTime: () => '13-12-2026',
    formatRupees: (amount) => String(amount),
    grandTotal: emptyPayment(),
    modeDetail: () => '',
    nityaSevas: [
      { id: 'one', sevaName: 'ಅನ್ನದಾನ ಸೇವೆ', isAmountEditable: true, bhatSevaPayment: 0 },
      { id: 'two', sevaName: 'ಅನ್ನದಾನ ಸೇವೆ', isAmountEditable: false, bhatSevaPayment: 0 },
    ],
    photoTransactions: [],
    receiptHeadings: [],
    shashwathaSevas: [],
    summaryItemsForFilters: (item) => item.summaryItems,
    templeDateKey: () => '2026-12-13',
    emptyPayment,
    distributePaymentByItems,
    addPaymentTotals,
  })

  const previous = {
    URL: globalThis.URL,
    document: globalThis.document,
    window: globalThis.window,
  }
  let capturedBlob
  globalThis.URL = {
    createObjectURL: (blob) => { capturedBlob = blob; return 'blob:test' },
    revokeObjectURL: () => {},
  }
  globalThis.document = { createElement: () => ({ click: () => {} }) }
  globalThis.window = { setTimeout: () => {} }
  try {
    exportExcel()
    const xml = await capturedBlob.text()
    const summaryStart = xml.indexOf('<Worksheet ss:Name="SEVA SUMMARY &amp; TOTAL INCOME">')
    const summaryEnd = xml.indexOf('</Worksheet>', summaryStart)
    const summaryXml = xml.slice(summaryStart, summaryEnd)
    assert.match(summaryXml, /ss:ExpandedColumnCount="10"/)
    assert.match(xml, /Cash Received \(₹\)/)
    assert.match(xml, /UPI Received \(₹\)/)
    assert.match(xml, /Other Received \(₹\)/)
    assert.doesNotMatch(summaryXml, /Online Received|POS Received|\bOnline\b|\bPOS\b/)
    assert.match(xml, /TOTAL INCOME/)

    const firstItemStart = xml.indexOf('ಅನ್ನದಾನ ಕಾಣಿಕೆ')
    const firstItemRow = xml.slice(firstItemStart, xml.indexOf('</Row>', firstItemStart))
    assert.match(firstItemRow, /<Data ss:Type="Number">7\.01<\/Data>/)
    assert.match(firstItemRow, /<Data ss:Type="Number">3\.51<\/Data>/)
    assert.match(firstItemRow, /<Data ss:Type="Number">10\.52<\/Data>/)
    assert.ok(xml.indexOf('ಅನ್ನದಾನ ಕಾಣಿಕೆ') < xml.indexOf('ಅನ್ನದಾನ ಸೇವೆ'))
    assert.match(xml, /ಅನ್ನದಾನ ಸೇವೆ/)
    const staticItemStart = xml.indexOf('ಅನ್ನದಾನ ಸೇವೆ')
    const staticItemRow = xml.slice(staticItemStart, xml.indexOf('</Row>', staticItemStart))
    assert.match(staticItemRow, /<Data ss:Type="Number">3<\/Data>/)
    assert.match(staticItemRow, /<Data ss:Type="Number">1\.5<\/Data>/)
    assert.match(staticItemRow, /<Data ss:Type="Number">4\.5<\/Data>/)
    const hallItemStart = xml.indexOf('Main Hall - Rent')
    const hallItemRow = xml.slice(hallItemStart, xml.indexOf('</Row>', hallItemStart))
    assert.match(hallItemRow, /<Data ss:Type="Number">7\.01<\/Data>/)
    assert.match(hallItemRow, /<Data ss:Type="Number">3\.51<\/Data>/)
    assert.match(hallItemRow, /<Data ss:Type="Number">10\.52<\/Data>/)

    const totalStart = xml.indexOf('TOTAL SEVA SUMMARY')
    const totalRow = xml.slice(totalStart, xml.indexOf('</Row>', totalStart))
    assert.match(totalRow, /<Data ss:Type="Number">20\.02<\/Data>/)
    assert.match(totalRow, /<Data ss:Type="Number">10\.02<\/Data>/)
    assert.match(totalRow, /<Data ss:Type="Number">30\.04<\/Data>/)
  } finally {
    globalThis.URL = previous.URL
    if (previous.document === undefined) delete globalThis.document
    else globalThis.document = previous.document
    if (previous.window === undefined) delete globalThis.window
    else globalThis.window = previous.window
  }
})

test('Complete Seva worksheets replace Nitya demographics with saved tokens and emit coupon item payments', () => {
  const { distributePaymentByItems } = completeSevaPaymentHelpers()
  const headings = extractFunction('CompleteSevaReport.tsx', 'completeSevaReceiptHeadings', {
    receiptHeadings: [
      'Receipt Number', 'Receipt Date', 'Devotee Name', 'Mobile Number',
      'Seva / Donation / Item', 'Quantity', 'Receipt Amount', 'Cash', 'Cheque',
      'Cheque Details', 'Online', 'Transaction Details', 'UPI', 'Status',
      'Cancellation Reason', 'Cancellation Date', 'Rashi', 'Gothra', 'Nakshatra',
    ],
  })
  const couponReportRows = extractFunction('CompleteSevaReport.tsx', 'couponReportRows', {
    distributePaymentByItems,
  })
  const sortNityaSevaRowsByToken = extractFunction(
    'CompleteSevaReport.tsx',
    'sortNityaSevaRowsByToken',
    {},
  )
  const receiptRows = extractFunction('CompleteSevaReport.tsx', 'completeSevaReceiptRows', {
    couponReportRows,
    sortNityaSevaRowsByToken,
  })

  assert.equal(headings('nitya')[2], 'Token Number')
  assert.equal(headings('nitya').length, 17)
  assert.deepEqual(headings('nitya').slice(0, 3), [
    'Receipt Number', 'Receipt Date', 'Token Number',
  ])
  assert.deepEqual(headings('shashwatha').slice(-3), ['Rashi', 'Gothra', 'Nakshatra'])

  const nityaRows = receiptRows('nitya', [{
    id: 'nitya-with-token',
    receiptNumber: 'NS-001',
    createdAt: '2026-12-13T00:00:00Z',
    devoteeName: 'Devotee',
    mobile: '123',
    sevaName: 'Monthly Puja, Daily Puja',
    quantity: 2,
    receiptAmount: 125,
    mode: 'UPI',
    bankName: '',
    status: 'ACTIVE',
    deityId: '',
    deityName: '',
    sevaKey: '',
    payment: { cash: 0, cheque: 0, online: 0, pos: 0, upi: 125, total: 125 },
    summaryItems: [
      { deityId: '', deityName: '', sevaName: 'Monthly Puja', quantity: 1, amount: 100, sevaKey: '', tokenPrefix: 'MONTH', tokenNumber: 125 },
      { deityId: '', deityName: '', sevaName: 'Daily Puja', quantity: 1, amount: 25, sevaKey: '', tokenPrefix: '', tokenNumber: 8 },
    ],
  }, {
    id: 'nitya-without-token',
    receiptNumber: 'NS-002',
    createdAt: '2026-12-13T00:00:00Z',
    devoteeName: 'Devotee',
    mobile: '123',
    sevaName: 'Ordinary Puja',
    quantity: 1,
    receiptAmount: 25,
    mode: 'CASH',
    bankName: '',
    status: 'ACTIVE',
    deityId: '',
    deityName: '',
    sevaKey: '',
    payment: { cash: 25, cheque: 0, online: 0, pos: 0, upi: 0, total: 25 },
    summaryItems: [
      { deityId: '', deityName: '', sevaName: 'Ordinary Puja', quantity: 1, amount: 25, sevaKey: '', tokenPrefix: '' },
    ],
  }], (amount) => `₹${amount}`, (date) => date, () => '')
  assert.equal(nityaRows[0].length, 17)
  assert.deepEqual(nityaRows[0].slice(0, 6), [
    'NS-001', '2026-12-13T00:00:00Z', 'DN-008, DN-125', 'Devotee', '123', 'Monthly Puja, Daily Puja',
  ])
  assert.equal(nityaRows[1][2], '')

  const tokenNumbers = [3, 2, 1, 4, 9, 10, 99, 100, 101, 5, 6, 7, 8, 11, 12]
  const tokenRows = tokenNumbers.map((tokenNumber) => ({
    id: `booking-${tokenNumber}`,
    receiptNumber: `NS-${String(tokenNumber).padStart(3, '0')}`,
    createdAt: '2026-12-13T00:00:00Z',
    devoteeName: 'Devotee',
    mobile: '123',
    sevaName: 'Seva',
    quantity: 1,
    receiptAmount: 10,
    mode: 'CASH',
    bankName: '',
    status: 'ACTIVE',
    deityId: '',
    deityName: '',
    sevaKey: '',
    payment: { cash: 10, cheque: 0, online: 0, pos: 0, upi: 0, total: 10 },
    summaryItems: [{
      deityId: '',
      deityName: '',
      sevaName: 'Seva',
      quantity: 1,
      amount: 10,
      sevaKey: '',
      tokenPrefix: 'IGNORE',
      tokenNumber,
    }],
  }))
  const sortedTokenRows = receiptRows(
    'nitya',
    tokenRows,
    (amount) => `₹${amount}`,
    (date) => date,
    () => '',
  )
  const sortedTokenNumbers = [...tokenNumbers].sort((left, right) => left - right)
  assert.deepEqual(sortedTokenRows.map((row) => row[0]), sortedTokenNumbers.map((tokenNumber) =>
    `NS-${String(tokenNumber).padStart(3, '0')}`,
  ))
  assert.deepEqual(sortedTokenRows.map((row) => row[2]), sortedTokenNumbers.map((tokenNumber) =>
    `DN-${String(tokenNumber).padStart(3, '0')}`,
  ))

  const coupons = [
    {
      id: 'coupon-1', category: 'coupons', receiptNumber: 'SMT-001', createdAt: '2026-12-13T00:00:00Z',
      devoteeName: '—', mobile: '—', sevaName: '', quantity: 2, receiptAmount: 320,
      mode: 'UPI', bankName: '', status: 'ACTIVE', deityId: '', deityName: '', sevaKey: '',
      payment: { cash: 0, cheque: 0, online: 0, pos: 0, upi: 320, total: 320 },
      summaryItems: [
        { deityId: '', deityName: '', sevaName: 'Coupon A', quantity: 1, amount: 300, unitPriceRupees: 300, sevaKey: '' },
        { deityId: '', deityName: '', sevaName: 'Coupon B', quantity: 1, amount: 20, unitPriceRupees: 20, sevaKey: '' },
      ],
    },
    {
      id: 'coupon-2', category: 'coupons', receiptNumber: 'SMT-002', createdAt: '2026-12-13T00:00:00Z',
      devoteeName: '—', mobile: '—', sevaName: '', quantity: 2, receiptAmount: 100,
      mode: 'CASH', bankName: '', status: 'ACTIVE', deityId: '', deityName: '', sevaKey: '',
      payment: { cash: 100, cheque: 0, online: 0, pos: 0, upi: 0, total: 100 },
      summaryItems: [
        { deityId: '', deityName: '', sevaName: 'Coupon C', quantity: 1, amount: 60, unitPriceRupees: 60, sevaKey: '' },
        { deityId: '', deityName: '', sevaName: 'Coupon D', quantity: 1, amount: 40, unitPriceRupees: 40, sevaKey: '' },
      ],
    },
  ]
  const couponRows = receiptRows('coupons', coupons, (amount) => `₹${amount}`, (date) => date, () => '')
  assert.equal(couponRows.length, 4)
  assert.deepEqual(couponRows.map((row) => row[0]), ['SMT-001', 'SMT-001', 'SMT-002', 'SMT-002'])
  assert.deepEqual(couponRows.map((row) => row[4]), [
    'Coupon A @ ₹300 x1', 'Coupon B @ ₹20 x1', 'Coupon C @ ₹60 x1', 'Coupon D @ ₹40 x1',
  ])
  assert.deepEqual(couponRows.map((row) => row[12]), [300, 20, 0, 0])
  assert.deepEqual(couponRows.map((row) => row[7]), [0, 0, 60, 40])
  assert.deepEqual(couponRows.map((row) => row[6]), [300, 20, 60, 40])
})

test('text resembling a formula is exported as text', async () => {
  const files = await workbookFiles({
    sheetName: 'Text', headings: ['Name', 'Amount'], widths: [20, 20],
    rows: [['=1+2', 10]], currencyColumns: [1], totalColumn: 1, total: 10,
  }, 'text-sample.xlsx')
  assert.match(files['xl/sharedStrings.xml'], /=1\+2/)
  assert.match(files['xl/worksheets/sheet1.xml'], /<c r="A2"[^>]*t="s"/)
  assert.doesNotMatch(files['xl/worksheets/sheet1.xml'], /<f[ >]/)
})

test('invalid dates and malformed workbook structures report errors', async () => {
  assert.throws(() => utility.reportExcelDate('not a date'), /Invalid report date/)
  await assert.rejects(utility.buildReportWorkbook({
    sheetName: 'Invalid', headings: ['A'], widths: [10], rows: [['one', 'two']],
    currencyColumns: [], totalColumn: 0, total: 0,
  }), /Invalid Excel report structure/)
})
