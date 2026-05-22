import React, { useEffect, useState } from 'react';
import { Shield, CheckCircle2, XCircle, Download, Search, X } from 'lucide-react';
import api from '../services/api';
import type { Engagement, AuditTrailEvent } from '../types';
import { Spinner } from '../components/ui/Spinner';

export function AuditTrailPage() {
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [selectedEngId, setSelectedEngId] = useState('');
  const [events, setEvents] = useState<AuditTrailEvent[]>([]);
  const [integrity, setIntegrity] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [filterUser, setFilterUser] = useState('');

  useEffect(() => {
    api.get<Engagement[]>('/engagements').then((r) => setEngagements(r.data));
  }, []);

  useEffect(() => {
    if (!selectedEngId) return;
    setLoading(true);
    Promise.all([
      api.get<AuditTrailEvent[]>(`/audit-trail/${selectedEngId}`),
      api.get(`/audit-trail/${selectedEngId}/verify`),
    ]).then(([eventsRes, integrityRes]) => {
      setEvents(eventsRes.data);
      setIntegrity(integrityRes.data);
    }).finally(() => setLoading(false));
  }, [selectedEngId]);

  const handleExport = async () => {
    const { data } = await api.get(`/audit-trail/${selectedEngId}/export`, {
      responseType: 'text',
    });
    const blob = new Blob([data], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-trail-${selectedEngId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Immutable Audit Trail</h1>
          <p className="text-gray-500 text-sm">SEC/PCAOB compliant — SHA-256 hash chain verified</p>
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
            <button onClick={handleExport} className="btn-secondary flex items-center gap-2">
              <Download className="w-4 h-4" />
              Export
            </button>
          )}
        </div>
      </div>

      {/* Integrity banner */}
      {integrity && (
        <div className={`card p-4 mb-6 flex items-center gap-3 border-l-4 ${integrity.valid ? 'border-l-green-500 bg-green-50' : 'border-l-red-500 bg-red-50'}`}>
          {integrity.valid ? (
            <CheckCircle2 className="w-5 h-5 text-green-600 flex-shrink-0" />
          ) : (
            <XCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
          )}
          <div>
            <p className={`font-semibold text-sm ${integrity.valid ? 'text-green-800' : 'text-red-800'}`}>
              {integrity.valid
                ? `Hash chain integrity verified — ${integrity.total_events} events validated`
                : `Hash chain broken at event ${integrity.broken_at} — Evidence of tampering!`}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">SHA-256 hash chain verification</p>
          </div>
        </div>
      )}

      {/* Filter bar */}
      {selectedEngId && !loading && (
        <div className="flex items-center gap-3 mb-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search action, resource, user..."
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
            value={filterUser}
            onChange={(e) => setFilterUser(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="">All Users</option>
            {Array.from(new Set(events.map((e) => e.user_name).filter(Boolean))).map((u) => (
              <option key={u} value={u!}>{u}</option>
            ))}
          </select>
          <span className="text-xs text-gray-400">
            {events.filter((e) => {
              if (search) {
                const q = search.toLowerCase();
                return (e.action?.toLowerCase().includes(q) || e.resource_type?.toLowerCase().includes(q) || e.user_name?.toLowerCase().includes(q));
              }
              return true;
            }).filter((e) => !filterUser || e.user_name === filterUser).length} of {events.length} events
          </span>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-20"><Spinner size="lg" /></div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['Timestamp', 'Action', 'Resource', 'User', 'SHA-256 Hash'].map((h) => (
                  <th key={h} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {events
                .filter((e) => {
                  if (search) {
                    const q = search.toLowerCase();
                    if (!(e.action?.toLowerCase().includes(q) || e.resource_type?.toLowerCase().includes(q) || e.user_name?.toLowerCase().includes(q))) return false;
                  }
                  if (filterUser && e.user_name !== filterUser) return false;
                  return true;
                })
                .map((e) => {
                  // 4-tier severity color coding for audit actions
                  const action = e.action?.toLowerCase() ?? '';
                  const actionBadgeClass =
                    action.includes('anomaly') || action.includes('fraud') || action.includes('delete') || action.includes('tamper')
                      ? 'badge-high'
                      : action.includes('resolve') || action.includes('verify') || action.includes('complete') || action.includes('sign')
                      ? 'badge-low'
                      : action.includes('status') || action.includes('update') || action.includes('advance')
                      ? 'badge-medium'
                      : 'badge-info';
                  return (
                  <tr key={e.id} className="table-row-hover">
                    <td className="px-4 py-2.5 text-xs text-gray-500 font-mono whitespace-nowrap">
                      {new Date(e.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className={actionBadgeClass}>
                        {e.action}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-gray-600 text-xs whitespace-nowrap">
                      {e.resource_type}
                      {e.resource_id && <span className="text-gray-400 ml-1">/{e.resource_id?.slice(0, 8)}…</span>}
                    </td>
                    <td className="px-4 py-2.5 text-gray-600 text-xs font-medium whitespace-nowrap">
                      {e.user_name ?? (e.user_id ? e.user_id.slice(0, 8) + '…' : 'System')}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs text-gray-400 whitespace-nowrap" title={e.sha256_hash ?? ''}>
                      {e.sha256_hash ? e.sha256_hash.slice(0, 16) + '…' : '—'}
                    </td>
                  </tr>
                  );
                })}
            </tbody>
          </table>
          </div>
          {events.length === 0 && (
            <div className="text-center py-12 text-gray-400">
              <Shield className="w-8 h-8 mx-auto mb-2 text-gray-300" />
              <p>No audit events recorded yet</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
