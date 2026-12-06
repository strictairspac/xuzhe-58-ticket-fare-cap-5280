import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { readState, writeState } from './storage'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import { bestAssignment, claimTotal, fareFunds, fundLabel, quotaError, remainingFunds, seedClaim, taReceipts } from '../domain/reimburse'
import type { Item, Parameters, Role, Snapshot, State } from './types'

export function createWorkspace() {
  let current: State = readState() ?? { items: structuredClone(seedRecords), runs: [], handoffs: [], claims: [seedClaim()], role: 'operator' }
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  function claimById(claimId: string) {
    return current.claims.find(claim => claim.id === claimId)
  }

  function updateClaim(claimId: string, change: (claim: State['claims'][number]) => State['claims'][number]) {
    return commit({ ...current, claims: current.claims.map(claim => claim.id === claimId ? change(claim) : claim) })
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run: Snapshot = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          result: evaluate(items, parameters),
        }
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },
    assign(claimId: string, receiptId: string, fundId: string) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const claim = claimById(claimId)
      if (!claim) return '这份报销单已经不存在。'
      if (claim.stampedAt) return '已盖章，小票归属不能再改。'
      const receipt = claim.receipts.find(row => row.id === receiptId)
      if (!receipt) return '这张小票已经不存在。'
      if (fundId && !receipt.funds.includes(fundId)) return `${receipt.label}只能报${receipt.funds.map(id => fundLabel(fareFunds, id)).join('或')}。`
      return updateClaim(claimId, row => ({ ...row, assignment: { ...row.assignment, [receiptId]: fundId } }))
    },
    suggest(claimId: string) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const claim = claimById(claimId)
      if (!claim) return '这份报销单已经不存在。'
      if (claim.stampedAt) return '已盖章，小票归属不能再改。'
      const assignment = bestAssignment(claim.receipts, remainingFunds(fareFunds, current.claims))
      return updateClaim(claimId, row => ({ ...row, assignment }))
    },
    addClaim() {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const owner = '讲师 ' + String.fromCharCode(65 + current.claims.length)
      const receipts = taReceipts('c' + crypto.randomUUID().slice(0, 8))
      const claim = { id: crypto.randomUUID(), owner, at: new Date().toISOString(), receipts, assignment: Object.fromEntries(receipts.map(receipt => [receipt.id, ''])) }
      return commit({ ...current, claims: [...current.claims, claim] })
    },
    stampClaim(claimId: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后盖章。'
      const claim = claimById(claimId)
      if (!claim) return '这份报销单已经不存在。'
      if (claim.stampedAt) return '这份报销单已盖章，归属不能改。'
      if (!claimTotal(claim.receipts, claim.assignment)) return '请至少把一张小票填进经费再盖章。'
      const error = quotaError(claim.receipts, claim.assignment, fareFunds, remainingFunds(fareFunds, current.claims))
      if (error) return error
      return updateClaim(claimId, row => ({ ...row, stampedAt: new Date().toISOString() }))
    },
    payClaim(claimId: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后领款。'
      const claim = claimById(claimId)
      if (!claim) return '这份报销单已经不存在。'
      if (!claim.stampedAt) return '请先盖章收票，再领款。'
      if (claim.paidAt) return ''
      const paidCents = claimTotal(claim.receipts, claim.assignment)
      return updateClaim(claimId, row => ({ ...row, paidAt: new Date().toISOString(), paidCents }))
    },
  }
}

export const workspace = createWorkspace()
