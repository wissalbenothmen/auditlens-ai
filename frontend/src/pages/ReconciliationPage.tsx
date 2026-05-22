import React, { useEffect, useState } from 'react';
import { GitFork, Plus, AlertCircle, CheckCircle2, X } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  Cell, ReferenceLine,
} from 'recharts';
import api from '../services/api';
import type { Engagement, ReconciliationItem } from '../types';
import { Spinner } from '../components/ui/Spinner';
import clsx from 'clsx';

// ── Toast ─────────────────────────────────────────────────────────────────────
type ToastType = 'success' | 'error';
interface Toast { id: number; message: string; type: ToastType; }
let _tid = 0;
function ToastContainer({ toasts, remove }: { toasts: Toast[]; remove: (id: number) => void }) {
  return (
    <div className="fixed bottom-6 right-6 z-[100] space-y-2 pointer-events-none">
      {toasts.map((t) => (
        <div key={t.id} className={clsx('flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg text-sm font-medium pointer-events-auto', t.type === 'success' ? 'bg-green-600 text-white' : 'bg-red-600 text-white')}>
          {t.type === 'success' ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
          {t.message}
          <button onClick={() => remove(t.id)} className="ml-2 opacity-70 hover:opacity-100"><X className="w-3.5 h-3.5" /></button>
        </div>
      ))}
    </div>
  );
}

const STATUS_COLORS: Record<string, string> = {
  matched: 'badge-low',
  discrepancy: 'badge-high',
  under_review: 'badge-medium',
  cleared: 'badge-info',
};

export function ReconciliationPage() {
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [selectedEngId, setSelectedEngId] = useState('');
  const [items, setItems] = useState<ReconciliationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const addToast = (message: string, type: ToastType = 'success') => {
    const id = ++_tid;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  };
  const [selected, setSelected] = useState<ReconciliationItem | null>(null);
  const [form, setForm] = useState({
    account_code: '', account_name: '', period: '',
    gl_balance: '', subledger_balance: '', bank_balance: '', use_gpt_narrative: true,
  });

  useEffect(() => {
    api.get<Engagement[]>('/engagements').then((r) => setEngagements(r.data));
  }, []);

  useEffect(() => {
    if (!selectedEngId) return;
    setLoading(true);
    api.get<ReconciliationItem[]>(`/reconciliation/${selectedEngId}`)
      .then((r) => setItems(r.data))
      .finally(() => setLoading(false));
  }, [selectedEngId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const { data } = await api.post<ReconciliationItem>('/reconciliation', {
        engagement_id: selectedEngId,
        account_code: form.account_code,
        account_name: form.account_name,
        period: form.period,
        gl_balance: parseFloat(form.gl_balance) || 0,
        subledger_balance: form.subledger_balance ? parseFloat(form.subledger_balance) : undefined,
        bank_balance: form.bank_balance ? parseFloat(form.bank_balance) : undefined,
        use_gpt_narrative: form.use_gpt_narrative,
      });
      setItems((prev) => [data, ...prev]);
      setShowForm(false);
      setSelected(data);
      addToast(`Account ${data.account_code} — ${data.account_name} added to reconciliation`);
    } catch {
      addToast('Failed to add reconciliation account. Please try again.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const summary = {
    total: items.length,
    discrepancies: items.filter((i) => i.status === 'discrepancy').length,
    matched: items.filter((i) => i.status === 'matched').length,
    material: items.filter((i) => i.is_material).length,
  };

  // Chart: GL vs Subledger variance per account
  const varianceData = items.map((item) => ({
    name: item.account_name.length > 14 ? item.account_name.slice(0, 14) + '…' : item.account_name,
    gl: item.gl_balance,
    subledger: item.subledger_balance ?? null,
    variance: item.variance,
    status: item.status,
  }));

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <ToastContainer toasts={toasts} remove={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">GL Reconciliation</h1>
          <p className="text-gray-500 text-sm">GL vs Subledger vs Bank — materiality-based variance tracking</p>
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
              Add Account
            </button>
          )}
        </div>
      </div>

      {/* Summary cards */}
      {selectedEngId && (
        <div className="grid grid-cols-4 gap-4 mb-6">
          {[
            { label: 'Total Accounts', value: summary.total, color: 'text-blue-600' },
            { label: 'Discrepancies', value: summary.discrepancies, color: 'text-red-600' },
            { label: 'Matched', value: summary.matched, color: 'text-green-600' },
            { label: 'Material Issues', value: summary.material, color: 'text-orange-600' },
          ].map(({ label, value, color }) => (
            <div key={label} className="card p-4">
              <p className="text-sm text-gray-500">{label}</p>
              <p className={`text-2xl font-bold ${color}`}>{value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Variance Chart */}
      {selectedEngId && items.length > 0 && (
        <div className="card p-5 mb-6">
          <h3 className="font-semibold text-gray-900 mb-4">GL Balance vs Subledger by Account</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={varianceData} barGap={4}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(v: any, name: string) => [`$${Number(v).toLocaleString()}`, name]}
              />
              <ReferenceLine y={0} stroke="#374151" />
              <Bar dataKey="gl" name="GL Balance" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="subledger" name="Subledger" fill="#86efac" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-2xl">
            <h2 className="text-lg font-semibold mb-4">Add Reconciliation Account</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              {[
                { name: 'account_code', label: 'Account Code', type: 'text' },
                { name: 'account_name', label: 'Account Name', type: 'text' },
                { name: 'period', label: 'Period (e.g. 2024-12)', type: 'text' },
                { name: 'gl_balance', label: 'GL Balance ($)', type: 'number' },
                { name: 'subledger_balance', label: 'Subledger Balance ($, optional)', type: 'number' },
                { name: 'bank_balance', label: 'Bank Balance ($, optional)', type: 'number' },
              ].map(({ name, label, type }) => (
                <div key={name}>
                  <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
                  <input
                    type={type}
                    value={(form as any)[name]}
                    onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
                    required={['account_code', 'account_name', 'period', 'gl_balance'].includes(name)}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                </div>
              ))}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.use_gpt_narrative}
                  onChange={(e) => setForm((f) => ({ ...f, use_gpt_narrative: e.target.checked }))}
                />
                <span className="text-sm text-gray-700">Generate AI narrative for discrepancies</span>
              </label>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowForm(false)} className="btn-secondary flex-1">Cancel</button>
                <button type="submit" disabled={creating} className="btn-primary flex-1">
                  {creating ? 'Analyzing...' : 'Add & Analyze'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Table + Detail */}
      {loading ? (
        <div className="flex justify-center py-20"><Spinner size="lg" /></div>
      ) : (
        <div className="flex gap-6">
          <div className="flex-1">
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[600px]">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    {['Account', 'Period', 'GL Balance', 'Subledger', 'Variance', 'Status'].map((h) => (
                      <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {items.map((item) => (
                    <tr
                      key={item.id}
                      className={clsx('hover:bg-gray-50 cursor-pointer', selected?.id === item.id && 'bg-blue-50')}
                      onClick={() => setSelected(item)}
                    >
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs text-gray-500 mr-1.5">{item.account_code}</span>
                        <span className="text-gray-900">{item.account_name}</span>
                        {item.is_material && (
                          <span className="ml-1.5 px-1.5 py-0.5 bg-orange-100 text-orange-700 text-xs rounded-full">Material</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-600">{item.period}</td>
                      <td className="px-4 py-3 font-medium">${item.gl_balance.toLocaleString()}</td>
                      <td className="px-4 py-3 text-gray-600">
                        {item.subledger_balance !== null && item.subledger_balance !== undefined
                          ? `$${item.subledger_balance.toLocaleString()}` : '—'}
                      </td>
                      <td className={clsx('px-4 py-3 font-medium', item.variance !== 0 ? 'text-red-600' : 'text-green-600')}>
                        {item.variance !== 0 ? `$${Math.abs(item.variance).toLocaleString()}` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span className={clsx('capitalize', STATUS_COLORS[item.status] ?? 'badge-neutral')}>
                          {item.status.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              {items.length === 0 && (
                <div className="text-center py-12 text-gray-400">No accounts reconciled yet</div>
              )}
            </div>
          </div>

          {/* Detail panel */}
          {selected && (
            <div className="w-80 flex-shrink-0">
              <div className="card p-5">
                <h3 className="font-semibold text-gray-900 mb-3">{selected.account_name}</h3>
                <div className="space-y-2 text-sm mb-4">
                  {[
                    ['GL Balance', `$${selected.gl_balance.toLocaleString()}`],
                    ['Subledger', selected.subledger_balance != null ? `$${selected.subledger_balance.toLocaleString()}` : '—'],
                    ['Bank', selected.bank_balance != null ? `$${selected.bank_balance.toLocaleString()}` : '—'],
                    ['Variance', `$${Math.abs(selected.variance).toLocaleString()}`],
                    ['Material', selected.is_material ? 'Yes' : 'No'],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <span className="text-gray-500">{k}</span>
                      <span className={clsx('font-medium', k === 'Variance' && selected.variance !== 0 ? 'text-red-600' : 'text-gray-900')}>
                        {v}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Mini variance bar */}
                {selected.subledger_balance != null && (
                  <div className="mb-4">
                    <p className="text-xs text-gray-500 mb-1">GL vs Subledger</p>
                    <ResponsiveContainer width="100%" height={80}>
                      <BarChart data={[{ name: 'GL', value: selected.gl_balance }, { name: 'Subledger', value: selected.subledger_balance }]}>
                        <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                          <Cell fill="#3b82f6" />
                          <Cell fill="#22c55e" />
                        </Bar>
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(v: any) => `$${Number(v).toLocaleString()}`} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {selected.gpt_narrative && (
                  <div className="p-3 bg-blue-50 rounded-lg border border-blue-100">
                    <p className="text-xs font-medium text-blue-700 mb-1">AI Narrative</p>
                    <p className="text-xs text-blue-800 leading-relaxed">{selected.gpt_narrative}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
