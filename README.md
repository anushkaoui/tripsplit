# TripSplit
Collaborative trip planner: multi-stop routes with per-leg travel modes, shared expenses with late-joiner rules, live balances and minimised settlement.
Stack: Next.js 14, Supabase (Postgres, Auth, Realtime), Vercel.
Setup: run supabase/schema.sql in Supabase, copy .env.example to .env.local, `npm i && npm run dev`.
Money logic: src/lib/settlement.ts (integer paise, exact rounding, join/leave eligibility, greedy debt simplification). No LLM touches money.
