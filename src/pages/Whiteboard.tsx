import { useCallback, useEffect, useRef, useState } from 'react';
import { ReactFlow, ReactFlowProvider, useNodesInitialized, Background, Controls, MiniMap, Handle, Position, addEdge, useNodesState, useEdgesState, useReactFlow, MarkerType } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Save, Copy, Trash2, Upload, Download, Play, Square, LayoutGrid, Plus } from 'lucide-react';
import { api, useApi, useApp, saveBlob } from '../lib';
import { Card, PageHead, Field, Badge, ProjectSelect, when } from '../ui';

const TYPES: [string, string][] = [['input', 'Input'], ['jurisdiction', 'Jurisdiction gate'], ['license', 'License gate'], ['platform_auth', 'Authorization gate'], ['generate', 'Agent'], ['policy', 'Compliance gate'], ['landing', 'Landing review'], ['approval', 'Human approval'], ['condition', 'Condition'], ['api', 'API (GET)'], ['webhook', 'Webhook'], ['export', 'Export'], ['output', 'Output']];
const label = (t: string) => TYPES.find((x) => x[0] === t)?.[1] || t;

function Node({ type, data, selected }: any) {
  return (
    <div className={`wf-node ${data.state || ''}`} style={selected ? { outline: '2px solid var(--c)' } : {}}>
      {type !== 'input' && <Handle type="target" position={Position.Left} />}
      <div className="muted text-[10px] uppercase">{label(type)}</div>
      <div className="font-semibold">{data.label}</div>
      {data.state && <Badge s={data.state} />}
      {type === 'condition' ? <>
        <span className="absolute right-3 top-1 text-[9px] muted">true / false</span>
        <Handle id="true" type="source" position={Position.Right} style={{ top: '35%', background: '#34d399' }} />
        <Handle id="false" type="source" position={Position.Right} style={{ top: '70%', background: '#fbbf24' }} />
      </> : type !== 'output' && <Handle type="source" position={Position.Right} />}
      <Handle id="error" type="source" position={Position.Bottom} style={{ background: '#f87171' }} title="On failure" />
    </div>
  );
}
const nodeTypes = Object.fromEntries(TYPES.map(([t]) => [t, Node]));
const edgeStyle = { markerEnd: { type: MarkerType.ArrowClosed }, animated: false };
const clean = (nodes: any[], edges: any[]) => ({
  nodes: nodes.map(({ id, type, position, data }) => ({ id, type, position, data: { label: data.label, config: data.config || {} } })),
  edges: edges.map(({ id, source, target, sourceHandle }) => ({ id, source, target, ...(sourceHandle ? { sourceHandle } : {}) })),
});
function layout(nodes: any[], edges: any[]) {
  const depth: Record<string, number> = {};
  const d = (id: string, seen = 0): number => depth[id] ?? (depth[id] = seen > nodes.length ? 0 : Math.max(-1, ...edges.filter((e) => e.target === id).map((e) => d(e.source, seen + 1))) + 1);
  const rows: Record<number, number> = {};
  return nodes.map((n) => { const x = d(n.id); const y = (rows[x] = (rows[x] ?? -1) + 1); return { ...n, position: { x: x * 240, y: y * 130 } }; });
}

