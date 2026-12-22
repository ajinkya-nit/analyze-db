import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, DatabaseZap, ShieldCheck } from 'lucide-react';
import { getSession, json, request, type User } from './api';
import { Button } from './components/ui';
import { IconTile } from './components/IconTile';
import { Notice, errorMessage } from './components/data';

export function AuthPage({ user, register }: { user: User | null; register: boolean }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const next = typeof location.state?.from === 'string' && location.state.from.startsWith('/') && !location.state.from.startsWith('//') ? location.state.from : '/';
  if (user) return <Navigate to={next} replace/>;
  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await request(register ? '/auth/sign-up/email' : '/auth/sign-in/email', json('POST', { email, password, ...(register ? { name } : {}) }));
      const session = await getSession();
      if (!session) throw new Error('A session was not created. Check cookies and backend authentication configuration.');
      client.setQueryData(['session'], session);
      navigate(next, { replace: true });
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setPassword('');
      setPending(false);
    }
  }
  return <div className="auth-layout">
    <aside className="auth-brand-panel">
      <div className="brand"><IconTile icon={DatabaseZap} tone="brand" size="lg"/><span className="brand-name">Analyze<span>DB</span></span></div>
      <div className="auth-brand-content"><IconTile icon={DatabaseZap} tone="green" size="xl"/><h1>Understand your databases.</h1><p>Explore your schema, inspect SQL execution plans and find evidence-based optimization opportunities.</p></div>
      <div className="auth-foot"><ShieldCheck size={18}/> Read-only database intelligence</div>
    </aside>
    <main className="auth-main">
      <form className="auth-card" onSubmit={submit}>
        <h1>{register ? 'Create your account' : 'Welcome back'}</h1>
        <p className="muted">{register ? 'Start your AnalyzeDB workspace.' : 'Sign in to your AnalyzeDB workspace.'}</p>
        {error && <Notice tone="error">{error}</Notice>}
        {register && <label>Full name<input required autoComplete="name" value={name} onChange={e => setName(e.target.value)}/></label>}
        <label>Email address<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}/></label>
        <label>Password<input type="password" required minLength={register ? 8 : undefined} autoComplete={register ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)}/></label>
        {register && <small className="muted">Use at least eight characters.</small>}
        <Button disabled={pending} type="submit">{pending ? 'Please wait…' : register ? 'Create account' : 'Sign in'} <ArrowRight size={16}/></Button>
        <p>{register ? 'Already registered?' : 'New to AnalyzeDB?'} <Link className="text-link" to={register ? '/login' : '/register'} state={{ from: next }}>{register ? 'Sign in' : 'Create an account'}</Link></p>
      </form>
    </main>
  </div>;
}
