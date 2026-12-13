// While someone is away (Settings → Team and roles → Away): a calm banner for everyone, and for the person covering, the week's standing duties.
const money = (u, d) => !d.money || u?.director || (u?.roles || []).some(r => /^payroll$/i.test(String(r).trim()));

export function AwayBanner({ away }) {
  if (!away?.on) return null;
  return (
    <aside className="td-away" aria-label="Away notice">
      <p><b>{away.text}</b></p>
      {away.rule && <details><summary>If something urgent comes up</summary><p>{away.rule}</p></details>}
    </aside>);
}

export function Duties({ duties, away, user }) {
  const list = (duties || []).filter(d => money(user, d));
  return (
    <section className="td-panel td-duties" id="duties">
      <h2>This week’s standing duties <span>{away?.covering ? `covering for ${away.who.split(' ')[0]}` : ''}</span></h2>
      {list.length === 0 ? <p className="ops-empty">No standing duties are set. Add them in Settings → Team and roles → Standing duties.</p> : (
        <ul>{list.map((d, i) => (
          <li key={i} className={d.state}>
            <span className="when">{d.when}</span>
            <span className="what">{d.link ? <a href={d.link}>{d.duty}</a> : d.duty}</span>
            <span className="who">{d.owner}</span>
          </li>))}
        </ul>)}
      <p className="ops-more"><a href="/ops/settings?view=team&s=duties">Edit the list →</a></p>
    </section>);
}
