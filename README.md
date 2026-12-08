# TripSplit 🧳

Plan group trips together and split costs fairly. TripSplit handles multi-stop routes with a travel mode for every journey, shared expenses with late-joiner and early-leaver rules, live balances, and a minimised settlement plan.

**Live app:** https://YOUR-APP.vercel.app
**Code:** https://github.com/anushkaoui/tripsplit

## Screenshots

<img width="770" height="384" alt="Screenshot 2026-12-08 at 4 37 05 PM" src="https://github.com/user-attachments/assets/2eb01714-6664-41ae-9ee1-aacf1b218b8f" />
<img width="925" height="686" alt="Screenshot 2026-12-08 at 4 35 50 PM" src="https://github.com/user-attachments/assets/7dfbcb84-550d-4f6d-b8b3-d35c66b8f134" />


## Features

**Trips and groups**
- Create a trip with name, origin, destination and dates
- Join with a 6-character code; the join time is recorded automatically
- Roles: Admin (creator) and Member
- Admin can mark someone as left, so they are not charged for later expenses
- Everyone sees the same data, with real-time sync via Supabase Realtime

**Route planning**
- Origin, destination and any number of intermediate stops
- Add a stop anywhere, including in the middle of an existing route
- Reorder and delete stops
- A travel mode for every leg: car/cab, bus, train, flight, bike, walk

**Expenses**
- Title, amount, category, date, payer and who it is split among
- Equal split among the selected people
- Live balances: paid, used and net for every person
- Settlement plan using debt simplification
- Admin can close the trip

## Extra features
- Real-time sync across devices without refreshing
- Admin override to explicitly include a late joiner in an earlier expense
- Reorder-safe route positions, so inserting a stop between two others never disturbs the rest
- Pastel, mobile-friendly UI with soft animations

## How the late-joiner logic works
Every member has a `joined_at` date and an optional `left_at` date. When an expense is added, a person is included only if the expense date is on or after their join date and before their leave date.

- A person who joins on Day 3 is unticked by default for Day 1 and 2 expenses, so they are never charged for them.
- Someone who has left is not charged for later expenses.
- Only the Admin can tick an ineligible person in. That is the "explicitly include" override.
- Only the people selected for an expense are affected by it.

## How the settlement logic works
All money logic is deterministic code in `src/lib/settlement.ts`. No LLM is involved.

1. **Integer money.** Amounts are stored in paise, so there are no floating-point errors.
2. **Exact rounding.** An equal split gives everyone the floor of the share. The leftover paise are handed out one each in a fixed order, so the shares always add up exactly to the expense total.
3. **Payer in the split.** The payer's own share is subtracted from what they paid, so they are never owed money by themselves.
4. **Net balance.** For each person, net = total paid minus total share. A positive net means they are owed money, and a negative net means they owe.
5. **Debt simplification.** The app repeatedly matches the person who owes the most with the person owed the most and settles as much as possible between them. Circular debts (A→B→C→A) cancel out, and the plan needs at most n−1 payments for n people.

## Tech stack
Next.js 14, React 18, TypeScript, Supabase (Postgres, Auth, Realtime, Row Level Security), Vercel.

## Setup
1. Create a Supabase project and run `supabase/schema.sql` in the SQL editor.
2. Create a private storage bucket named `trip-photos`.
3. Copy `.env.example` to `.env.local` and fill in your values.
4. Run `npm install` then `npm run dev`.

## Environment variables
| Name | Description |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your Supabase anon (publishable) key |

No secrets are committed. See `.env.example`.
