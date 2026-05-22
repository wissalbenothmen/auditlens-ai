import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Upload, AlertTriangle, CheckCircle2, BarChart2, Search, ChevronUp, ChevronDown, X, FileWarning, TrendingUp, Hash, Clock, FileSpreadsheet } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';
import api from '../services/api';
import type { Engagement, JournalEntry, AnomalyFlag } from '../types';
import { Spinner } from '../components/ui/Spinner';
import { KpiCardSkeleton, TableRowSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { RiskBadge } from '../components/ui/RiskBadge';
import { AIBadge } from '../components/ui/AIBadge';
import clsx from 'clsx';

// ── Toast ─────────────────────────────────────────────────────────────────────
type ToastType = 'success' | 'error' | 'info';
interface Toast { id: number; message: string; type: ToastType; }

function ToastContainer({ toasts, remove }: { toasts: Toast[]; remove: (id: number) => void }) {
  return (
    <div className="fixed bottom-6 right-6 z-[100] space-y-2 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={clsx(
            'flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg text-sm font-medium pointer-events-auto animate-slide-in',
            t.type === 'success' ? 'bg-green-600 text-white' : t.type === 'error' ? 'bg-red-600 text-white' : 'bg-blue-600 text-white'
          )}
        >
          {t.type === 'success' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : t.type === 'error' ? <X className="w-4 h-4 flex-shrink-0" /> : <BarChart2 className="w-4 h-4 flex-shrink-0" />}
          {t.message}
          <button onClick={() => remove(t.id)} className="ml-2 opacity-70 hover:opacity-100"><X className="w-3.5 h-3.5" /></button>
        </div>
      ))}
    </div>
  );
}

