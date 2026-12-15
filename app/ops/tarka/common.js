import Shell, { opsUser } from '../Shell';
import { canTarka } from '@/lib/ops/nav';
import { counts } from '@/lib/ops/tarka';
import './tarka.css';

// The header every Tarka view shares: the title, a line on what the view is for, and Setup
export async function tarkaPage(desc, render) {
  const user = await opsUser(canTarka);
  const c = await counts().catch(() => null);
  const head = <div className="ops-actions"><a className="chip" href="/ops/tarka?view=setup">Setup</a></div>;
  return <Shell user={user} current="tarka" eyebrow="Tarka" title="Republishing" desc={desc} head={head}>{await render(user, c || {})}</Shell>;
}
