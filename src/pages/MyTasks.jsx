import { Link } from 'react-router-dom';
import PersonalTasks from '../components/PersonalTasks';
import { useMyTasks } from '../lib/mytasks';
import { ENV_LABEL } from '../lib/progress';
import { formatDate } from '../lib/format';

/** Overblik over åbne opgaver, der er tildelt den indloggede bruger – samlet pr. site. */
export default function MyTasks() {
  const { loading, groups, count, personal, personalComments, reload } = useMyTasks();

  return (
    <div>
      <div className="page-head">
        <h1>Mine opgaver</h1>
        {count > 0 && <span className="muted">{count} åbne</span>}
      </div>

      {loading && <p className="muted">Indlæser dine opgaver…</p>}
      {!loading && <PersonalTasks personal={personal} comments={personalComments} reload={reload} />}
      {!loading && groups.length === 0 && (
        <p className="muted">Ingen åbne site-opgaver tildelt dig. Når en kollega tildeler dig noget, dukker det op her.</p>
      )}

      {groups.map(({ site, envs, count: n }) => (
        <section className="card mine-group" key={site.id}>
          <header>
            <h3>
              <Link to={`/sites/${site.id}?mine=1`}>{site.name}</Link>
            </h3>
            {site.deadline && <span className="muted">Deadline {formatDate(site.deadline)}</span>}
            <span className="badge badge-mine">{n} til dig</span>
          </header>
          {envs.map(({ env, items }) => (
            <div className="mine-env" key={env}>
              <h4>
                <Link to={`/sites/${site.id}?fane=${env}&mine=1`}>{ENV_LABEL[env].toUpperCase()}</Link>
              </h4>
              {items.map(({ task, section, open }) => {
                const subs = task.subtasks.filter((s) => open.some((o) => o.kind === 's' && o.id === s.id));
                const ownOpen = open.some((o) => o.kind !== 's');
                return (
                  <div className="mine-item" key={task.id}>
                    <Link to={`/sites/${site.id}?fane=${env}&mine=1`}>{task.title}</Link>
                    <div className="muted">
                      {section.title}
                      {subs.length > 0 && <> · Underopgaver: {subs.map((s) => s.title).join(', ')}</>}
                      {task.subtasks.length > 0 && ownOpen && <> · Overskriften skal krydses af</>}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
