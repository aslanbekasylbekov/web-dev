const SYMBOLS = { KZT: '₸', USD: '$', EUR: '€', RUB: '₽' }

export const CURRENCIES = ['KZT', 'USD', 'EUR', 'RUB']
export const CYCLES = ['weekly', 'monthly', 'quarterly', 'yearly']

export function money(amount, currency) {
  const number = Number(amount)
  const cents = Number.isInteger(number) ? 0 : 2
  const value = number.toLocaleString('en-US', { minimumFractionDigits: cents, maximumFractionDigits: 2 })
  const symbol = SYMBOLS[currency]
  return currency === 'USD' || currency === 'EUR' ? `${symbol}${value}` : `${value} ${symbol || currency}`
}

/** {"KZT": 4990, "USD": 22.99} -> "4,990 ₸ + $22.99" */
export function moneyMap(map) {
  const entries = Object.entries(map || {})
  return entries.length ? entries.map(([cur, value]) => money(value, cur)).join(' + ') : '0'
}

export function formatDate(value) {
  if (!value) return '—'
  return new Date(value.length === 10 ? `${value}T00:00:00` : value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function today() {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

export const cycleLabel = { weekly: '/ week', monthly: '/ month', quarterly: '/ quarter', yearly: '/ year' }
