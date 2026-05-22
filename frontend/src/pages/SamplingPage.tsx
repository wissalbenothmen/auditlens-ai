import React, { useEffect, useState } from 'react';
import { BarChart3, Plus, Download } from 'lucide-react';
import api from '../services/api';
import type { Engagement, AuditSample } from '../types';
import { Spinner } from '../components/ui/Spinner';

const METHODS = [
  { value: 'mus', label: 'MUS (Monetary Unit Sampling)' },
  { value: 'random', label: 'Random' },
  { value: 'stratified', label: 'Stratified' },
  { value: 'haphazard', label: 'Haphazard' },
];

export function SamplingPage() {
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [selectedEngId, setSelectedEngId] = useState('');
  const [samples, setSamples] = useState<AuditSample[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    name: '',
    sampling_method: 'mus',
    confidence_level: '95',
    tolerable_misstatement: '',
    expected_misstatement: '0',
    workpaper_ref: '',
    notes: '',
  });

  useEffect(() => {
    api.get<Engagement[]>('/engagements').then((r) => setEngagements(r.data));
  }, []);

  useEffect(() => {
    if (!selectedEngId) return;
    setLoading(true);
    api.get<AuditSample[]>(`/sampling/${selectedEngId}`)
      .then((r) => setSamples(r.data))
      .finally(() => setLoading(false));
  }, [selectedEngId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const { data } = await api.post<AuditSample>('/sampling', {
        engagement_id: selectedEngId,
        ...form,
        tolerable_misstatement: parseFloat(form.tolerable_misstatement),
        expected_misstatement: parseFloat(form.expected_misstatement) || 0,
      });
      setSamples((prev) => [data, ...prev]);
      setShowForm(false);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">AICPA Statistical Sampling</h1>
          <p className="text-gray-500 text-sm">AU-C 530 — MUS, Random, Stratified, Haphazard</p>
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
            <button onClick={() => setShowForm(true)} className="btn-primary flex items-center gap-2">
              <Plus className="w-4 h-4" />
              New Sample
            </button>
          )}
        </div>
      </div>

      {/* Create form modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-semibold mb-4">Create Audit Sample</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Sample Name</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  required
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="Q4 Payables Sample"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Sampling Method</label>
                <select
                  value={form.sampling_method}
                  onChange={(e) => setForm((f) => ({ ...f, sampling_method: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  {METHODS.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Confidence Level</label>
                <select
                  value={form.confidence_level}
                  onChange={(e) => setForm((f) => ({ ...f, confidence_level: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                >
                  <option value="90">90%</option>
                  <option value="95">95%</option>
                  <option value="99">99%</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tolerable Misstatement ($)</label>
                <input
                  type="number"
                  value={form.tolerable_misstatement}
                  onChange={(e) => setForm((f) => ({ ...f, tolerable_misstatement: e.target.value }))}
                  required
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Expected Misstatement ($)</label>
                <input
                  type="number"
                  value={form.expected_misstatement}
                  onChange={(e) => setForm((f) => ({ ...f, expected_misstatement: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Workpaper Reference</label>
                <input
                  value={form.workpaper_ref}
                  onChange={(e) => setForm((f) => ({ ...f, workpaper_ref: e.target.value }))}
                  placeholder="WP-C-001"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowForm(false)} className="btn-secondary flex-1">Cancel</button>
                <button type="submit" disabled={creating} className="btn-primary flex-1">
                  {creating ? 'Calculating...' : 'Generate Sample'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Samples list */}
      {loading ? (
        <div className="flex justify-center py-20"><Spinner size="lg" /></div>
      ) : samples.length === 0 ? (
        <div className="card p-16 text-center text-gray-400">
          <BarChart3 className="w-12 h-12 mx-auto mb-3 text-gray-300" />
          <p>No samples yet. Select an engagement and create a sample.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {samples.map((s) => (
            <div key={s.id} className="card p-5">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="font-semibold text-gray-900">{s.name}</h3>
                  <p className="text-sm text-gray-500 mt-0.5">
                    {s.sampling_method.toUpperCase()} · {s.confidence_level}% confidence
                    {s.workpaper_ref && ` · Ref: ${s.workpaper_ref}`}
                  </p>
                </div>
                <button className="text-gray-400 hover:text-gray-600">
                  <Download className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-4 text-sm">
                <div className="bg-gray-50 rounded-lg p-3">
                  <p className="text-gray-500 text-xs">Population Size</p>
                  <p className="font-bold text-gray-900">{s.population_size.toLocaleString()}</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-3">
                  <p className="text-gray-500 text-xs">Population Value</p>
                  <p className="font-bold text-gray-900">${s.population_value.toLocaleString()}</p>
                </div>
                <div className="bg-blue-50 rounded-lg p-3">
                  <p className="text-blue-600 text-xs font-medium">Sample Size</p>
                  <p className="font-bold text-blue-900">{s.sample_size} JEs</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-3">
                  <p className="text-gray-500 text-xs">Tolerable Misstatement</p>
                  <p className="font-bold text-gray-900">${s.tolerable_misstatement.toLocaleString()}</p>
                </div>
              </div>
              {s.notes && <p className="text-sm text-gray-500 mt-3">{s.notes}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
