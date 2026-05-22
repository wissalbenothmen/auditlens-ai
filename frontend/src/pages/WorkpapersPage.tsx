import React, { useEffect, useState } from 'react';
import { FileText, Plus, Check, Hash, Info, X, CheckCircle2, AlertCircle } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import api from '../services/api';
import type { Engagement, Workpaper } from '../types';
import { Spinner } from '../components/ui/Spinner';
import { ListItemSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { AIBadge } from '../components/ui/AIBadge';
import { AIReasoningDrawer, type AIReasoningData } from '../components/ui/AIReasoningDrawer';
import clsx from 'clsx';

// ── Toast ─────────────────────────────────────────────────────────────────────
type ToastType = 'success' | 'error' | 'info';
interface Toast { id: number; message: string; type: ToastType; }
let _toastId = 0;
function ToastContainer({ toasts, remove }: { toasts: Toast[]; remove: (id: number) => void }) {
  return (
    <div className="fixed bottom-6 right-6 z-[100] space-y-2 pointer-events-none">
      {toasts.map((t) => (
        <div key={t.id} className={clsx('flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg text-sm font-medium pointer-events-auto', t.type === 'success' ? 'bg-green-600 text-white' : t.type === 'error' ? 'bg-red-600 text-white' : 'bg-blue-600 text-white')}>
          {t.type === 'success' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
          {t.message}
          <button onClick={() => remove(t.id)} className="ml-2 opacity-70 hover:opacity-100"><X className="w-3.5 h-3.5" /></button>
        </div>
      ))}
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  draft: 'badge-neutral',
  prepared: 'badge-info',
  reviewed: 'badge-medium',
  approved: 'badge-low',
  signed: 'badge-low',
};

const WP_TYPES = [
  'planning', 'risk_assessment', 'control_test', 'substantive',
  'sampling', 'reconciliation', 'variance_analysis', 'fraud_indicators', 'final_report', 'custom',
];

export function WorkpapersPage() {
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [selectedEngId, setSelectedEngId] = useState('');
  const [workpapers, setWorkpapers] = useState<Workpaper[]>([]);
  const [selected, setSelected] = useState<Workpaper | null>(null);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    reference: '', title: '', workpaper_type: 'custom',
    pcaob_standard: 'AS 1215', use_gpt: true, content: '',
  });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const addToast = (message: string, type: ToastType = 'success') => {
    const id = ++_toastId;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  };

  useEffect(() => {
    api.get<Engagement[]>('/engagements').then((r) => setEngagements(r.data));
  }, []);

  useEffect(() => {
    if (!selectedEngId) return;
    setLoading(true);
    api.get<Workpaper[]>(`/workpapers/${selectedEngId}/list`)
      .then((r) => {
        // Deduplicate by id to guard against any backend/StrictMode double-render
        const seen = new Set<string>();
        const unique = r.data.filter((wp) => {
          if (seen.has(wp.id)) return false;
          seen.add(wp.id);
          return true;
        });
        setWorkpapers(unique);
        // Auto-select first workpaper
        if (unique.length > 0) setSelected(unique[0]);
      })
      .finally(() => setLoading(false));
  }, [selectedEngId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const { data } = await api.post<Workpaper>('/workpapers', {
        engagement_id: selectedEngId,
        ...form,
      });
      setWorkpapers((prev) => [...prev, data]);
      setSelected(data);
      setShowForm(false);
      addToast(`Workpaper ${data.reference} created successfully`);
    } catch {
      addToast('Failed to create workpaper. Please try again.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const advanceStatus = async (wp: Workpaper) => {
    const next: Record<string, string> = {
      draft: 'prepared', prepared: 'reviewed', reviewed: 'approved',
    };
    const nextStatus = next[wp.status];
    if (!nextStatus) return;
    const { data } = await api.patch<Workpaper>(`/workpapers/${wp.id}`, { status: nextStatus });
    setWorkpapers((prev) => prev.map((w) => w.id === wp.id ? data : w));
    if (selected?.id === wp.id) setSelected(data);
    addToast(`Workpaper ${wp.reference} status advanced to ${nextStatus}`);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <ToastContainer toasts={toasts} remove={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">Workpapers</h1>
            <AIBadge model="gpt-4.1" />
          </div>
          <p className="text-gray-500 text-sm">PCAOB AS 1215 — AI-drafted, SHA-256-stamped, RSA-signed</p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={selectedEngId}
            onChange={(e) => { setSelectedEngId(e.target.value); setSelected(null); }}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="">Select engagement...</option>
            {engagements.map((e) => (
              <option key={e.id} value={e.id}>{e.client_name}</option>
            ))}
          </select>
          {selectedEngId && (
            <button onClick={() => setShowForm(true)} className="btn-primary flex items-center gap-2">
              <Plus className="w-4 h-4" />
              New Workpaper
            </button>
          )}
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-semibold mb-4">New Workpaper</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              {[
                { name: 'reference', label: 'Reference (e.g. WP-A-001)', type: 'text' },
                { name: 'title', label: 'Title', type: 'text' },
              ].map(({ name, label, type }) => (
                <div key={name}>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
                  <input
                    type={type}
                    value={(form as any)[name]}
                    onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
                    required
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              ))}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
                <select
                  value={form.workpaper_type}
                  onChange={(e) => setForm((f) => ({ ...f, workpaper_type: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  {WP_TYPES.map((t) => (
                    <option key={t} value={t}>{t.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">PCAOB Standard</label>
                <select
                  value={form.pcaob_standard}
                  onChange={(e) => setForm((f) => ({ ...f, pcaob_standard: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  {['AS 1215', 'AS 2201', 'AS 2301', 'AS 2315', 'AS 2110'].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="p-3 bg-blue-50 rounded-lg border border-blue-100">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.use_gpt}
                    onChange={(e) => setForm((f) => ({ ...f, use_gpt: e.target.checked }))}
                    className="rounded border-gray-300 mt-0.5"
                  />
                  <div>
                    <span className="text-sm font-medium text-gray-700">Generate with GPT-4.1</span>
                    <p className="text-xs text-gray-500 mt-0.5">
                      AI will generate the objective, procedures performed, and findings sections based on your engagement data. Estimated generation time: 15–30 seconds. You can edit the output after creation.
                    </p>
                  </div>
                </label>
              </div>
              {creating && (
                <div className="p-3 bg-blue-50 rounded-lg border border-blue-200 flex items-center gap-3">
                  <div className="w-5 h-5 rounded-full border-2 border-blue-300 border-t-blue-600 animate-spin flex-shrink-0" />
                  <p className="text-xs text-blue-700 font-medium">GPT-4.1 is generating workpaper content...</p>
                </div>
              )}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowForm(false)} className="btn-secondary flex-1">Cancel</button>
                <button type="submit" disabled={creating} className="btn-primary flex-1">
                  {creating ? <><span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin inline-block mr-2" />Generating...</> : 'Create Workpaper'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="flex gap-6">
        {/* List */}
        <div className="w-80 flex-shrink-0 space-y-2">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => <ListItemSkeleton key={i} />)
          ) : workpapers.length === 0 ? (
            !selectedEngId ? (
              <EmptyState
                icon={FileText}
                title="Select an engagement"
                description="Choose an audit engagement from the dropdown above to view and manage workpapers."
              />
            ) : (
              <EmptyState
                icon={FileText}
                title="No workpapers yet"
                description="Create your first workpaper to start documenting audit procedures, findings, and conclusions per PCAOB AS 1215."
                action={{ label: 'New Workpaper', onClick: () => setShowForm(true) }}
              />
            )
          ) : (
            workpapers.map((wp) => (
              <button
                key={wp.id}
                onClick={() => setSelected(wp)}
                className={clsx(
                  'w-full text-left card p-4 transition-all',
                  selected?.id === wp.id ? 'ring-2 ring-blue-500' : 'hover:shadow-md'
                )}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-mono text-xs text-blue-600">{wp.reference}</span>
                  <span className={clsx('capitalize', STATUS_STYLES[wp.status] ?? 'badge-neutral')}>
                    {wp.status}
                  </span>
                </div>
                <p className="text-sm font-medium text-gray-900 truncate" title={wp.title}>{wp.title}</p>
                <p className="text-xs text-gray-500 mt-0.5">{wp.pcaob_standard}</p>
              </button>
            ))
          )}
        </div>

        {/* Detail panel */}
        <div className="flex-1">
          {selected ? (
            <div className="card">
              <div className="border-b border-gray-200 p-5 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-mono text-sm text-blue-600">{selected.reference}</span>
                    <span className={clsx('capitalize', STATUS_STYLES[selected.status] ?? 'badge-neutral')}>
                      {selected.status}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-gray-900">{selected.title}</h2>
                  <p className="text-xs text-gray-500">{selected.pcaob_standard}</p>
                </div>
                <div className="flex items-center gap-2">
                  {selected.sha256_hash && (
                    <div className="flex items-center gap-1 text-xs text-gray-400 font-mono">
                      <Hash className="w-3 h-3" />
                      {selected.sha256_hash.slice(0, 12)}...
                    </div>
                  )}
                  {['draft', 'prepared', 'reviewed'].includes(selected.status) && (
                    <button
                      onClick={() => advanceStatus(selected)}
                      className="btn-primary flex items-center gap-1.5 text-xs py-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Advance Status
                    </button>
                  )}
                </div>
              </div>
              <div className="p-5 prose prose-sm max-w-none prose-headings:text-gray-900 prose-headings:font-semibold prose-p:text-gray-700 prose-li:text-gray-700 prose-strong:text-gray-900">
                {selected.content
                  ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{selected.content}</ReactMarkdown>
                  : <p className="text-gray-400">No content yet.</p>}
                {selected.gpt_narrative && selected.gpt_narrative !== selected.content && (
                  <div className="mt-4 p-4 bg-blue-50 rounded-lg border border-blue-100 not-prose">
                    <p className="text-xs font-medium text-blue-700 mb-2">GPT-4.1 Generated Draft</p>
                    <div className="prose prose-sm prose-blue max-w-none">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{selected.gpt_narrative}</ReactMarkdown>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="card p-16 text-center text-gray-400">
              <FileText className="w-10 h-10 mx-auto mb-3 text-gray-300" />
              <p>Select a workpaper to view its content</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
