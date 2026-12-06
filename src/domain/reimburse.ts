import type { FareClaim, FareFund, FareReceipt } from '../core/types'

export const SELF_PAY = ''

export const fareFunds: FareFund[] = [
  { id: 'outbound', label: '去程经费', cents: 600 },
  { id: 'return', label: '返程经费', cents: 400 },
]

export function yuan(cents: number) {
  return '¥' + (cents / 100).toFixed(2)
}

export function fundLabel(funds: FareFund[], id: string) {
  return funds.find(fund => fund.id === id)?.label ?? '自付'
}

export function taReceipts(prefix: string): FareReceipt[] {
  return [
    { id: prefix + '-R4', label: '4 元小票', cents: 400, funds: ['outbound', 'return'] },
    { id: prefix + '-R6', label: '6 元小票', cents: 600, funds: ['outbound'] },
  ]
}

export function seedClaim(): FareClaim {
  const receipts = taReceipts('ta')
  return {
    id: 'claim-ta',
    owner: '助教',
    at: new Date().toISOString(),
    receipts,
    assignment: { [receipts[0].id]: 'outbound', [receipts[1].id]: SELF_PAY },
  }
}

export function requestedSpend(receipts: FareReceipt[], assignment: Record<string, string>) {
  const spend: Record<string, number> = {}
  for (const receipt of receipts) {
    const fund = assignment[receipt.id]
    if (fund && receipt.funds.includes(fund)) spend[fund] = (spend[fund] ?? 0) + receipt.cents
  }
  return spend
}

export function claimTotal(receipts: FareReceipt[], assignment: Record<string, string>) {
  return Object.values(requestedSpend(receipts, assignment)).reduce((sum, cents) => sum + cents, 0)
}

export function selfPayCents(receipts: FareReceipt[], assignment: Record<string, string>) {
  return receipts.reduce((sum, receipt) => sum + receipt.cents, 0) - claimTotal(receipts, assignment)
}

export function remainingFunds(funds: FareFund[], claims: FareClaim[]) {
  const left: Record<string, number> = {}
  for (const fund of funds) left[fund.id] = fund.cents
  for (const claim of claims) {
    if (!claim.stampedAt) continue
    const spend = requestedSpend(claim.receipts, claim.assignment)
    for (const [fund, cents] of Object.entries(spend)) left[fund] = (left[fund] ?? 0) - cents
  }
  return left
}

export function quotaError(receipts: FareReceipt[], assignment: Record<string, string>, funds: FareFund[], remaining: Record<string, number>) {
  for (const receipt of receipts) {
    const fund = assignment[receipt.id]
    if (fund && !receipt.funds.includes(fund)) return `${receipt.label}只能报${receipt.funds.map(id => fundLabel(funds, id)).join('或')}。`
  }
  const spend = requestedSpend(receipts, assignment)
  for (const fund of funds) {
    const need = spend[fund.id] ?? 0
    const left = remaining[fund.id] ?? 0
    if (need > left) return `${fund.label}剩 ${yuan(left)}，不够收下这 ${yuan(need)} 的小票，请挪到别处或改自付。`
  }
  return ''
}

export function bestAssignment(receipts: FareReceipt[], remaining: Record<string, number>) {
  let best: Record<string, string> = {}
  let bestTotal = -1
  const combos: Record<string, string>[] = [{}]
  for (const receipt of receipts) {
    const options = [...receipt.funds, SELF_PAY]
    const next: Record<string, string>[] = []
    for (const combo of combos) for (const fund of options) next.push({ ...combo, [receipt.id]: fund })
    combos.splice(0, combos.length, ...next)
  }
  for (const combo of combos) {
    const spend = requestedSpend(receipts, combo)
    if (Object.entries(spend).some(([fund, cents]) => cents > (remaining[fund] ?? 0))) continue
    const total = Object.values(spend).reduce((sum, cents) => sum + cents, 0)
    if (total > bestTotal) {
      bestTotal = total
      best = combo
    }
  }
  return best
}
