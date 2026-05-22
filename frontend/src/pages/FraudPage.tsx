import React, { useState, useEffect } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
  PieChart, Pie, Legend,
} from 'recharts';
import { AlertTriangle, CheckCircle2, TrendingUp, Clock, DollarSign, Calendar, Users, Shield, ShieldAlert, Network, ZoomIn, ZoomOut } from 'lucide-react';
import api from '../services/api';
import type { Engagement, BenfordResult } from '../types';
import { Spinner } from '../components/ui/Spinner';
import { EmptyState } from '../components/ui/EmptyState';
import { AIBadge } from '../components/ui/AIBadge';
import clsx from 'clsx';

const BENFORD_EXPECTED = [
  { digit: '1', expected: 30.1 }, { digit: '2', expected: 17.6 },
  { digit: '3', expected: 12.5 }, { digit: '4', expected: 9.7 },
  { digit: '5', expected: 7.9 },  { digit: '6', expected: 6.7 },
  { digit: '7', expected: 5.8 },  { digit: '8', expected: 5.1 },
  { digit: '9', expected: 4.6 },
];

const RISK_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#3b82f6', '#8b5cf6'];

// ---------- Money-Flow & Entity Graph (pure SVG, no external libs) ----------
type EntityKind = 'corp' | 'trust' | 'indiv' | 'bank';
type GraphNode = { id: string; label: string; sub?: string; kind: EntityKind; x: number; y: number };
type GraphEdge = { from: string; to: string; label: string; risky?: boolean };

const ENTITY_FILL: Record<EntityKind, string> = {
  corp: '#3b82f6',
  trust: '#a855f7',
  indiv: '#22c55e',
  bank: '#9ca3af',
};
const ENTITY_LABEL: Record<EntityKind, string> = {
  corp: 'Corporation',
  trust: 'Trust',
  indiv: 'Individual',
  bank: 'Bank',
};

const MONEY_FLOW_NODES: GraphNode[] = [
  { id: 'parent',    label: 'Parent Co',           sub: 'NYSE: ACME',         kind: 'corp',  x: 300, y: 60 },
  { id: 'bvi',       label: 'BVI Affiliate',       sub: 'Offshore SPV',       kind: 'corp',  x: 90,  y: 170 },
  { id: 'rpt',       label: 'Related-Party Trust', sub: 'Beneficiary: CEO',   kind: 'trust', x: 510, y: 170 },
  { id: 'gp',        label: 'Founder GP',          sub: 'Controls 51%',       kind: 'indiv', x: 300, y: 210 },
  { id: 'audcom',    label: 'Audit Committee',     sub: '3 directors',        kind: 'indiv', x: 90,  y: 320 },
  { id: 'auditor',   label: 'External Auditor',    sub: 'Big-4 Engagement',   kind: 'corp',  x: 300, y: 350 },
  { id: 'bankA',     label: 'Bank A',              sub: 'Primary lender',     kind: 'bank',  x: 510, y: 320 },
  { id: 'bankB',     label: 'Bank B',              sub: 'Offshore custody',   kind: 'bank',  x: 90,  y: 60  },
];

const MONEY_FLOW_EDGES: GraphEdge[] = [
  { from: 'parent', to: 'bvi',     label: '$8.5M dividend',    risky: true  },
  { from: 'gp',     to: 'parent',  label: 'owns 51%'                       },
  { from: 'parent', to: 'rpt',     label: 'related-party loan', risky: true },
  { from: 'rpt',    to: 'gp',      label: 'beneficiary',        risky: true },
  { from: 'auditor',to: 'parent',  label: 'audits'                          },
  { from: 'audcom', to: 'auditor', label: 'oversees'                        },
  { from: 'bankA',  to: 'parent',  label: 'lends $40M'                      },
  { from: 'bankB',  to: 'bvi',     label: 'custodies funds',    risky: true },
];

