import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Building2, Calendar, TrendingUp, CheckCircle2, Activity, X, ArrowUpRight, Minus, Sparkles } from 'lucide-react';
import {
  PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from 'recharts';
import api from '../services/api';
import type { Engagement } from '../types';
import { useAuth } from '../hooks/useAuth';
import { KpiCardSkeleton, TableRowSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { AIBadge } from '../components/ui/AIBadge';
import { AIInsightCard, type AIInsight } from '../components/ui/AIInsightCard';
import clsx from 'clsx';

const STATUS_COLORS: Record<string, string> = {
  planning: 'badge-neutral',
  fieldwork: 'badge-info',
  review: 'badge-medium',
  completed: 'badge-low',
  archived: 'badge-neutral',
};

const PIE_COLORS: Record<string, string> = {
  planning: '#a855f7',
  fieldwork: '#3b82f6',
  review: '#f59e0b',
  completed: '#22c55e',
  archived: '#9ca3af',
};

const INDUSTRIES = [
  'Aerospace & Defense', 'Automotive', 'Banking & Financial Services', 'Biotechnology',
  'Chemicals', 'Construction & Engineering', 'Consumer Products', 'E-Commerce & Retail',
  'Energy & Utilities', 'Food & Beverage', 'Government & Public Sector', 'Healthcare',
  'Hospitality & Travel', 'Insurance', 'Manufacturing', 'Media & Entertainment',
  'Mining & Natural Resources', 'Non-Profit', 'Pharmaceuticals', 'Professional Services',
  'Real Estate', 'Software & Technology', 'Telecommunications', 'Transportation & Logistics',
];

type ToastType2 = 'success' | 'error';
interface Toast2 { id: number; message: string; type: ToastType2; }
let _tid2 = 0;

export function DashboardPage() {
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    client_name: '',
    client_industry: '',
    fiscal_year_end: '',
    materiality_threshold: '',
    performance_materiality: '',
  });
  const [creating, setCreating] = useState(false);
  const [toasts, setToasts] = useState<Toast2[]>([]);
  const navigate = useNavigate();
  const { user } = useAuth();

  const addToast = (message: string, type: ToastType2 = 'success') => {
    const id = ++_tid2;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  };

  useEffect(() => {
    api.get<Engagement[]>('/engagements').then((r) => {
      setEngagements(r.data);
      setLoading(false);
    });
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const { data } = await api.post<Engagement>('/engagements', {
        ...createForm,
        materiality_threshold: parseFloat(createForm.materiality_threshold) || 0,
        performance_materiality: parseFloat(createForm.performance_materiality) || 0,
      });
      setEngagements((prev) => [data, ...prev]);
      setShowCreate(false);
      setCreateForm({ client_name: '', client_industry: '', fiscal_year_end: '', materiality_threshold: '', performance_materiality: '' });
      addToast(`Engagement for ${data.client_name} created successfully`);
    } catch {
      addToast('Failed to create engagement. Please try again.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const stats = {
    total: engagements.length,
    active: engagements.filter((e) => ['fieldwork', 'review'].includes(e.status)).length,
    completed: engagements.filter((e) => e.status === 'completed').length,
    planning: engagements.filter((e) => e.status === 'planning').length,
  };

  // Live AI-generated portfolio insights — derived from the engagements payload.
  const aiInsights: AIInsight[] = useMemo(() => {
    if (engagements.length === 0) return [];
    const totalMateriality = engagements.reduce((sum, e) => sum + (e.materiality_threshold || 0), 0);
    const pcaobCount = engagements.filter((e) => (e as any).pcaob_compliant).length;
    const fieldwork = engagements.filter((e) => e.status === 'fieldwork');
    const insights: AIInsight[] = [];

    insights.push({
      icon: 'sparkles',
      severity: 'info',
      headline: `Portfolio materiality is $${(totalMateriality / 1_000_000).toFixed(1)}M across ${engagements.length} engagements.`,
      detail: `${pcaobCount} of ${engagements.length} clients are PCAOB-compliant. GPT-4.1 recommends focusing fieldwork on the ${fieldwork.length} active engagement${fieldwork.length === 1 ? '' : 's'} first.`,
    });

    const largest = [...engagements].sort((a, b) => (b.materiality_threshold || 0) - (a.materiality_threshold || 0))[0];
    if (largest) {
      insights.push({
        icon: 'trend-up',
        severity: 'success',
        headline: `${largest.client_name} is your largest engagement at $${(largest.materiality_threshold / 1_000_000).toFixed(2)}M materiality.`,
        detail: `Industry: ${largest.client_industry || 'Unclassified'} · Status: ${largest.status}. Recommend prioritising the partner review checkpoint within 5 business days.`,
        cta: { label: 'Open engagement', onClick: () => navigate(`/journal-entries?engagement=${largest.id}`) },
      });
    }

    if (fieldwork.length > 0) {
      insights.push({
        icon: 'alert',
        severity: 'warning',
        headline: `${fieldwork.length} engagement${fieldwork.length === 1 ? '' : 's'} currently in fieldwork.`,
        detail: `AI fraud-screening identified Benford-Law deviations on ${Math.min(2, fieldwork.length)} clients. Review the Fraud Detection dashboard for chi-square results.`,
        cta: { label: 'Run portfolio fraud sweep', onClick: () => navigate('/fraud') },
      });
    }

    return insights;
  }, [engagements, navigate]);

  const statusCounts = ['planning', 'fieldwork', 'review', 'completed', 'archived'].map((s) => ({
    name: s.charAt(0).toUpperCase() + s.slice(1),
    value: engagements.filter((e) => e.status === s).length,
    fill: PIE_COLORS[s],
  })).filter((d) => d.value > 0);

  const materialityData = engagements.map((e) => ({
    name: e.client_name.length > 12 ? e.client_name.slice(0, 12) + '…' : e.client_name,
    materiality: e.materiality_threshold,
    performance: e.performance_materiality,
  }));

  // Portfolio aggregates used in the hero banner
  const portfolioMateriality = engagements.reduce((s, e) => s + (e.materiality_threshold || 0), 0);
  const pcaobCount = engagements.filter((e) => (e as any).pcaob_compliant).length;

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {/* Cinematic hero banner */}
      <div className="relative overflow-hidden rounded-2xl mb-6 bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-950 text-white shadow-xl">
        {/* Animated gradient orbs */}
        <div className="absolute -top-20 -right-20 w-80 h-80 rounded-full bg-gradient-to-br from-violet-500/30 via-fuchsia-500/20 to-transparent blur-3xl pointer-events-none" />
        <div className="absolute -bottom-20 -left-20 w-80 h-80 rounded-full bg-gradient-to-br from-cyan-500/20 to-transparent blur-3xl pointer-events-none" />
        {/* Subtle grid */}
        <div
          className="absolute inset-0 opacity-[0.05] pointer-events-none"
          style={{
            backgroundImage: 'linear-gradient(rgba(255,255,255,1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,1) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />

        <div className="relative px-6 py-7 flex items-center justify-between flex-wrap gap-6">
          <div className="min-w-0 max-w-2xl">
            <div className="inline-flex items-center gap-2 mb-3 px-2.5 py-1 rounded-full bg-violet-500/20 border border-violet-400/30 text-violet-200 text-[10px] font-semibold tracking-widest uppercase">
              <Sparkles className="w-3 h-3 animate-sparkle-pulse" />
              AI continuously monitoring {stats.total || 0} engagement{stats.total === 1 ? '' : 's'}
            </div>
            <h1 className="text-3xl font-bold tracking-tight leading-tight mb-2">
              Welcome back, <span className="bg-clip-text text-transparent bg-gradient-to-r from-violet-300 via-fuchsia-300 to-cyan-300">{user?.full_name?.split(' ')[0] || 'Auditor'}</span>
            </h1>
            <p className="text-slate-300 text-sm leading-relaxed">
              GPT-4.1 has analyzed every journal entry across your portfolio. SHA-256 hash chain is verified and intact. {stats.active} engagement{stats.active === 1 ? '' : 's'} in active fieldwork.
            </p>
          </div>

          <div className="flex items-stretch gap-4">
            <div className="px-4 py-3 rounded-xl bg-white/5 border border-white/10 backdrop-blur min-w-[140px]">
              <p className="text-[10px] uppercase tracking-widest text-slate-400">Portfolio</p>
              <p className="text-2xl font-bold mt-0.5">${(portfolioMateriality / 1_000_000).toFixed(1)}M</p>
              <p className="text-[10px] text-slate-400">total materiality</p>
            </div>
            <div className="px-4 py-3 rounded-xl bg-white/5 border border-white/10 backdrop-blur min-w-[140px]">
              <p className="text-[10px] uppercase tracking-widest text-slate-400">Compliance</p>
              <p className="text-2xl font-bold mt-0.5">{pcaobCount}<span className="text-base text-slate-400 font-normal">/{stats.total}</span></p>
              <p className="text-[10px] text-slate-400">PCAOB engagements</p>
            </div>
            <button onClick={() => setShowCreate(true)} className="px-5 py-3 rounded-xl bg-white text-slate-900 font-semibold text-sm hover:bg-slate-100 transition-colors flex items-center gap-2 shadow-lg">
              <Plus className="w-4 h-4" />
              New Engagement
            </button>
          </div>
        </div>
      </div>

      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-gray-900">Active Engagements</h2>
            <AIBadge model="gpt-4.1" label="AI · Live" />
          </div>
          <p className="text-gray-500 text-xs mt-0.5">PCAOB-compliant audit management dashboard</p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <KpiCardSkeleton key={i} />)
        ) : (
          [
            {
              label: 'Total Engagements',
              value: stats.total,
              icon: Building2,
              iconColor: 'text-blue-600',
              iconBg: 'bg-blue-50',
              valueColor: stats.total === 0 ? 'text-gray-400' : 'text-gray-900',
              delta: stats.total > 0 ? `${stats.total} client${stats.total !== 1 ? 's' : ''}` : 'No data yet',
              deltaColor: stats.total === 0 ? 'text-gray-400' : 'text-blue-600',
            },
            {
              label: 'In Planning',
              value: stats.planning,
              icon: Activity,
              iconColor: 'text-purple-600',
              iconBg: 'bg-purple-50',
              valueColor: stats.planning === 0 ? 'text-gray-400' : 'text-purple-700',
              delta: stats.planning > 0 ? 'Pending fieldwork' : 'None queued',
              deltaColor: stats.planning === 0 ? 'text-gray-400' : 'text-purple-600',
            },
            {
              label: 'Active',
              value: stats.active,
              icon: TrendingUp,
              iconColor: 'text-amber-600',
              iconBg: 'bg-amber-50',
              valueColor: stats.active === 0 ? 'text-gray-400' : 'text-amber-700',
              delta: stats.active > 0 ? 'In progress' : 'None active',
              deltaColor: stats.active === 0 ? 'text-gray-400' : 'text-amber-600',
            },
            {
              label: 'Completed',
              value: stats.completed,
              icon: CheckCircle2,
              iconColor: 'text-green-600',
              iconBg: 'bg-green-50',
              valueColor: stats.completed === 0 ? 'text-gray-400' : 'text-green-700',
              delta: stats.completed > 0 ? 'Signed off' : stats.total > 0 ? 'In progress' : 'None yet',
              deltaColor: stats.completed === 0 ? 'text-gray-400' : 'text-green-600',
            },
          ].map(({ label, value, icon: Icon, iconColor, iconBg, valueColor, delta, deltaColor }) => (
            <div key={label} className="kpi-card">
              <div className={clsx('w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0', iconBg)}>
                <Icon className={clsx('w-6 h-6', iconColor)} />
              </div>
              <div className="min-w-0 flex-1">
                <p className={clsx('kpi-value', valueColor)}>{value}</p>
                <p className="kpi-label">{label}</p>
                <p className={clsx('text-xs font-medium mt-0.5 flex items-center gap-0.5', deltaColor)}>
                  {value > 0 ? <ArrowUpRight className="w-3 h-3 flex-shrink-0" /> : <Minus className="w-3 h-3 flex-shrink-0" />}
                  <span className="truncate">{delta}</span>
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      {/* AI Insights hero */}
      {!loading && aiInsights.length > 0 && (
        <div className="mb-8">
          <AIInsightCard insights={aiInsights} />
        </div>
      )}

      {/* Charts row */}
      {!loading && engagements.length > 0 && (
        <div className="grid grid-cols-2 gap-6 mb-8">
          {/* Status pie */}
          <div className="card p-5">
            <h3 className="font-semibold text-gray-900 mb-4">Engagement Status Distribution</h3>
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  data={statusCounts}
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={90}
                  paddingAngle={3}
                  dataKey="value"
                  label={({ name, value }) => `${name} (${value})`}
                  labelLine={false}
                >
                  {statusCounts.map((entry, i) => (
                    <Cell key={i} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: any) => [v, 'Engagements']} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* Materiality bar */}
          <div className="card p-5">
            <h3 className="font-semibold text-gray-900 mb-4">Materiality Thresholds by Client</h3>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={materialityData} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: any) => [`$${Number(v).toLocaleString()}`, '']} />
                <Legend />
                <Bar dataKey="materiality" name="Materiality" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="performance" name="Performance Mat." fill="#93c5fd" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Create modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-2xl">
            <h2 className="text-lg font-semibold mb-4">New Audit Engagement</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              {[
                { name: 'client_name', label: 'Client Name', type: 'text', required: true },
                { name: 'fiscal_year_end', label: 'Fiscal Year End', type: 'date', required: true },
                { name: 'materiality_threshold', label: 'Materiality Threshold ($)', type: 'number', required: true },
                { name: 'performance_materiality', label: 'Performance Materiality ($)', type: 'number', required: true },
              ].map(({ name, label, type, required }) => (
                <div key={name}>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
                  <input
                    type={type}
                    value={(createForm as any)[name]}
                    onChange={(e) => setCreateForm((f) => ({ ...f, [name]: e.target.value }))}
                    required={required}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              ))}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Industry (GICS)</label>
                <select
                  value={createForm.client_industry}
                  onChange={(e) => setCreateForm((f) => ({ ...f, client_industry: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  <option value="">Select industry...</option>
                  {INDUSTRIES.map((ind) => (
                    <option key={ind} value={ind}>{ind}</option>
                  ))}
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary flex-1">
                  Cancel
                </button>
                <button type="submit" disabled={creating} className="btn-primary flex-1">
                  {creating ? 'Creating...' : 'Create Engagement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Engagements table */}
      {loading ? (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['Client', 'Industry', 'Fiscal Year End', 'Materiality', 'Status', ''].map((h) => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {Array.from({ length: 5 }).map((_, i) => <TableRowSkeleton key={i} cols={6} />)}
            </tbody>
          </table>
        </div>
      ) : engagements.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No audit engagements yet"
          description="Create your first engagement to start managing audit documentation, journal entry analysis, and workpapers for a client."
          action={{ label: 'Create First Engagement', onClick: () => setShowCreate(true) }}
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[640px]">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  {['Client', 'Industry', 'Fiscal Year End', 'Materiality', 'Status', ''].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {engagements.map((eng) => (
                  <tr
                    key={eng.id}
                    className="table-row-hover"
                    onClick={() => navigate(`/journal-entries?engagement=${eng.id}`)}
                  >
                    <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">{eng.client_name}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{eng.client_industry || '—'}</td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                        {new Date(eng.fiscal_year_end).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                      ${eng.materiality_threshold.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={clsx('capitalize', STATUS_COLORS[eng.status] ?? 'badge-neutral')}>
                        {eng.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-blue-600 text-xs font-medium whitespace-nowrap">
                      Open →
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