// ── Resolve Modal ─────────────────────────────────────────────────────────────
interface ResolveModalProps {
  flag: AnomalyFlag;
  onConfirm: (note: string, resolutionType: string) => Promise<void>;
  onClose: () => void;
}
function ResolveModal({ flag, onConfirm, onClose }: ResolveModalProps) {
  const [note, setNote] = useState('');
  const [resType, setResType] = useState('agreed');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setLoading(true);
    await onConfirm(note, resType);
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl">
        <h2 className="text-lg font-semibold text-gray-900 mb-1">Resolve Anomaly</h2>
        <p className="text-sm text-gray-500 mb-4">
          PCAOB AS 2315 — Resolution must be documented for the audit trail.
        </p>
        <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 mb-4">
          <p className="text-xs font-medium text-amber-800 uppercase tracking-wide mb-1">{flag.anomaly_type.replace(/_/g, ' ')} — Score {flag.score}</p>
          <p className="text-sm text-amber-900">{flag.explanation}</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Resolution Type <span className="text-red-500">*</span></label>
            <select
              value={resType}
              onChange={(e) => setResType(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="agreed">Agreed — Confirmed and accepted</option>
              <option value="disagreed">Disagreed — Not a valid anomaly</option>
              <option value="additional_testing">Additional Testing Required</option>
              <option value="compensating_control">Compensating Control Identified</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Justification <span className="text-red-500">*</span></label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Explain why this anomaly is being resolved and any follow-up actions taken..."
              required
              rows={4}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none resize-none"
            />
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
            <button type="submit" disabled={!note.trim() || loading} className="btn-primary flex-1">
              {loading ? <Spinner size="sm" /> : <CheckCircle2 className="w-4 h-4" />}
              {loading ? 'Resolving...' : 'Resolve & Log to Audit Trail'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── AI Loading Banner ─────────────────────────────────────────────────────────
function AILoadingBanner({ message }: { message: string }) {
  return (
    <div className="card p-4 mb-4 bg-blue-50 border border-blue-200">
      <div className="flex items-center gap-3">
        <div className="relative flex-shrink-0">
          <div className="w-8 h-8 rounded-full border-2 border-blue-300 border-t-blue-600 animate-spin" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-semibold text-blue-800">{message}</p>
          <div className="w-full bg-blue-200 rounded-full h-1.5 mt-1.5 overflow-hidden">
            <div className="bg-blue-600 h-1.5 rounded-full animate-pulse" style={{ width: '60%' }} />
          </div>
        </div>
      </div>
    </div>
  );
}

type SortKey = 'je_number' | 'posting_date' | 'account_name' | 'debit_amount' | 'credit_amount' | 'anomaly_score';
type SortDir = 'asc' | 'desc';

export function JournalEntriesPage() {
  const [searchParams] = useSearchParams();
  const engagementId = searchParams.get('engagement');

  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [selectedEngId, setSelectedEngId] = useState(engagementId || '');
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [anomalies, setAnomalies] = useState<AnomalyFlag[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'anomalies' | 'analytics'>('all');

  // Search / filter
  const [search, setSearch] = useState('');
  const [filterRisk, setFilterRisk] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('anomaly_score');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  // Resolve modal
  const [resolveFlag, setResolveFlag] = useState<AnomalyFlag | null>(null);

  // Toast
  const [toasts, setToasts] = useState<Toast[]>([]);
  let toastId = 0;
  const addToast = (message: string, type: ToastType = 'success') => {
    const id = ++toastId;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  };
  const removeToast = (id: number) => setToasts((prev) => prev.filter((t) => t.id !== id));

  useEffect(() => {
    api.get<Engagement[]>('/engagements').then((r) => setEngagements(r.data));
  }, []);

  const loadData = useCallback(async () => {
    if (!selectedEngId) return;
    setLoading(true);
    try {
      const [jeRes, anomalyRes] = await Promise.all([
        api.get<JournalEntry[]>(`/journal-entries/${selectedEngId}`),
        api.get<AnomalyFlag[]>(`/journal-entries/${selectedEngId}/anomalies`),
      ]);
      setEntries(jeRes.data);
      setAnomalies(anomalyRes.data);
    } finally {
      setLoading(false);
    }
  }, [selectedEngId]);

  useEffect(() => { loadData(); }, [loadData]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedEngId) return;
    setUploading(true);
    const form = new FormData();
    form.append('file', file);
    try {
      const { data } = await api.post(
        `/journal-entries/upload/${selectedEngId}?run_anomaly_detection=true`,
        form,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );
      setUploadResult(data);
      await loadData();
      addToast(`${data.imported} journal entries uploaded and analyzed — ${data.high_risk_count} High Risk, ${data.medium_risk_count} Medium Risk`);
    } catch {
      addToast('Upload failed. Please check the file format and try again.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleResolve = async (note: string, resType: string) => {
    if (!resolveFlag) return;
    try {
      await api.patch(`/journal-entries/anomalies/${resolveFlag.id}/resolve?resolution_note=${encodeURIComponent(`[${resType.toUpperCase()}] ${note}`)}`);
      addToast(`Anomaly resolved and logged to Audit Trail by Jane Auditor`);
      setResolveFlag(null);
      await loadData();
    } catch {
      addToast('Failed to resolve anomaly. Please try again.', 'error');
    }
  };

  // Sorting helper
  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  };
  const SortIcon = ({ col }: { col: SortKey }) =>
    sortKey === col
      ? sortDir === 'asc' ? <ChevronUp className="w-3 h-3 inline ml-1" /> : <ChevronDown className="w-3 h-3 inline ml-1" />
      : <ChevronDown className="w-3 h-3 inline ml-1 opacity-30" />;

  // Filtered + sorted entries
  const filteredEntries = entries
    .filter((je) => {
      if (search) {
        const q = search.toLowerCase();
        return (
          je.je_number.toLowerCase().includes(q) ||
          je.description.toLowerCase().includes(q) ||
          je.account_name.toLowerCase().includes(q) ||
          je.prepared_by.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .filter((je) => {
      if (!filterRisk) return true;
      const score = je.anomaly_score ?? 0;
      if (filterRisk === 'high') return score >= 70;
      if (filterRisk === 'medium') return score >= 40 && score < 70;
      if (filterRisk === 'low') return score < 40;
      return true;
    })
    .sort((a, b) => {
      let av: any = a[sortKey as keyof JournalEntry] ?? 0;
      let bv: any = b[sortKey as keyof JournalEntry] ?? 0;
      if (typeof av === 'string') av = av.toLowerCase();
      if (typeof bv === 'string') bv = bv.toLowerCase();
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

  const highRiskCount = anomalies.filter((a) => a.risk_level === 'high').length;
  const openAnomaliesCount = anomalies.filter((a) => !a.is_resolved).length;

  // Analytics data
  const scoreDistribution = [
    { range: '0–20', count: entries.filter((e) => (e.anomaly_score ?? 0) < 20).length, fill: '#22c55e' },
    { range: '20–40', count: entries.filter((e) => (e.anomaly_score ?? 0) >= 20 && (e.anomaly_score ?? 0) < 40).length, fill: '#86efac' },
    { range: '40–60', count: entries.filter((e) => (e.anomaly_score ?? 0) >= 40 && (e.anomaly_score ?? 0) < 60).length, fill: '#f59e0b' },
    { range: '60–80', count: entries.filter((e) => (e.anomaly_score ?? 0) >= 60 && (e.anomaly_score ?? 0) < 80).length, fill: '#f97316' },
    { range: '80–100', count: entries.filter((e) => (e.anomaly_score ?? 0) >= 80).length, fill: '#ef4444' },
  ];

  const anomalyTypeData = anomalies.reduce<Record<string, number>>((acc, a) => {
    const t = a.anomaly_type.replace(/_/g, ' ');
    acc[t] = (acc[t] || 0) + 1;
    return acc;
  }, {});
  const anomalyChartData = Object.entries(anomalyTypeData).map(([type, count]) => ({ type, count }));

  const radarData = [
    { axis: 'Weekend Postings', value: entries.filter((e) => e.weekend_posting).length },
    { axis: 'Late Period', value: entries.filter((e) => e.is_late_period).length },
    { axis: 'High Risk (≥70)', value: entries.filter((e) => (e.anomaly_score ?? 0) >= 70).length },
    { axis: 'Med Risk (≥40)', value: entries.filter((e) => (e.anomaly_score ?? 0) >= 40 && (e.anomaly_score ?? 0) < 70).length },
    { axis: 'Open Flags', value: openAnomaliesCount },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <ToastContainer toasts={toasts} remove={removeToast} />
      {resolveFlag && (
        <ResolveModal
          flag={resolveFlag}
          onConfirm={handleResolve}
          onClose={() => setResolveFlag(null)}
        />
      )}

      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Journal Entry Analysis</h1>
          <p className="text-gray-500 text-sm">Upload and analyze journal entries for anomalies</p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={selectedEngId}
            onChange={(e) => setSelectedEngId(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="">Select engagement...</option>
            {engagements.map((e) => (
              <option key={e.id} value={e.id}>{e.client_name}</option>
            ))}
          </select>

          {selectedEngId && (
            <label className="btn-primary flex items-center gap-2 cursor-pointer">
              {uploading ? <Spinner size="sm" /> : <Upload className="w-4 h-4" />}
              {uploading ? 'Scanning for anomalies...' : 'Upload CSV/Excel'}
              <input type="file" className="hidden" accept=".csv,.xlsx,.xls" onChange={handleFileUpload} disabled={uploading} />
            </label>
          )}
        </div>
      </div>

      {/* AI loading state */}
      {uploading && <AILoadingBanner message="Running AI anomaly detection on journal entries..." />}

      {/* Upload result */}
      {uploadResult && !uploading && (
        <div className="card p-4 mb-4 bg-blue-50 border-blue-200">
          <p className="text-sm text-blue-800 font-medium">
            Imported {uploadResult.imported} entries — {uploadResult.high_risk_count} High Risk, {uploadResult.medium_risk_count} Medium Risk
          </p>
          {uploadResult.warnings?.length > 0 && (
            <ul className="text-xs text-yellow-700 mt-1 list-disc list-inside">
              {uploadResult.warnings.slice(0, 3).map((w: string, i: number) => <li key={i}>{w}</li>)}
            </ul>
          )}
        </div>
      )}

      {/* Summary cards */}
      {selectedEngId && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => <KpiCardSkeleton key={i} />)
          ) : (
            <>
              <div className="kpi-card">
                <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center flex-shrink-0">
                  <Hash className="w-5 h-5 text-blue-600" />
                </div>
                <div className="min-w-0">
                  <p className={clsx('kpi-value', entries.length === 0 ? 'text-gray-400' : 'text-gray-900')}>{entries.length}</p>
                  <p className="kpi-label">Total JEs</p>
                </div>
              </div>

              <div className="kpi-card">
                <div className={clsx('w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0', highRiskCount > 0 ? 'bg-red-50' : 'bg-gray-50')}>
                  <FileWarning className={clsx('w-5 h-5', highRiskCount > 0 ? 'text-red-600' : 'text-gray-400')} />
                </div>
                <div className="min-w-0">
                  <p className={clsx('kpi-value', highRiskCount > 0 ? 'text-red-600' : 'text-gray-400')}>{highRiskCount}</p>
                  <p className="kpi-label">High Risk Flags</p>
                </div>
              </div>

              <div className="kpi-card">
                <div className={clsx('w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0', openAnomaliesCount > 0 ? 'bg-amber-50' : 'bg-gray-50')}>
                  <AlertTriangle className={clsx('w-5 h-5', openAnomaliesCount > 0 ? 'text-amber-500' : 'text-gray-400')} />
                </div>
                <div className="min-w-0">
                  <p className={clsx('kpi-value', openAnomaliesCount > 0 ? 'text-amber-600' : 'text-gray-400')}>{openAnomaliesCount}</p>
                  <p className="kpi-label">Open Anomalies</p>
                </div>
              </div>

              <div className="kpi-card">
                <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center flex-shrink-0">
                  <TrendingUp className="w-5 h-5 text-blue-600" />
                </div>
                <div className="min-w-0">
                  <p className={clsx('kpi-value', entries.length === 0 ? 'text-gray-400' : 'text-blue-600')}>
                    {entries.length > 0
                      ? Math.round(entries.reduce((s, e) => s + (e.anomaly_score ?? 0), 0) / entries.length)
                      : 0}
                  </p>
                  <p className="kpi-label">Avg Risk Score</p>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 mb-4 border-b border-gray-200">
        {[
          { id: 'all', label: `All Entries (${entries.length})` },
          { id: 'anomalies', label: `Anomaly Flags (${anomalies.length})` },
          { id: 'analytics', label: 'Risk Analytics' },
        ].map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id as any)}
            className={clsx(
              'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
              activeTab === id
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* No engagement selected */}
      {!selectedEngId && (
        <EmptyState
          icon={FileSpreadsheet}
          title="Select an engagement to begin"
          description="Choose an audit engagement from the dropdown above, then upload a CSV or Excel file of journal entries. The AI will scan for anomalies and flag high-risk items automatically."
          action={{ label: 'Go to Dashboard', onClick: () => window.history.back() }}
        />
      )}

      {/* Content */}
      {selectedEngId && loading ? (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['JE#', 'Date', 'Account', 'Debit', 'Credit', 'Description', 'Prepared By', 'Score'].map((h) => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {Array.from({ length: 6 }).map((_, i) => <TableRowSkeleton key={i} cols={8} />)}
            </tbody>
          </table>
        </div>
      ) : selectedEngId && activeTab === 'analytics' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-6">
            <div className="card p-5">
              <h3 className="font-semibold text-gray-900 mb-4">Risk Score Distribution</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={scoreDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="range" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: any) => [v, 'Entries']} />
                  <Bar dataKey="count" name="Entries" radius={[4, 4, 0, 0]}>
                    {scoreDistribution.map((entry, i) => (
                      <Cell key={i} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="card p-5">
              <h3 className="font-semibold text-gray-900 mb-4">Anomaly Types Detected</h3>
              {anomalyChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={anomalyChartData} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="type" tick={{ fontSize: 10 }} width={120} />
                    <Tooltip formatter={(v: any) => [v, 'Flags']} />
                    <Bar dataKey="count" name="Flags" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-44 text-gray-400 text-sm">
                  No anomaly flags detected
                </div>
              )}
            </div>
          </div>

          <div className="card p-5">
            <h3 className="font-semibold text-gray-900 mb-4">Risk Profile Radar</h3>
            <ResponsiveContainer width="100%" height={280}>
              <RadarChart data={radarData} cx="50%" cy="50%" outerRadius={100}>
                <PolarGrid />
                <PolarAngleAxis dataKey="axis" tick={{ fontSize: 11 }} />
                <PolarRadiusAxis angle={30} domain={[0, 'auto']} tick={{ fontSize: 10 }} />
                <Radar name="Risk Indicators" dataKey="value" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.35} />
                <Tooltip />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : activeTab === 'all' ? (
        <>
          {/* Filter bar */}
          <div className="flex items-center gap-3 mb-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search JE#, description, account, preparer..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <select
              value={filterRisk}
              onChange={(e) => setFilterRisk(e.target.value)}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="">All Risk Levels</option>
              <option value="high">High Risk (≥70)</option>
              <option value="medium">Medium Risk (40–69)</option>
              <option value="low">Low Risk (&lt;40)</option>
            </select>
            <span className="text-xs text-gray-400">{filteredEntries.length} of {entries.length} entries</span>
          </div>
          {entries.length === 0 && !uploading ? (
            <EmptyState
              icon={Upload}
              title="No journal entries yet"
              description="Upload a CSV or Excel file of journal entries for this engagement. AuditLens AI will automatically scan for anomalies, round amounts, weekend postings, and other risk indicators."
            />
          ) : (
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[800px]">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  {[
                    { label: 'JE#', key: 'je_number' },
                    { label: 'Date', key: 'posting_date' },
                    { label: 'Account', key: 'account_name' },
                    { label: 'Debit', key: 'debit_amount' },
                    { label: 'Credit', key: 'credit_amount' },
                    { label: 'Description', key: null },
                    { label: 'Prepared By', key: null },
                    { label: 'Score', key: 'anomaly_score' },
                  ].map(({ label, key }) => (
                    <th
                      key={label}
                      onClick={key ? () => toggleSort(key as SortKey) : undefined}
                      className={clsx(
                        'text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide whitespace-nowrap',
                        key && 'cursor-pointer hover:text-gray-700 select-none'
                      )}
                    >
                      {label}{key && <SortIcon col={key as SortKey} />}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredEntries.map((je) => (
                  <tr key={je.id} className="hover:bg-blue-50 transition-colors">
                    <td className="px-4 py-2.5 font-mono text-xs text-blue-600 whitespace-nowrap">{je.je_number}</td>
                    <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{je.posting_date}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="font-mono text-xs bg-gray-100 px-1.5 py-0.5 rounded">{je.account_code}</span>
                      <span className="ml-1.5 text-gray-700">{je.account_name}</span>
                    </td>
                    <td className="px-4 py-2.5 text-gray-900 whitespace-nowrap">
                      {je.debit_amount > 0
                        ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(je.debit_amount)
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-gray-900 whitespace-nowrap">
                      {je.credit_amount > 0
                        ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(je.credit_amount)
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-gray-600 max-w-xs truncate">{je.description}</td>
                    <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{je.prepared_by}</td>
                    <td className="px-4 py-2.5">
                      {je.anomaly_score !== undefined && je.anomaly_score !== null ? (
                        <RiskBadge
                          level={je.anomaly_score >= 70 ? 'high' : je.anomaly_score >= 40 ? 'medium' : 'low'}
                          score={je.anomaly_score}
                        />
                      ) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            {filteredEntries.length === 0 && entries.length > 0 && (
              <div className="text-center py-12 text-gray-400">
                {search || filterRisk ? 'No entries match your filters' : 'No journal entries found'}
              </div>
            )}
          </div>
          )}
        </>
      ) : selectedEngId ? (
        <>
          {/* Anomaly filter bar */}
          <div className="flex items-center gap-3 mb-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search anomaly description..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>
            <select
              value={filterRisk}
              onChange={(e) => setFilterRisk(e.target.value)}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="">All Severities</option>
              <option value="high">High Risk Only</option>
              <option value="medium">Medium Risk Only</option>
            </select>
          </div>
          <div className="space-y-3">
            {anomalies
              .filter((a) => {
                if (filterRisk && a.risk_level !== filterRisk) return false;
                if (search && !a.explanation.toLowerCase().includes(search.toLowerCase())) return false;
                return true;
              })
              .map((flag) => (
                <div key={flag.id} className={clsx('card p-4', { 'opacity-60 bg-gray-50': flag.is_resolved })}>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <RiskBadge level={flag.risk_level} score={flag.score} />
                      <div>
                        <span className="text-sm font-semibold text-gray-900 capitalize">
                          {flag.anomaly_type.replace(/_/g, ' ')}
                        </span>
                        {flag.is_resolved && (
                          <span className="ml-2 inline-flex items-center gap-1 text-xs text-green-600 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Resolved
                          </span>
                        )}
                      </div>
                    </div>
                    {!flag.is_resolved && (
                      <button
                        onClick={() => setResolveFlag(flag)}
                        className="text-xs bg-white border border-gray-200 hover:border-blue-300 hover:text-blue-600 text-gray-600 px-3 py-1.5 rounded-lg transition-colors font-medium"
                      >
                        Resolve
                      </button>
                    )}
                  </div>
                  <p className="text-sm text-gray-700 mt-2 leading-relaxed">{flag.explanation}</p>
                  {flag.gpt_narrative && (
                    <div className="mt-2 p-3 bg-blue-50 rounded-lg border border-blue-100">
                      <p className="text-xs font-medium text-blue-700 mb-1">AI Audit Narrative</p>
                      <p className="text-sm text-blue-800">{flag.gpt_narrative}</p>
                    </div>
                  )}
                </div>
              ))}
            {anomalies.length === 0 && (
              <div className="card p-12 text-center text-gray-400">
                <CheckCircle2 className="w-10 h-10 mx-auto mb-2 text-green-400" />
                No anomaly flags found
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