function MoneyFlowGraph() {
  const [zoom, setZoom] = React.useState(1);
  const viewW = 600;
  const viewH = 400;
  const baseW = 600;
  const baseH = 410;
  const vbW = baseW / zoom;
  const vbH = baseH / zoom;
  const vbX = (baseW - vbW) / 2;
  const vbY = (baseH - vbH) / 2;

  const nodeById = (id: string) => MONEY_FLOW_NODES.find((n) => n.id === id)!;
  const nodeR = 34;

  // Arrow endpoint trimmed to node circle perimeter so it doesn't disappear under the node
  const trim = (x1: number, y1: number, x2: number, y2: number, r: number) => {
    const dx = x2 - x1, dy = y2 - y1;
    const d = Math.hypot(dx, dy) || 1;
    return { x: x2 - (dx / d) * r, y: y2 - (dy / d) * r };
  };

  return (
    <div className="card p-5 bg-slate-900 border border-slate-700 text-slate-100">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Network className="w-4 h-4 text-indigo-400" />
          <h3 className="font-semibold text-slate-100">Entity & Money-Flow Graph</h3>
          <span className="text-xs text-slate-400 ml-2">related-party + offshore exposure map</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2, +(z + 0.2).toFixed(2)))}
            className="p-1.5 rounded border border-slate-600 hover:bg-slate-800 text-slate-200"
            title="Zoom in"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(2)))}
            className="p-1.5 rounded border border-slate-600 hover:bg-slate-800 text-slate-200"
            title="Zoom out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs text-slate-400 ml-1 w-10 text-right">{Math.round(zoom * 100)}%</span>
        </div>
      </div>

      <div className="w-full overflow-hidden rounded-lg border border-slate-700 bg-slate-950">
        <svg
          viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
          width="100%"
          height={viewH}
          style={{ display: 'block' }}
        >
          <defs>
            <marker id="arrow-norm" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="#94a3b8" />
            </marker>
            <marker id="arrow-risk" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="#ef4444" />
            </marker>
            <pattern id="grid-mf" width="30" height="30" patternUnits="userSpaceOnUse">
              <path d="M 30 0 L 0 0 0 30" fill="none" stroke="#1e293b" strokeWidth="0.5" />
            </pattern>
          </defs>

          <rect x={vbX} y={vbY} width={vbW} height={vbH} fill="url(#grid-mf)" />

          {/* Edges */}
          {MONEY_FLOW_EDGES.map((e, i) => {
            const a = nodeById(e.from);
            const b = nodeById(e.to);
            const end = trim(a.x, a.y, b.x, b.y, nodeR + 2);
            const start = trim(b.x, b.y, a.x, a.y, nodeR + 2);
            const mx = (start.x + end.x) / 2;
            const my = (start.y + end.y) / 2;
            const stroke = e.risky ? '#ef4444' : '#94a3b8';
            const dash = e.risky ? '6 4' : undefined;
            return (
              <g key={i}>
                <line
                  x1={start.x} y1={start.y} x2={end.x} y2={end.y}
                  stroke={stroke} strokeWidth={e.risky ? 2 : 1.5}
                  strokeDasharray={dash}
                  markerEnd={e.risky ? 'url(#arrow-risk)' : 'url(#arrow-norm)'}
                  opacity={0.9}
                >
                  <title>{`${a.label} → ${b.label}: ${e.label}${e.risky ? ' (RISKY)' : ''}`}</title>
                </line>
                <rect
                  x={mx - e.label.length * 3.4 - 4} y={my - 9}
                  width={e.label.length * 6.8 + 8} height={16}
                  rx={3} ry={3}
                  fill="#0f172a" stroke={e.risky ? '#ef4444' : '#475569'} strokeWidth="0.75"
                  opacity={0.95}
                />
                <text
                  x={mx} y={my + 3}
                  textAnchor="middle"
                  fontSize="10"
                  fill={e.risky ? '#fca5a5' : '#cbd5e1'}
                  style={{ pointerEvents: 'none', fontFamily: 'ui-sans-serif, system-ui' }}
                >
                  {e.label}
                </text>
              </g>
            );
          })}

          {/* Nodes */}
          {MONEY_FLOW_NODES.map((n) => (
            <g key={n.id} style={{ cursor: 'pointer' }}>
              <title>{`${n.label} — ${ENTITY_LABEL[n.kind]}${n.sub ? ' · ' + n.sub : ''}`}</title>
              <circle
                cx={n.x} cy={n.y} r={nodeR}
                fill={ENTITY_FILL[n.kind]}
                stroke="#0f172a" strokeWidth="2"
                opacity={0.92}
              />
              <text
                x={n.x} y={n.y - 2}
                textAnchor="middle" fontSize="10.5" fontWeight={600}
                fill="#ffffff"
                style={{ fontFamily: 'ui-sans-serif, system-ui' }}
              >
                {n.label}
              </text>
              {n.sub && (
                <text
                  x={n.x} y={n.y + 11}
                  textAnchor="middle" fontSize="8.5"
                  fill="#e2e8f0"
                  style={{ fontFamily: 'ui-sans-serif, system-ui' }}
                >
                  {n.sub}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">
        {(Object.keys(ENTITY_FILL) as EntityKind[]).map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full inline-block border border-slate-900" style={{ background: ENTITY_FILL[k] }} />
            {ENTITY_LABEL[k]}
          </span>
        ))}
        <span className="flex items-center gap-1.5 ml-2">
          <span className="inline-block w-6 border-t-2 border-dashed border-red-500" />
          Risky edge (related-party / offshore)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-6 border-t-2 border-slate-400" />
          Normal flow
        </span>
        <span className="ml-auto text-slate-500">Hover nodes &amp; edges for details</span>
      </div>
    </div>
  );
}
// ---------- end Money-Flow Graph ----------


export function FraudPage() {
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [selectedEngId, setSelectedEngId] = useState('');
  const [benfordResult, setBenfordResult] = useState<BenfordResult | null>(null);
  const [duplicates, setDuplicates] = useState<any>(null);
  const [splits, setSplits] = useState<any>(null);
  const [riskIndicators, setRiskIndicators] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [threshold, setThreshold] = useState(10000);

  useEffect(() => {
    api.get<Engagement[]>('/engagements').then((r) => setEngagements(r.data));
  }, []);

  const [analysisStep, setAnalysisStep] = useState('');

  const runAnalysis = async () => {
    if (!selectedEngId) return;
    setLoading(true);
    setBenfordResult(null); setDuplicates(null); setSplits(null); setRiskIndicators(null);
    try {
      setAnalysisStep('Running Benford\'s Law analysis...');
      const benford = await api.get<BenfordResult>(`/fraud/${selectedEngId}/benford`);
      setBenfordResult(benford.data);

      setAnalysisStep('Scanning for duplicate and split payments...');
      const [dup, split] = await Promise.all([
        api.post(`/fraud/${selectedEngId}/duplicate-payments`),
        api.post(`/fraud/${selectedEngId}/split-payments?approval_threshold=${threshold}`),
      ]);
      setDuplicates(dup.data);
      setSplits(split.data);

      setAnalysisStep('Analyzing risk indicators and preparer concentration...');
      const risk = await api.get(`/fraud/${selectedEngId}/risk-indicators`);
      setRiskIndicators(risk.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
      setAnalysisStep('');
    }
  };

  const chartData = benfordResult?.digit_distribution
    ? Object.entries(benfordResult.digit_distribution).map(([digit, vals]: [string, any]) => ({
        digit,
        observed: Math.round(vals.observed * 100 * 10) / 10,
        expected: BENFORD_EXPECTED.find((b) => b.digit === digit)?.expected ?? 0,
        deviation: vals.deviation,
      }))
    : [];

  const preparerData = riskIndicators?.preparer_concentration?.slice(0, 6).map((p: any) => ({
    name: p.name,
    count: p.count,
    amount: Math.round(p.total_amount),
  })) ?? [];

  const totalRiskFlags =
    (duplicates?.duplicate_groups ?? 0) +
    (splits?.split_patterns ?? 0) +
    (riskIndicators?.round_amount_count ?? 0) +
    (riskIndicators?.weekend_count ?? 0) +
    (riskIndicators?.late_period_count ?? 0) +
    (riskIndicators?.vague_count ?? 0) +
    (benfordResult?.deviates ? 1 : 0);

  const overallRisk = totalRiskFlags >= 10 ? 'high' : totalRiskFlags >= 5 ? 'medium' : 'low';
  const riskColor = { high: 'text-red-600 bg-red-50 border-red-200', medium: 'text-amber-600 bg-amber-50 border-amber-200', low: 'text-green-600 bg-green-50 border-green-200' }[overallRisk];

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">Fraud Indicators & Benford's Law</h1>
            <AIBadge model="benford" />
            <AIBadge model="gpt-4.1" label="Narrative AI" />
          </div>
          <p className="text-gray-500 text-sm">PCAOB AS 2315 — Chi-square goodness-of-fit test · AI-narrated risk findings</p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={selectedEngId}
            onChange={(e) => { setSelectedEngId(e.target.value); setBenfordResult(null); setDuplicates(null); setSplits(null); setRiskIndicators(null); }}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="">Select engagement...</option>
            {engagements.map((e) => (
              <option key={e.id} value={e.id}>{e.client_name}</option>
            ))}
          </select>
          <div className="flex items-center gap-1 border border-gray-300 rounded-lg px-3 py-2">
            <span className="text-xs text-gray-500">Threshold $</span>
            <input
              type="number"
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-20 text-sm outline-none"
              min={1000}
              step={1000}
            />
          </div>
          <button
            onClick={runAnalysis}
            disabled={!selectedEngId || loading}
            className="btn-primary flex items-center gap-2"
          >
            {loading ? <Spinner size="sm" /> : <TrendingUp className="w-4 h-4" />}
            Run Analysis
          </button>
        </div>
      </div>

      {loading && (
        <div className="card p-6 mb-4 bg-blue-50 border border-blue-200">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 rounded-full border-2 border-blue-300 border-t-blue-600 animate-spin flex-shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-blue-800">{analysisStep || 'Running fraud analysis...'}</p>
              <div className="w-full bg-blue-200 rounded-full h-1.5 mt-2 overflow-hidden">
                <div className="bg-blue-600 h-1.5 rounded-full animate-pulse" style={{ width: '70%' }} />
              </div>
              <p className="text-xs text-blue-600 mt-1">AI is analyzing journal entries for fraud indicators per PCAOB AS 2315</p>
            </div>
          </div>
        </div>
      )}

      {benfordResult && !loading && (
        <div className="space-y-6">
          {/* Overall Risk Score */}
          <div className={clsx('card p-4 border flex items-center justify-between', riskColor)}>
            <div className="flex items-center gap-3">
              <Shield className="w-6 h-6" />
              <div>
                <p className="font-semibold text-sm">Overall Fraud Risk Assessment</p>
                <p className="text-xs opacity-75">{totalRiskFlags} risk flag{totalRiskFlags !== 1 ? 's' : ''} detected across {riskIndicators?.total_entries ?? 0} journal entries</p>
              </div>
            </div>
            <span className="text-lg font-bold uppercase tracking-wide">{overallRisk} risk</span>
          </div>

          {/* Money-Flow & Entity Graph */}
          <MoneyFlowGraph />

          {/* Benford Summary */}
          <div className={`card p-5 border-l-4 ${benfordResult.deviates ? 'border-l-red-500' : 'border-l-green-500'}`}>
            <div className="flex items-center gap-3 mb-3">
              {benfordResult.deviates
                ? <AlertTriangle className="w-5 h-5 text-red-500" />
                : <CheckCircle2 className="w-5 h-5 text-green-500" />}
              <h3 className="font-semibold text-gray-900">Benford's Law Analysis — {benfordResult.n} Transactions</h3>
            </div>
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div>
                <p className="text-gray-500">Chi-Square Statistic</p>
                {benfordResult.sufficient_data
                  ? <p className="font-bold text-gray-900 text-xl">{benfordResult.chi_square?.toFixed(4)}</p>
                  : <p className="font-medium text-amber-600">N/A — need ≥30 ({benfordResult.n} found)</p>}
              </div>
              <div>
                <p className="text-gray-500">P-Value</p>
                {benfordResult.sufficient_data
                  ? <p className="font-bold text-gray-900 text-xl">{benfordResult.p_value?.toFixed(6)}</p>
                  : <p className="font-medium text-amber-600">Insufficient data</p>}
              </div>
              <div>
                <p className="text-gray-500">Verdict</p>
                <p className={`font-bold text-xl ${benfordResult.deviates ? 'text-red-600' : 'text-green-600'}`}>
                  {benfordResult.deviates ? 'DEVIATION DETECTED' : 'Conforms to Benford\'s Law'}
                </p>
              </div>
            </div>
          </div>

          {/* Benford Chart */}
          {chartData.length > 0 && (
            <div className="card p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-gray-900">First-Digit Distribution vs. Expected (Benford)</h3>
                <div className="flex items-center gap-4 text-xs">
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-blue-500 inline-block" />Actual Distribution</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-gray-300 inline-block" />Expected (Benford)</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-red-500 inline-block" />Significant Deviation</span>
                </div>
              </div>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={chartData} barGap={4}>
                  <XAxis dataKey="digit" label={{ value: 'First Digit', position: 'insideBottom', offset: -5 }} />
                  <YAxis unit="%" />
                  <Tooltip formatter={(val: any) => `${val}%`} />
                  <Bar dataKey="observed" name="Actual %" radius={[4, 4, 0, 0]}>
                    {chartData.map((entry, i) => (
                      <Cell key={i} fill={Math.abs(entry.deviation) > 0.05 ? '#ef4444' : '#3b82f6'} />
                    ))}
                  </Bar>
                  <Bar dataKey="expected" name="Expected (Benford) %" fill="#d1d5db" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
              <p className="text-xs text-gray-400 mt-2 text-center">Red bars indicate statistically significant deviation from Benford's Law expected distribution</p>
            </div>
          )}

          {/* 4-column indicator grid */}
          <div className="grid grid-cols-2 gap-4">
            {/* Duplicate Payments */}
            {duplicates && (
              <div className="card p-5">
                <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-orange-500" />
                  Duplicate Payments
                </h3>
                <p className="text-3xl font-bold text-orange-600">{duplicates.duplicate_groups}</p>
                <p className="text-sm text-gray-500 mb-3">groups from {duplicates.total_entries} entries</p>
                <div className="space-y-1">
                  {duplicates.duplicates?.slice(0, 4).map((d: any, i: number) => (
                    <div key={i} className="p-2 bg-orange-50 rounded text-xs flex justify-between">
                      <span className="truncate">{d.vendor || 'N/A'}</span>
                      <span className="font-medium ml-2">${Number(d.amount || 0).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Split Payments */}
            {splits && (
              <div className="card p-5">
                <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-red-500" />
                  Split Payments
                </h3>
                <p className="text-3xl font-bold text-red-600">{splits.split_patterns}</p>
                <p className="text-sm text-gray-500 mb-3">patterns below ${Number(splits.approval_threshold || 0).toLocaleString()} threshold</p>
                <div className="space-y-1">
                  {splits.splits?.slice(0, 4).map((s: any, i: number) => (
                    <div key={i} className="p-2 bg-red-50 rounded text-xs flex justify-between">
                      <span className="truncate">{s.vendor}</span>
                      <span className="font-medium ml-2">{s.entry_count}× · ${Number(s.total_amount || 0).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Round Amounts */}
            {riskIndicators && (
              <div className="card p-5">
                <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-purple-500" />
                  Round Amounts
                  <span className="ml-auto text-xs text-gray-400">divisible by $1,000</span>
                </h3>
                <p className="text-3xl font-bold text-purple-600">{riskIndicators.round_amount_count}</p>
                <p className="text-sm text-gray-500 mb-3">round-number entries (potential management override)</p>
                <div className="space-y-1">
                  {riskIndicators.round_amounts?.slice(0, 4).map((r: any, i: number) => (
                    <div key={i} className="p-2 bg-purple-50 rounded text-xs flex justify-between">
                      <span className="truncate">{r.je_number} · {r.description}</span>
                      <span className="font-medium ml-2">${Number(r.amount).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Vague Descriptions */}
            {riskIndicators && (
              <div className="card p-5">
                <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  Vague Descriptions
                </h3>
                <p className="text-3xl font-bold text-amber-600">{riskIndicators.vague_count}</p>
                <p className="text-sm text-gray-500 mb-3">entries with non-specific descriptions</p>
                <div className="space-y-1">
                  {riskIndicators.vague_entries?.slice(0, 4).map((v: any, i: number) => (
                    <div key={i} className="p-2 bg-amber-50 rounded text-xs flex justify-between">
                      <span className="truncate">{v.je_number} · {v.description}</span>
                      <span className="font-medium ml-2">${Number(v.amount).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Weekend + Late Period row */}
          {riskIndicators && (
            <div className="grid grid-cols-2 gap-4">
              {/* Weekend Postings */}
              <div className="card p-5">
                <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-500" />
                  Weekend Postings
                </h3>
                <p className="text-3xl font-bold text-blue-600">{riskIndicators.weekend_count}</p>
                <p className="text-sm text-gray-500 mb-3">entries posted on Saturday or Sunday</p>
                <div className="space-y-1">
                  {riskIndicators.weekend_entries?.slice(0, 4).map((w: any, i: number) => (
                    <div key={i} className="p-2 bg-blue-50 rounded text-xs flex justify-between">
                      <span className="truncate">{w.je_number} · {w.date}</span>
                      <span className="font-medium ml-2">${Number(w.amount).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Late Period Entries */}
              <div className="card p-5">
                <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-indigo-500" />
                  Late Period Entries
                </h3>
                <p className="text-3xl font-bold text-indigo-600">{riskIndicators.late_period_count}</p>
                <p className="text-sm text-gray-500 mb-3">entries in last 3 days of quarter</p>
                <div className="space-y-1">
                  {riskIndicators.late_period_entries?.slice(0, 4).map((l: any, i: number) => (
                    <div key={i} className="p-2 bg-indigo-50 rounded text-xs flex justify-between">
                      <span className="truncate">{l.je_number} · {l.date}</span>
                      <span className="font-medium ml-2">${Number(l.amount).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Preparer Concentration */}
          {preparerData.length > 0 && (
            <div className="card p-5">
              <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <Users className="w-4 h-4 text-gray-500" />
                Preparer Concentration Analysis
              </h3>
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <p className="text-xs text-gray-500 mb-2 uppercase tracking-wide">By Entry Count</p>
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart data={preparerData} layout="vertical">
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                      <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={110} />
                      <Tooltip formatter={(v: any) => [v, 'Entries']} />
                      <Bar dataKey="count" name="Entries" radius={[0, 4, 4, 0]}>
                        {preparerData.map((_: any, i: number) => (
                          <Cell key={i} fill={RISK_COLORS[i % RISK_COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div>
                  <p className="text-xs text-gray-500 mb-2 uppercase tracking-wide">By Total Amount ($)</p>
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart data={preparerData} layout="vertical">
                      <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => `$${(v/1000).toFixed(0)}k`} />
                      <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={110} />
                      <Tooltip formatter={(v: any) => [`$${Number(v).toLocaleString()}`, 'Total Amount']} />
                      <Bar dataKey="amount" name="Total Amount" radius={[0, 4, 4, 0]}>
                        {preparerData.map((_: any, i: number) => (
                          <Cell key={i} fill={RISK_COLORS[i % RISK_COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {!benfordResult && !loading && !selectedEngId && (
        <EmptyState
          icon={ShieldAlert}
          title="Select an engagement to run fraud analysis"
          description="Choose an audit engagement from the dropdown, then click Run Analysis. AuditLens AI applies Benford's Law, detects duplicate and split payments, flags round amounts, vague descriptions, weekend and late-period postings, and analyses preparer concentration."
        />
      )}

      {!benfordResult && !loading && selectedEngId && (
        <EmptyState
          icon={TrendingUp}
          title="Ready to run fraud detection"
          description="Click Run Analysis to start the full fraud indicator scan. The AI will apply Benford's Law chi-square test and check for duplicate payments, split payments, round amounts, and suspicious posting patterns per PCAOB AS 2315."
          action={{ label: 'Run Analysis Now', onClick: runAnalysis }}
        />
      )}
    </div>
  );
}
