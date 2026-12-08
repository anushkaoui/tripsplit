'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '../lib/supabase';

export default function Home() {
  const r = useRouter();
  const [u, setU] = useState<any>(null);
  const [f, setF] = useState({ email: '', pw: '', name: '' });
  const [trips, setTrips] = useState<any[]>([]);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [t, setT] = useState({ name: '', origin: '', destination: '', start: '', end: '' });
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setU(data.session?.user ?? null));
    const { data: l } = supabase.auth.onAuthStateChange((_e, s) => setU(s?.user ?? null));
    return () => l.subscription.unsubscribe();
  }, []);
  useEffect(() => { if (u) supabase.from('members').select('trip:trips(id,name,origin,destination)').then(({ data }) => setTrips((data || []).map((d: any) => d.trip).filter(Boolean))); }, [u]);
  const nm = () => u?.user_metadata?.name || u?.email?.split('@')[0] || 'Friend';
  const auth = async (up: boolean) => {
    setMsg('');
    const { error } = up ? await supabase.auth.signUp({ email: f.email, password: f.pw, options: { data: { name: f.name } } }) : await supabase.auth.signInWithPassword({ email: f.email, password: f.pw });
    if (error) setMsg(error.message);
  };
  const create = async () => {
    setMsg('');
    const { data, error } = await supabase.from('trips').insert({ name: t.name, origin: t.origin, destination: t.destination, start_date: t.start, end_date: t.end, created_by: u.id }).select().single();
    if (error) return setMsg(error.message);
    const j = await supabase.rpc('join_trip', { code: data.join_code, name: nm() });
    if (j.error) return setMsg(j.error.message);
    r.push('/trip/' + data.id);
  };
  const join = async () => {
    const { data, error } = await supabase.rpc('join_trip', { code, name: nm() });
    if (error) setMsg(error.message); else r.push('/trip/' + data);
  };
  return <div className="wrap">
    <h1><span className="float">🧳</span> TripSplit</h1>
    <p className="muted">Plan together. Split fairly. Skip the awkward "who owes whom" chat.</p>
    {msg && <div className="card" style={{ background: 'var(--blush)' }}>{msg}</div>}
    {!u ? <div className="card"><h2>Hop in ✨</h2>
      <div className="row"><input placeholder="Your name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
      <div className="row" style={{ marginTop: 8 }}><input placeholder="Email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
        <input type="password" placeholder="Password (6+ chars)" value={f.pw} onChange={e => setF({ ...f, pw: e.target.value })} /></div>
      <div className="row" style={{ marginTop: 10 }}><button className="pri" onClick={() => auth(true)}>Sign up</button><button onClick={() => auth(false)}>Log in</button></div></div>
    : <>
      <div className="card"><h2>Your trips 🗺️</h2>
        {trips.length === 0 && <p className="muted">No trips yet. Start one below or join with a code 🌈</p>}
        {trips.map(x => <Link key={x.id} href={'/trip/' + x.id}><div className="stop" style={{ marginBottom: 8 }}><span className="dot" /><b>{x.name}</b><span className="muted">{x.origin} → {x.destination}</span></div></Link>)}
      </div>
      <div className="card"><h2>Join with a code 🎟️</h2><div className="row"><input placeholder="e.g. A1B2C3" value={code} onChange={e => setCode(e.target.value)} /><button className="pri" onClick={join}>Join</button></div></div>
      <div className="card"><h2>New trip 🚀</h2>
        <div className="row"><input placeholder="Trip name" value={t.name} onChange={e => setT({ ...t, name: e.target.value })} /></div>
        <div className="row" style={{ marginTop: 8 }}><input placeholder="From" value={t.origin} onChange={e => setT({ ...t, origin: e.target.value })} /><input placeholder="To" value={t.destination} onChange={e => setT({ ...t, destination: e.target.value })} /></div>
        <div className="row" style={{ marginTop: 8 }}><input type="date" value={t.start} onChange={e => setT({ ...t, start: e.target.value })} /><input type="date" value={t.end} onChange={e => setT({ ...t, end: e.target.value })} /></div>
        <div className="row" style={{ marginTop: 10 }}><button className="pri" onClick={create}>Create trip</button><button className="ghost" onClick={() => supabase.auth.signOut()}>Log out</button></div></div>
    </>}
  </div>;
}
