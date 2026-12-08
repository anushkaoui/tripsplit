// Deterministic money logic. All amounts are integers in minor units (paise). No LLM involved.

export type Member = { id: string; joinedAt: string; leftAt?: string | null };
export type Expense = {
  id: string; amount: number; date: string; paidBy: string;
  splitType: 'equal' | 'exact';
  participants: string[];                 // selected member ids
  exact?: Record<string, number>;         // for exact splits
  forced?: string[];                      // admin-included members who would otherwise be ineligible
};
export type Transfer = { from: string; to: string; amount: number };

/** Late-joiner / early-leaver rule: charged only if date is within [joinedAt, leftAt), unless admin forced. */
export function isEligible(m: Member, date: string, forced: string[] = []) {
  if (forced.includes(m.id)) return true;
  return date >= m.joinedAt && (!m.leftAt || date < m.leftAt);
}

/** Equal split; remainder paise handed out one each in stable id order so the sum is always exact. */
export function splitEqual(total: number, ids: string[]): Record<string, number> {
  if (!ids.length) throw new Error('No one to split among');
  const sorted = [...ids].sort();
  const base = Math.floor(total / sorted.length);
  let rem = total - base * sorted.length;
  const out: Record<string, number> = {};
  for (const id of sorted) out[id] = base + (rem-- > 0 ? 1 : 0);
  return out;
}

export function computeShares(e: Expense, members: Member[]): Record<string, number> {
  const byId = new Map(members.map(m => [m.id, m]));
  const forced = e.forced ?? [];
  const ids = e.participants.filter(id => byId.has(id) && isEligible(byId.get(id)!, e.date, forced));
  if (e.splitType === 'exact') {
    const shares = Object.fromEntries(ids.map(id => [id, e.exact?.[id] ?? 0]));
    const sum = Object.values(shares).reduce((a, b) => a + b, 0);
    if (sum !== e.amount) throw new Error(`Exact amounts add to ${sum}, expected ${e.amount}`);
    return shares;
  }
  return splitEqual(e.amount, ids);
}

/** net > 0 means the person is owed money; net < 0 means they owe. Payer's own share cancels naturally. */
export function balances(expenses: Expense[], members: Member[]) {
  const net: Record<string, number> = Object.fromEntries(members.map(m => [m.id, 0]));
  const paid: Record<string, number> = { ...net }, consumed: Record<string, number> = { ...net };
  for (const e of expenses) {
    const shares = computeShares(e, members);
    paid[e.paidBy] = (paid[e.paidBy] ?? 0) + e.amount;
    net[e.paidBy] = (net[e.paidBy] ?? 0) + e.amount;
    for (const [id, s] of Object.entries(shares)) { net[id] -= s; consumed[id] += s; }
  }
  return { net, paid, consumed };
}

/** Greedy debt simplification: repeatedly match the largest debtor with the largest creditor.
 *  Cancels circular debts (A->B->C->A) and yields at most n-1 transfers. */
export function settle(net: Record<string, number>): Transfer[] {
  const cr = Object.entries(net).filter(([, v]) => v > 0).map(([id, v]) => ({ id, v })).sort((a, b) => b.v - a.v);
  const db = Object.entries(net).filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v })).sort((a, b) => b.v - a.v);
  const out: Transfer[] = [];
  let i = 0, j = 0;
  while (i < db.length && j < cr.length) {
    const amt = Math.min(db[i].v, cr[j].v);
    out.push({ from: db[i].id, to: cr[j].id, amount: amt });
    db[i].v -= amt; cr[j].v -= amt;
    if (db[i].v === 0) i++;
    if (cr[j].v === 0) j++;
  }
  return out;
}
