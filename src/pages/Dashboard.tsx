import { useApi } from '../lib';
import { Card, PageHead, Badge, Empty, when } from '../ui';

const Metric = ({ label, value, hint, to }: any) => (
  <a href={to} className="glass card no-underline text-inherit hover:-translate-y-0.5 transition-transform">
    <div className="muted text-xs">{label}</div><div className="display text-3xl font-semibold my-1">{value}</div><div className="muted text-xs">{hint}</div>
  </a>
);
const Counts = ({ data, empty }: { data: Record<string, number>; empty: string }) => Object.keys(data).length
  ? <div className="flex gap-2 flex-wrap">{Object.entries(data).map(([k, v]) => <Badge key={k} s={k}>{k.replace(/_/g, ' ')}: {v}</Badge>)}</div>
  : <span className="muted">{empty}</span>;

export default function Dashboard() {
  const { data: d } = useApi('/dashboard');
  if (!d) return <p className="muted">Loading…</p>;
  const connected = d.integrations.filter((i: any) => i.status === 'CONNECTED').length;
  return (
    <>
      <PageHead title="Command Center" sub="Create. Verify. Approve. Publish Responsibly. Every figure here is counted from records in this installation."><a className="btn primary" href="#/projects/new">New project</a></PageHead>
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4 mb-4">
        <Metric label="Total projects" value={d.projects} hint="visible to you" to="#/projects" />
        <Metric label="Active AI agents" value={d.activeAgents} hint="enabled in configuration" to="#/agents" />
        <Metric label="Creative assets" value={d.assets} hint={`${d.creatives} designs and video timelines`} to="#/assets" />
        <Metric label="Pending compliance reviews" value={d.pendingReviews} hint="awaiting a human" to="#/reviews" />
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card title="Project compliance status"><Counts data={d.statuses} empty="No projects yet." /></Card>
        <Card title="Platform authorizations"><Counts data={d.authorizations} empty="None recorded." /></Card>
        <Card title="Licence verifications"><Counts data={d.licenses} empty="None recorded." /></Card>
        <Card title="API connection health" action={<a className="btn sm" href="#/integrations">Configure</a>}>
          <p className="muted mt-0">{connected} of {d.integrations.length} connected</p>
          <div className="space-y-1.5 max-h-52 overflow-auto">{d.integrations.map((i: any) => <div key={i.id} className="flex justify-between gap-2"><span>{i.name}</span><Badge s={i.status} /></div>)}</div>
        </Card>
        <Card title="AI model usage">{d.usage.calls ? <><p className="mt-0">{d.usage.calls} paid call(s) · {d.usage.tokens.toLocaleString()} tokens</p><Counts data={d.usage.byModel} empty="" /></> : <Empty>No AI calls made.</Empty>}</Card>
        <Card title="Policy profiles" action={<a className="btn sm" href="#/compliance">Verify</a>}><Counts data={d.policies} empty="—" /></Card>
        <Card title="Project timeline">{d.timeline.length ? d.timeline.map((p: any) => <a key={p.id} href={`#/projects/${p.id}`} className="flex justify-between gap-2 py-1.5 no-underline text-inherit"><span>{p.name}</span><span className="muted text-xs">{when(p.updated)}</span></a>) : <Empty>No projects yet.</Empty>}</Card>
        <Card title="Approval history">{d.approvals.length ? d.approvals.map((r: any) => <div key={r.id} className="flex justify-between gap-2 py-1.5"><Badge s={r.status} /><span className="muted text-xs">{r.decidedByName} · {when(r.decidedAt)}</span></div>) : <Empty>No decisions recorded.</Empty>}</Card>
        <Card title="Export history">{d.exports.length ? d.exports.map((e: any) => <div key={e.id} className="py-1.5 text-[13px]">{e.filename}<span className="muted text-xs block">{e.by} · {when(e.created)}</span></div>) : <Empty>No exports.</Empty>}</Card>
        <Card title="System activity" className="lg:col-span-3"><div className="scroll-x"><table><tbody>{d.activity.map((a: any) => <tr key={a.seq}><td className="muted whitespace-nowrap">{when(a.at)}</td><td>{a.actor}</td><td>{a.action}</td></tr>)}</tbody></table></div></Card>
      </div>
    </>
  );
}