function Editor({ initialId }: { initialId?: string }) {
  const { run, can, confirm, toast } = useApp();
  const { data } = useApi('/workflows');
  const { data: agents } = useApi('/agents');
  const [wfId, setWf] = useState(initialId || ''), [name, setName] = useState('');
  const [nodes, setNodes, onNodes] = useNodesState<any>([]), [edges, setEdges, onEdges] = useEdgesState<any>([]);
  const [sel, setSel] = useState(''), [baseline, setBaseline] = useState(''), [projectId, setProject] = useState(''), [creativeId, setCreative] = useState(''), [paid, setPaid] = useState(false), [runId, setRun] = useState('');
  const { data: creatives } = useApi<any[]>('/creatives');
  const flow = useReactFlow(), loaded = useRef(''), needsFit = useRef(true);
  const measured = useNodesInitialized();
  useEffect(() => { // fit only once the new nodes have real dimensions and the layout has settled
    if (!measured || !needsFit.current) return;
    const t = setTimeout(() => { needsFit.current = false; flow.fitView({ padding: '8%' }); }, 120);
    return () => clearTimeout(t);
  }, [measured, nodes, flow]);
  const dirty = !!baseline && JSON.stringify([name, clean(nodes, edges)]) !== baseline;
  const wf = data?.workflows.find((w: any) => w.id === wfId);
  const activeRun = data?.runs.find((r: any) => r.id === runId);
  const load = useCallback((w: any, graph = w.graph) => {
    setName(w.name); setNodes(structuredClone(graph.nodes)); setEdges(graph.edges.map((e: any) => ({ ...e, ...edgeStyle }))); setSel(''); setBaseline(JSON.stringify([w.name, clean(w.graph.nodes, w.graph.edges)]));
    needsFit.current = true;
  }, [setNodes, setEdges]);
  useEffect(() => { if (data && !wf && data.workflows.length) setWf((data.workflows.find((w: any) => w.id === 'wf_default') || data.workflows[0]).id); }, [data, wf]);
  useEffect(() => { if (wf && loaded.current !== wf.id) { loaded.current = wf.id; load(wf); setRun(''); } }, [wf, load]);

  const shown = nodes.map((n) => ({ ...n, data: { ...n.data, state: activeRun?.nodes[n.id] } }));
  const shownEdges = edges.map((e) => ({ ...e, animated: activeRun?.nodes[e.target] === 'running' }));
  const node = nodes.find((n) => n.id === sel);
  const patch = (p: any) => { setNodes((ns) => ns.map((n) => (n.id === sel ? { ...n, data: { ...n.data, ...p } } : n))); };
  const cfg = (k: string, v: any) => patch({ config: { ...node!.data.config, [k]: v } });
  const addNode = (type: string, position?: any) => {
    const id = 'n' + Math.random().toString(36).slice(2, 8);
    setNodes((ns) => [...ns, { id, type, position: position || { x: 80 + ns.length * 30, y: 320 + (ns.length % 4) * 30 }, data: { label: label(type), config: type === 'generate' ? { agent: 'writer' } : {} } }]);
    setSel(id);
  };
  const save = async () => { const w = await run(() => api(`/workflows/${wfId}`, 'PUT', { name, graph: clean(nodes, edges) }), 'Workflow saved'); if (w) setBaseline(JSON.stringify([name, clean(nodes, edges)])); return w; };
  const createFrom = async (nm: string, graph: any) => { const w = await run(() => api('/workflows', 'POST', { name: nm, graph }), 'Created'); if (w) { loaded.current = ''; setWf(w.id); } };
  const start = async () => {
    if (paid && !(await confirm('This run may call paid AI APIs. Approve the spend for this run?'))) return;
    if (dirty && can('workflow.write') && !(await save())) return;
    const r = await run(() => api('/runs', 'POST', { workflowId: wfId, projectId, creativeId, approvePaid: paid }));
    if (r) setRun(r.id);
  };

  return (
    <>
      <PageHead title="Infinite AI Whiteboard" sub="Drag nodes from the palette and connect them. A failed mandatory gate stops everything downstream and says why.">
        <a className="btn" href="#/video/pipeline">Video production pipeline</a>
        <select aria-label="Workflow" value={wfId} onChange={async (e) => { if (dirty && !(await confirm('Discard unsaved changes?'))) return; setWf(e.target.value); }} style={{ width: 'auto', maxWidth: 260 }}>{data?.workflows.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
        <input aria-label="Workflow name" value={name} onChange={(e) => { setName(e.target.value); }} style={{ width: 200 }} />
      </PageHead>
      <div className="flex gap-1.5 flex-wrap mb-2">
        <button className="btn sm primary" onClick={save} disabled={!can('workflow.write') || !wfId}><Save size={13} />Save{dirty ? ' *' : ''}</button>
        <button className="btn sm" disabled={!can('workflow.write')} onClick={() => createFrom('New workflow', { nodes: [{ id: 'n0', type: 'input', position: { x: 0, y: 0 }, data: { label: 'Project Brief', config: {} } }], edges: [] })}><Plus size={13} />New</button>
        <button className="btn sm" disabled={!can('workflow.write')} onClick={() => createFrom(name + ' (copy)', clean(nodes, edges))}><Copy size={13} />Duplicate</button>
        <button className="btn sm" onClick={() => saveBlob(new Blob([JSON.stringify({ name, graph: clean(nodes, edges) }, null, 2)], { type: 'application/json' }), `${name}.workflow.json`)}><Download size={13} />Export</button>
        <label className="btn sm"><Upload size={13} />Import<input hidden type="file" accept="application/json" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { const j = JSON.parse(await f.text()); await createFrom(j.name || 'Imported', j.graph); } catch { toast('Not a valid workflow file', true); } }} /></label>
        <button className="btn sm" onClick={() => { setNodes((ns) => layout(ns, edges)); setTimeout(() => flow.fitView({ padding: '8%' }), 250); }}><LayoutGrid size={13} />Auto-layout</button>
        <select aria-label="Version history" value="" style={{ width: 'auto' }} onChange={(e) => { const v = wf.versions[+e.target.value]; if (v) { load(wf, v.graph); toast('Version loaded. Save to keep it.'); } }}><option value="">History ({wf?.versions.length || 0})</option>{wf?.versions.map((v: any, i: number) => <option key={i} value={i}>{when(v.at)} · {v.by}</option>)}</select>
        <button className="btn sm danger" disabled={!can('workflow.write') || wfId === 'wf_default'} onClick={async () => { if (await confirm('Delete this workflow?')) { if (await run(() => api(`/workflows/${wfId}`, 'DELETE'), 'Deleted')) { loaded.current = ''; setWf(''); } } }}><Trash2 size={13} />Delete</button>
      </div>
      <div className="flex gap-1.5 flex-wrap mb-2" aria-label="Node palette">{TYPES.map(([t, l]) => <button key={t} className="btn sm" draggable onDragStart={(e) => e.dataTransfer.setData('node', t)} onClick={() => addNode(t)}>+ {l}</button>)}</div>
      <div className="grid gap-3 xl:grid-cols-[1fr_320px] items-start">
        <div className="glass flow-wrap" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const t = e.dataTransfer.getData('node'); if (t) addNode(t, flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })); }}>
          <ReactFlow nodes={shown} edges={shownEdges} nodeTypes={nodeTypes} forceColorMode="dark" minZoom={0.15}
            onNodesChange={onNodes} onEdgesChange={onEdges}
            onConnect={(c) => { setEdges((es) => addEdge({ ...c, id: 'e' + Math.random().toString(36).slice(2, 8), ...edgeStyle }, es)); }}
            onNodeClick={(_, n) => setSel(n.id)} onPaneClick={() => setSel('')} deleteKeyCode={['Delete', 'Backspace']} style={{ background: 'transparent' }}>
            <Background gap={22} color="#2b3a6b" /><Controls /><MiniMap pannable zoomable nodeColor="#3b82f6" />
          </ReactFlow>
        </div>
        <div className="space-y-3 min-w-0">
          <Card title="Run">
            <div className="space-y-2">
              <ProjectSelect value={projectId} onChange={(v) => { setProject(v); setCreative(''); }} />
              <select aria-label="Creative" value={creativeId} onChange={(e) => setCreative(e.target.value)}><option value="">Copy only (no design/video)</option>{creatives?.filter((c) => c.projectId === projectId).map((c) => <option key={c.id} value={c.id}>{c.kind}: {c.name}</option>)}</select>
              <label className="flex gap-2 text-xs"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />Allow agent nodes to use paid AI in this run</label>
              <div className="flex gap-2"><button className="btn primary" disabled={!projectId || !wfId || !can('run')} onClick={start}><Play size={14} />Run workflow</button>{activeRun && ['running', 'waiting_approval'].includes(activeRun.status) && <button className="btn danger" onClick={() => run(() => api(`/runs/${activeRun.id}/stop`, 'POST', {}), 'Stopped')}><Square size={13} />Stop</button>}</div>
            </div>
          </Card>
          {node && <Card title="Node settings" action={<button className="btn sm icon danger" aria-label="Delete node" onClick={() => { setNodes((ns) => ns.filter((n) => n.id !== sel)); setEdges((es) => es.filter((e) => e.source !== sel && e.target !== sel)); setSel(''); }}><Trash2 size={12} /></button>}>
            <div className="space-y-2">
              <Field label="Label"><input value={node.data.label} onChange={(e) => patch({ label: e.target.value })} /></Field>
              {node.type === 'generate' && <><Field label="Agent"><select value={node.data.config.agent || 'writer'} onChange={(e) => cfg('agent', e.target.value)}>{agents?.agents.map((a: any) => <option key={a.key} value={a.key}>{a.name}</option>)}</select></Field><Field label="Prompt"><textarea value={node.data.config.prompt || ''} onChange={(e) => cfg('prompt', e.target.value)} /></Field></>}
              {node.type === 'condition' && <><Field label="Project field"><select value={node.data.config.field || ''} onChange={(e) => cfg('field', e.target.value)}><option value="">Choose…</option>{['category', 'country', 'status'].map((x) => <option key={x}>{x}</option>)}</select></Field><Field label="Equals"><input value={node.data.config.equals || ''} onChange={(e) => cfg('equals', e.target.value)} /></Field></>}
              {node.type === 'api' && <Field label="Public URL (GET)"><input value={node.data.config.url || ''} onChange={(e) => cfg('url', e.target.value)} placeholder="https://" /></Field>}
              {node.type === 'webhook' && <p className="muted text-xs m-0">Sends the approved copy pack to the webhook in Integrations. Requires an approval node first.</p>}
              {['generate', 'api', 'webhook', 'input', 'output'].includes(node.type!) ? <Field label="Retries on error (0–5)"><input type="number" min={0} max={5} value={node.data.config.retries || 0} onChange={(e) => cfg('retries', +e.target.value)} /></Field> : <p className="muted text-xs m-0">Gates never retry or override. Connect the red bottom handle to handle failure.</p>}
            </div>
          </Card>}
          <Card title="Live execution log" action={activeRun && <Badge s={activeRun.status} />}>
            <select aria-label="Run history" className="mb-2" value={runId} onChange={(e) => setRun(e.target.value)}><option value="">Run history…</option>{data?.runs.filter((r: any) => r.workflowId === wfId).map((r: any) => <option key={r.id} value={r.id}>{when(r.created)} · {r.status}</option>)}</select>
            {activeRun?.reason && <p className="badge bad !whitespace-normal !rounded-lg">{activeRun.reason}</p>}
            {activeRun?.status === 'waiting_approval' && <p><a className="btn sm" href="#/reviews">Open approval queue</a></p>}
            <div className="max-h-72 overflow-auto font-mono text-[11px] space-y-1" role="log">{activeRun?.logs.map((l: any, i: number) => <div key={i} style={{ color: l.level === 'error' ? '#fca5a5' : l.level === 'success' ? '#6ee7b7' : l.level === 'warn' ? '#fcd34d' : 'var(--muted)' }}>{new Date(l.at).toLocaleTimeString()} {l.message}</div>) || <span className="muted">Run a workflow to see logs.</span>}</div>
          </Card>
        </div>
      </div>
    </>
  );
}
export default function Whiteboard({ args }: { args: string[] }) {
  return <ReactFlowProvider><Editor initialId={args[0]} /></ReactFlowProvider>;
}
