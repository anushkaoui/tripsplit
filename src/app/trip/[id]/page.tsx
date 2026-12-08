'use client';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { computeShares, isEligible, settle } from '../../../lib/settlement';

const MODES: any = { car: '🚕 Car/Cab', bus: '🚌 Bus', train: '🚆 Train', flight: '✈️ Flight', bike: '🛵 Bike', walk: '🚶 Walk' };
const CATS = ['stay', 'food', 'transport', 'activities', 'shopping', 'other'];
const inr = (p: number) => '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);

export default function Trip() {
  const { id } = useParams() as { id: string };
  const [tab, setTab] = useState('route');
  const [uid, setUid] = useState('');
  const [trip, setTrip] = useState<any>(null);
  const [mem, setMem] = useState<any[]>([]);
  const [stops, setStops] = useState<any[]>([]);
  const [legs, setLegs] = useState<any[]>([]);
  const [exps, setExps] = useState<any[]>([]);
  const [spl, setSpl] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [sn, setSn] = useState(''); const [after, setAfter] = useState('');
  const [x, setX] = useState({ title: '', amount: '', cat: 'food', paid: '', date: today() });
  const [sel, setSel] = useState<Record<string, boolean> | null>(null);

  const load = useCallback(async () => {
    const [t, m, s, l, e, p] = await Promise.all([
      supabase.from('trips').select('*').eq('id', id).single(),
      supabase.from('members').select('*').eq('trip_id', id).order('joined_at'),
      supabase.from('stops').select('*').eq('trip_id', id).order('position'),
      supabase.from('legs').select('*').eq('trip_id', id),
      supabase.from('expenses').select('*').eq('trip_id', id).order('spent_at', { ascending: false }),
      supabase.from('expense_splits').select('*')]);
    setTrip(t.data); setMem(m.data || []); setStops(s.data || []); setLegs(l.data || []); setExps(e.data || []); setSpl(p.data || []);
  }, [id]);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUid(data.user?.id || ''));
    load();
    let ch = supabase.channel('trip-' + id);
    ['stops', 'legs', 'expenses', 'members', 'expense_splits'].forEach(tb => { ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: tb }, () => load()); });
    ch.subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, load]);

  const me = mem.find(m => m.user_id === uid);
  const admin = me?.role === 'admin';
  const closed = trip?.status === 'closed';
  const name = (mid: string) => mem.find(m => m.id === mid)?.display_name || '?';
  const asM = (m: any) => ({ id: m.id, joinedAt: m.joined_at.slice(0, 10), leftAt: m.left_at ? m.left_at.slice(0, 10) : null });
  const run = async (p: any) => { const r = await p; if (r?.error) setErr(r.error.message); else setErr(''); load(); };

  const addStop = async () => {
    if (!sn.trim()) return;
    const i = stops.findIndex(s => s.id === after);
    const pos = i < 0 ? (stops.length ? stops[stops.length - 1].position + 1 : 1) : (stops[i].position + (stops[i + 1]?.position ?? stops[i].position + 2)) / 2;
    setSn(''); await run(supabase.from('stops').insert({ trip_id: id, name: sn.trim(), position: pos }));
  };
  const move = async (i: number, d: number) => {
    const a = stops[i], b = stops[i + d]; if (!b) return;
    await supabase.from('stops').update({ position: b.position }).eq('id', a.id);
    await run(supabase.from('stops').update({ position: a.position }).eq('id', b.id));
  };
  const setMode = (from: string, to: string, mode: string) => run(supabase.from('legs').upsert({ trip_id: id, from_stop: from, to_stop: to, mode }, { onConflict: 'from_stop,to_stop' }));

  const addExpense = async () => {
    try {
      const amount = Math.round(parseFloat(x.amount) * 100); const paidBy = x.paid || me?.id;
      if (!x.title || !(amount > 0) || !paidBy) return setErr('Add a title, amount and payer');
      const ids = mem.filter(m => (sel ? sel[m.id] : isEligible(asM(m), x.date))).map(m => m.id);
      const forced = admin ? ids : [];
      const shares = computeShares({ id: '', amount, date: x.date, paidBy, splitType: 'equal', participants: ids, forced }, mem.map(asM));
      if (!Object.keys(shares).length) return setErr('No one eligible to split with');
      const { data, error } = await supabase.from('expenses').insert({ trip_id: id, title: x.title, amount, category: x.cat, spent_at: x.date, paid_by: paidBy }).select().single();
      if (error) throw error;
      const r = await supabase.from('expense_splits').insert(Object.entries(shares).map(([m, s]) => ({ expense_id: data.id, member_id: m, share: s, forced: forced.includes(m) })));
      if (r.error) throw r.error;
      setX({ ...x, title: '', amount: '' }); setSel(null); setErr(''); load();
    } catch (e: any) { setErr(e.message || String(e)); }
  };

  const net: Record<string, number> = {}, paid: Record<string, number> = {}, used: Record<string, number> = {};
  mem.forEach(m => { net[m.id] = 0; paid[m.id] = 0; used[m.id] = 0; });
  exps.forEach(e => { net[e.paid_by] += e.amount; paid[e.paid_by] += e.amount; });
  spl.filter(s => exps.some(e => e.id === s.expense_id)).forEach(s => { net[s.member_id] -= s.share; used[s.member_id] += s.share; });
  const plan = settle(net);
  const total = exps.reduce((a, e) => a + e.amount, 0);

  if (!trip) return <div className="wrap"><p className="muted"><span className="float">🧭</span> Loading your trip…</p></div>;
  return <div className="wrap">
    <Link href="/" className="muted">← All trips</Link>
    <h1>{trip.name} {closed && '🔒'}</h1>
    <p className="muted">{trip.origin} → {trip.destination} · {trip.start_date} to {trip.end_date}</p>
    {err && <div className="card" style={{ background: 'var(--blush)' }}>{err}</div>}
    <div className="tabs">{[['route', '🗺️ Route'], ['spend', '💸 Spend'], ['people', '👯 People']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>

    {tab === 'route' && <div className="card"><h2>Route</h2>
      {stops.length === 0 && <p className="muted">No stops yet. Add your starting point 🌅</p>}
      {stops.map((s, i) => <div key={s.id}>
        <div className="stop"><span className="dot" /><b style={{ flex: 1 }}>{s.name}</b>
          <button className="ghost" onClick={() => move(i, -1)}>↑</button><button className="ghost" onClick={() => move(i, 1)}>↓</button>
          <button className="ghost" onClick={() => run(supabase.from('stops').delete().eq('id', s.id))}>✕</button></div>
        {stops[i + 1] && <div className="leg"><select value={legs.find(l => l.from_stop === s.id && l.to_stop === stops[i + 1].id)?.mode || 'car'} onChange={e => setMode(s.id, stops[i + 1].id, e.target.value)}>
          {Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v as string}</option>)}</select></div>}
      </div>)}
      <div className="row" style={{ marginTop: 12 }}><input placeholder="Add a stop…" value={sn} onChange={e => setSn(e.target.value)} />
        <select value={after} onChange={e => setAfter(e.target.value)}><option value="">at the end</option>{stops.map(s => <option key={s.id} value={s.id}>after {s.name}</option>)}</select>
        <button className="pri" onClick={addStop}>Add</button></div></div>}

    {tab === 'spend' && <>
      {!closed && <div className="card"><h2>Add expense</h2>
        <div className="row"><input placeholder="What was it?" value={x.title} onChange={e => setX({ ...x, title: e.target.value })} /><input type="number" placeholder="₹ amount" value={x.amount} onChange={e => setX({ ...x, amount: e.target.value })} /></div>
        <div className="row" style={{ marginTop: 8 }}>
          <select value={x.cat} onChange={e => setX({ ...x, cat: e.target.value })}>{CATS.map(c => <option key={c}>{c}</option>)}</select>
          <select value={x.paid || me?.id || ''} onChange={e => setX({ ...x, paid: e.target.value })}>{mem.map(m => <option key={m.id} value={m.id}>paid by {m.display_name}</option>)}</select>
          <input type="date" value={x.date} onChange={e => { setX({ ...x, date: e.target.value }); setSel(null); }} /></div>
        <p className="muted">Split equally among (tap to change):</p>
        <div className="row">{mem.map(m => { const on = sel ? sel[m.id] : isEligible(asM(m), x.date); return <span key={m.id} className={'chip ' + (on ? 'on' : 'off')}
          onClick={() => setSel({ ...Object.fromEntries(mem.map(k => [k.id, isEligible(asM(k), x.date)])), ...sel, [m.id]: !on })}>{on ? '✓ ' : ''}{m.display_name}</span>; })}</div>
        <div className="row" style={{ marginTop: 10 }}><button className="pri" onClick={addExpense}>Add expense</button></div></div>}
      <div className="card"><h2>Balances · total {inr(total)}</h2>
        {mem.map(m => <div key={m.id} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}><b>{m.display_name}</b>
          <span className="muted">paid {inr(paid[m.id])} · used {inr(used[m.id])}</span>
          <span className={net[m.id] >= 0 ? 'pos' : 'neg'}>{net[m.id] >= 0 ? 'gets ' : 'owes '}{inr(Math.abs(net[m.id]))}</span></div>)}</div>
      <div className="card"><h2>Settle up 🤝</h2>
        {plan.length === 0 ? <p className="muted">All square! 🎉</p> : plan.map((p, i) => <div key={i} className="stop" style={{ marginBottom: 6 }}><b>{name(p.from)}</b> pays <b>{name(p.to)}</b> <span className="pos" style={{ marginLeft: 'auto' }}>{inr(p.amount)}</span></div>)}
        {admin && !closed && <button className="ghost" style={{ marginTop: 10 }} onClick={() => run(supabase.from('trips').update({ status: 'closed' }).eq('id', id))}>Close trip 🔒</button>}</div>
      <div className="card"><h2>Expenses</h2>{exps.length === 0 && <p className="muted">Nothing spent yet 🍜</p>}
        {exps.map(e => <div key={e.id} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}><span><b>{e.title}</b> <span className="muted">{e.category} · {e.spent_at.slice(0, 10)} · {name(e.paid_by)}</span></span><b>{inr(e.amount)}</b></div>)}</div></>}

    {tab === 'people' && <div className="card"><h2>Crew</h2>
      <p>Join code: <b style={{ letterSpacing: 2 }}>{trip.join_code}</b> <button className="ghost" onClick={() => navigator.clipboard?.writeText(location.origin + '/?code=' + trip.join_code)}>Copy</button></p>
      {mem.map(m => <div key={m.id} className="stop" style={{ marginBottom: 6 }}><span className="dot" /><b>{m.display_name}</b><span className="muted">{m.role} · joined {m.joined_at.slice(0, 10)}{m.left_at ? ' · left ' + m.left_at.slice(0, 10) : ''}</span>
        {admin && !m.left_at && <button className="ghost" style={{ marginLeft: 'auto' }} onClick={() => run(supabase.from('members').update({ left_at: new Date().toISOString() }).eq('id', m.id))}>Mark left</button>}</div>)}</div>}
  </div>;
}
