import React, { useEffect, useState } from 'react';
import { Mic, Upload, ChevronRight, CheckCircle2, AlertCircle, X } from 'lucide-react';
import api from '../services/api';
import type { Engagement, Interview } from '../types';
import { Spinner } from '../components/ui/Spinner';
import { ListItemSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { AIBadge } from '../components/ui/AIBadge';
import clsx from 'clsx';

// ── Toast ─────────────────────────────────────────────────────────────────────
type ToastType = 'success' | 'error' | 'info';
interface Toast { id: number; message: string; type: ToastType; }
let _tid = 0;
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

export function InterviewsPage() {
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [selectedEngId, setSelectedEngId] = useState('');
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState<Interview | null>(null);
  const [form, setForm] = useState({ interviewee_name: '', interviewee_title: '', language: 'en' });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [mgmtAuditing, setMgmtAuditing] = useState(false);
  const [letterDownloading, setLetterDownloading] = useState(false);
  const [mgmtResult, setMgmtResult] = useState<any>(null);

  const runMgmtInquiryAudit = async (interviewId: string) => {
    setMgmtAuditing(true);
    setMgmtResult(null);
    try {
      const r = await api.post(`/interviews/${interviewId}/mgmt-inquiry-audit`);
      const body = r.data;
      if (body.status === 'no_transcript') {
        addToast('Interview has no transcript to audit.', 'error');
        return;
      }
      setMgmtResult(body);
      const sig = Object.keys(body.risk_signals || {}).length;
      const tone = body.tone_score != null ? `tone ${body.tone_score.toFixed(0)}/100` : '—';
      addToast(`Mgmt-inquiry audit: ${sig} risk signal(s) · ${tone}`);
    } catch (e: any) {
      addToast(e?.response?.data?.detail || 'Mgmt-inquiry audit failed', 'error');
    } finally {
      setMgmtAuditing(false);
    }
  };

  const downloadMgmtLetter = async (interviewId: string) => {
    setLetterDownloading(true);
    try {
      const r = await api.get(`/interviews/${interviewId}/mgmt-letter.pdf`, { responseType: 'blob' });
      const blob = new Blob([r.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const disp = (r.headers?.['content-disposition'] as string | undefined) || '';
      const m = disp.match(/filename="?([^";]+)"?/);
      link.download = m?.[1] ?? `auditlens-mgmt-letter-${interviewId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      addToast('Management letter exported');
    } catch {
      addToast('PDF export failed', 'error');
    } finally {
      setLetterDownloading(false);
    }
  };
  const addToast = (message: string, type: ToastType = 'success') => {
    const id = ++_tid;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  };

  useEffect(() => {
    api.get<Engagement[]>('/engagements').then((r) => setEngagements(r.data));
  }, []);

  useEffect(() => {
    if (!selectedEngId) return;
    setLoading(true);
    api.get<Interview[]>(`/interviews/${selectedEngId}`)
      .then((r) => {
        // Deduplicate by id to guard against React StrictMode double-fetch or backend duplication
        const seen = new Set<string>();
        const unique = r.data.filter((iv) => {
          if (seen.has(iv.id)) return false;
          seen.add(iv.id);
          return true;
        });
        setInterviews(unique);
      })
      .finally(() => setLoading(false));
  }, [selectedEngId]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedEngId || !form.interviewee_name) {
      alert('Please fill in interviewee name before uploading');
      return;
    }
    setUploading(true);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('engagement_id', selectedEngId);
    fd.append('interviewee_name', form.interviewee_name);
    fd.append('interviewee_title', form.interviewee_title);
    fd.append('language', form.language);

    try {
      addToast(`Transcribing ${file.name} with Whisper v3 — this may take 30–60 seconds...`, 'info');
      const { data } = await api.post<Interview>('/interviews/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setInterviews((prev) => [data, ...prev]);
      setSelected(data);
      addToast(`Interview with ${data.interviewee_name} transcribed and summarized with GPT-4.1`);
    } catch {
      addToast('Transcription failed. Check the file format (WAV/MP3/M4A) and try again.', 'error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <ToastContainer toasts={toasts} remove={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold text-gray-900">Management Interviews</h1>
            <AIBadge model="whisper-v3" />
            <AIBadge model="gpt-4.1" label="Summary AI" />
          </div>
          <p className="text-gray-500 text-sm">Whisper v3 transcription + GPT-4.1 summary &amp; follow-up tracker</p>
        </div>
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
      </div>

      {selectedEngId && (
        <div className="card p-5 mb-6">
          <h3 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
            <Mic className="w-4 h-4 text-blue-500" />
            Upload Interview Recording
          </h3>
          <div className="grid grid-cols-3 gap-4 mb-4">
            {[
              { name: 'interviewee_name', label: 'Interviewee Name', type: 'text', required: true },
              { name: 'interviewee_title', label: 'Title / Position', type: 'text', required: false },
              { name: 'language', label: 'Language', type: 'select' },
            ].map(({ name, label, type, required }) => (
              <div key={name}>
                <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
                {type === 'select' ? (
                  <select
                    value={(form as any)[name]}
                    onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  >
                    <option value="en">English</option>
                    <option value="fr">French</option>
                    <option value="es">Spanish</option>
                    <option value="de">German</option>
                  </select>
                ) : (
                  <input
                    type={type}
                    value={(form as any)[name]}
                    onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
                    required={required}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                  />
                )}
              </div>
            ))}
          </div>
          <label className="btn-primary flex items-center gap-2 w-fit cursor-pointer">
            {uploading ? <Spinner size="sm" /> : <Upload className="w-4 h-4" />}
            {uploading ? 'Transcribing with Whisper v3...' : 'Upload Audio (WAV/MP3/M4A)'}
            <input type="file" className="hidden" accept=".wav,.mp3,.m4a,.ogg,.webm" onChange={handleUpload} disabled={uploading} />
          </label>
          {uploading && (
            <div className="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full border-2 border-blue-300 border-t-blue-600 animate-spin flex-shrink-0" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-blue-800">AI processing pipeline running...</p>
                  <div className="flex items-center gap-2 mt-1.5 text-xs text-blue-600">
                    <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 bg-blue-600 rounded-full animate-pulse" />Step 1: Audio received</span>
                    <span>→</span>
                    <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-pulse" style={{ animationDelay: '0.3s' }} />Step 2: Transcribing (Whisper v3)</span>
                    <span>→</span>
                    <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 bg-blue-300 rounded-full animate-pulse" style={{ animationDelay: '0.6s' }} />Step 3: Summarizing (GPT-4.1)</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex gap-6">
        {/* List */}
        <div className="w-80 flex-shrink-0 space-y-2">
          {loading ? (
            Array.from({ length: 3 }).map((_, i) => <ListItemSkeleton key={i} />)
          ) : interviews.length === 0 ? (
            !selectedEngId ? (
              <div className="card p-8 text-center">
                <Mic className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                <p className="text-sm text-gray-400">Select an engagement to view interviews</p>
              </div>
            ) : (
              <div className="card p-8 text-center">
                <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center mx-auto mb-3">
                  <Mic className="w-6 h-6 text-blue-600" />
                </div>
                <p className="text-sm font-semibold text-gray-700 mb-1">No interviews yet</p>
                <p className="text-xs text-gray-400 leading-relaxed">
                  Upload an audio recording above to transcribe and summarize your first management interview with Whisper v3 + GPT-4.1.
                </p>
              </div>
            )
          ) : (
            interviews.map((iv) => (
              <button
                key={iv.id}
                onClick={() => setSelected(iv)}
                className={clsx(
                  'w-full text-left card p-4 transition-all',
                  selected?.id === iv.id ? 'ring-2 ring-blue-500' : 'hover:shadow-md'
                )}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-medium text-gray-900 text-sm truncate">{iv.interviewee_name}</span>
                  <span className="text-xs text-gray-400 capitalize">{iv.status}</span>
                </div>
                <p className="text-xs text-gray-500">{iv.interviewee_title}</p>
                <p className="text-xs text-gray-400 mt-1">{new Date(iv.created_at).toLocaleDateString()}</p>
              </button>
            ))
          )}
        </div>

        {/* Detail */}
        {selected && (
          <div className="flex-1 space-y-4">
            {/* Voice ↔ PCAOB AS 2401 Management Inquiry Audit */}
            <div className="card p-5 border-l-4 border-violet-500">
              <div className="flex items-start justify-between gap-3 flex-wrap mb-2">
                <div>
                  <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                    🎙️ Voice ↔ Management Inquiry Audit
                  </h3>
                  <p className="text-xs text-gray-500 mt-1">
                    PCAOB AS 2401 management-override risk signals + ASC 850 related-party check + JE contradictions.
                  </p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button
                    onClick={() => runMgmtInquiryAudit(selected.id)}
                    disabled={mgmtAuditing}
                    className="px-3 py-1.5 bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-medium rounded-lg"
                  >
                    {mgmtAuditing ? 'Auditing…' : 'Run Mgmt-Inquiry Audit'}
                  </button>
                  <button
                    onClick={() => downloadMgmtLetter(selected.id)}
                    disabled={letterDownloading}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-medium rounded-lg"
                  >
                    {letterDownloading ? 'Exporting…' : '📄 Management Letter'}
                  </button>
                </div>
              </div>
              {mgmtResult && (
                <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2">
                  <div className="bg-violet-50 border border-violet-200 rounded p-2 text-center">
                    <div className="text-violet-900 font-bold text-sm">{Object.keys(mgmtResult.risk_signals || {}).length}</div>
                    <div className="text-violet-600 text-[10px] uppercase">Risk signals</div>
                  </div>
                  <div className="bg-rose-50 border border-rose-200 rounded p-2 text-center">
                    <div className="text-rose-900 font-bold text-sm">{mgmtResult.missing_related_parties?.length ?? 0}</div>
                    <div className="text-rose-600 text-[10px] uppercase">Missing RPs</div>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded p-2 text-center">
                    <div className="text-amber-900 font-bold text-sm">{mgmtResult.je_contradictions?.length ?? 0}</div>
                    <div className="text-amber-600 text-[10px] uppercase">JE contradictions</div>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded p-2 text-center">
                    <div className="text-emerald-900 font-bold text-sm">{mgmtResult.tone_score != null ? mgmtResult.tone_score.toFixed(0) : '—'}</div>
                    <div className="text-emerald-600 text-[10px] uppercase">Tone /100</div>
                  </div>
                </div>
              )}
            </div>

            {/* Summary */}
            {selected.gpt_summary && (
              <div className="card p-5">
                <h3 className="font-semibold text-gray-900 mb-3">AI Summary</h3>
                <p className="text-sm text-gray-700 leading-relaxed">{selected.gpt_summary}</p>
              </div>
            )}

            {/* Follow-ups */}
            {selected.follow_up_items && selected.follow_up_items.length > 0 && (
              <div className="card p-5">
                <h3 className="font-semibold text-gray-900 mb-3">Follow-Up Items</h3>
                <ul className="space-y-2">
                  {selected.follow_up_items.map((item, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm">
                      <ChevronRight className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
                      <span className="text-gray-700">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Transcript */}
            {selected.transcript && (
              <div className="card p-5">
                <h3 className="font-semibold text-gray-900 mb-3">Full Transcript</h3>
                <div className="bg-gray-50 rounded-lg p-4 max-h-96 overflow-y-auto">
                  <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{selected.transcript}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
