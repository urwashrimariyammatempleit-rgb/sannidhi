const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
})

export function formatRupees(amount: number): string {
  return inrFormatter.format(amount)
}

const numberWords = [
  'Zero',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
]

const tensWords = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
]

function underThousandInWords(value: number): string {
  const words: string[] = []
  let remaining = value

  if (remaining >= 100) {
    words.push(`${numberWords[Math.floor(remaining / 100)]} Hundred`)
    remaining %= 100
  }
  if (remaining >= 20) {
    const tens = Math.floor(remaining / 10)
    words.push(tensWords[tens])
    remaining %= 10
  }
  if (remaining > 0) words.push(numberWords[remaining])

  return words.join(' ')
}

function integerInIndianWords(value: number): string {
  if (value === 0) return numberWords[0]

  const groups = ['Thousand', 'Lakh', 'Crore', 'Arab', 'Kharab', 'Neel', 'Padma', 'Shankh']
  const words: string[] = []
  const hundreds = value % 1000
  let remaining = Math.floor(value / 1000)
  if (hundreds > 0) words.unshift(underThousandInWords(hundreds))

  let groupIndex = 0
  while (remaining > 0) {
    const group = remaining % 100
    if (group > 0) {
      const groupWords = underThousandInWords(group)
      const groupName = groups[groupIndex]
      words.unshift(groupName ? `${groupWords} ${groupName}` : groupWords)
    }
    remaining = Math.floor(remaining / 100)
    groupIndex += 1
  }

  return words.join(' ')
}

export function amountInEnglishWords(amountRupees: number): string {
  const totalPaise = Math.round(amountRupees * 100)
  const rupees = Math.floor(totalPaise / 100)
  const paise = totalPaise % 100
  const rupeeLabel = rupees === 1 ? 'Rupee' : 'Rupees'

  if (paise === 0) {
    return `${integerInIndianWords(rupees)} ${rupeeLabel} Only`
  }

  const paiseLabel = paise === 1 ? 'Paisa' : 'Paise'
  return `${integerInIndianWords(rupees)} ${rupeeLabel} and ${integerInIndianWords(
    paise,
  )} ${paiseLabel} Only`
}
