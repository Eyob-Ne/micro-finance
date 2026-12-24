import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  X,
  Phone,
  MessageSquare,
  MapPin,
  Users,
  AlertTriangle,
  Calendar,
  DollarSign,
  Clock,
  History,
  CheckCircle2,
  Loader2,
  Plus,
} from 'lucide-react';
import api from '../api/axios.js';

const ACTION_TYPES = [
  { value: 'phone_call', label: 'Phone Call with Borrower', icon: Phone },
  { value: 'sms_reminder', label: 'SMS Overdue Reminder', icon: MessageSquare },
  { value: 'field_visit', label: 'Field / Business Visit', icon: MapPin },
  { value: 'guarantor_summon', label: 'Guarantor Contact / Summon', icon: Users },
  { value: 'formal_warning', label: 'Formal Legal Default Warning', icon: AlertTriangle },
];

const OUTCOMES = [
  { value: 'promised_payment', label: 'Promised Payment' },
  { value: 'restructure_requested', label: 'Restructure Requested by Client' },
  { value: 'unreachable', label: 'Borrower Unreachable / Phone Off' },
  { value: 'refused', label: 'Borrower Refused / Hostile' },
  { value: 'dispute', label: 'Payment Disputed / Verification Needed' },
];

export default function RecoveryActionModal({ loan, onClose, onActionLogged }) {
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [history, setHistory] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const [actionType, setActionType] = useState('phone_call');
  const [outcome, setOutcome] = useState('promised_payment');
  const [promiseDate, setPromiseDate] = useState('');
  const [promiseAmount, setPromiseAmount] = useState('');
  const [notes, setNotes] = useState('');

  const fetchHistory = async () => {
    if (!loan?.loan_id) return;
    setLoadingHistory(true);
    try {
      const res = await api.get(`/arrears/${loan.loan_id}/actions`);
      setHistory(res.data?.actions || []);
    } catch (err) {
      toast.error('Failed to load recovery history');
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [loan?.loan_id]);

  if (!loan) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        action_type: actionType,
        outcome,
        promise_date: promiseDate || null,
        promise_amount: promiseAmount ? Number(promiseAmount) : null,
        notes: notes.trim(),
      };

      const res = await api.post(`/arrears/${loan.loan_id}/actions`, payload);
      toast.success(res.data.message || 'Recovery follow-up logged');

      // Reset input fields
      setNotes('');
      setPromiseDate('');
      setPromiseAmount('');
      fetchHistory();
      if (onActionLogged) onActionLogged();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to log recovery action');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-2xl rounded-3xl bg-white shadow-2xl overflow-hidden my-6 border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between bg-gradient-to-r from-amber-900 via-amber-800 to-orange-800 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-amber-950 shadow-md">
              <Phone className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold">Log Arrears Recovery Follow-Up</h3>
              <p className="text-xs text-amber-200/80">
                Loan #{loan.loan_id?.substring(0, 8)} — {loan.first_name} {loan.last_name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-2 hover:bg-white/15 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[82vh] overflow-y-auto p-6 space-y-6">
          {/* Quick Arrears Overview */}
          <div className="grid grid-cols-3 gap-3 rounded-2xl bg-amber-50 p-4 border border-amber-200 text-xs">
            <div>
              <span className="text-slate-500 block">Days Overdue</span>
              <span className="font-extrabold text-rose-700 text-sm">{loan.days_overdue} Days</span>
            </div>
            <div>
              <span className="text-slate-500 block">Total Overdue</span>
              <span className="font-extrabold text-slate-900 text-sm">
                ETB {Number(loan.total_overdue_amount || 0).toLocaleString()}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Borrower Phone</span>
              <span className="font-bold text-slate-800 text-sm">{loan.phone || 'N/A'}</span>
            </div>
          </div>

          {/* New Follow-up Form */}
          <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-slate-200 p-4 bg-white shadow-sm">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-2">
              <Plus className="h-4 w-4 text-amber-600" /> Record New Contact Action
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Action Type *</label>
                <select
                  value={actionType}
                  onChange={(e) => setActionType(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-amber-500"
                >
                  {ACTION_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Outcome *</label>
                <select
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-amber-500"
                >
                  {OUTCOMES.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Promised Payment Date</label>
                <input
                  type="date"
                  value={promiseDate}
                  onChange={(e) => setPromiseDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Promised Amount (ETB)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={promiseAmount}
                  onChange={(e) => setPromiseAmount(e.target.value)}
                  placeholder="Optional promise amount..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Detailed Follow-up Remarks:</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="What did the borrower say? Next follow-up steps agreed..."
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-800 outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-5 py-2 text-xs font-bold text-white shadow-md hover:bg-amber-700 transition disabled:opacity-50"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {submitting ? 'Saving...' : 'Save Follow-Up'}
              </button>
            </div>
          </form>

          {/* Recovery Action History */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
              <History className="h-4 w-4 text-slate-500" />
              Follow-Up Audit History ({history.length})
            </h4>

            {loadingHistory ? (
              <div className="py-6 text-center text-xs text-slate-400">Loading history...</div>
            ) : history.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-4 text-xs italic text-slate-400 text-center border border-dashed border-slate-200">
                No previous follow-up actions recorded for this loan yet.
              </p>
            ) : (
              <div className="space-y-2">
                {history.map((h) => (
                  <div key={h.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between font-bold text-slate-800">
                      <span className="capitalize text-amber-900">{h.action_type.replace('_', ' ')}</span>
                      <span className="text-[11px] text-slate-500 font-normal">
                        {new Date(h.created_at).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600 text-[11px]">
                      <span>Outcome: <strong className="capitalize text-slate-800">{h.outcome?.replace('_', ' ') || 'None'}</strong></span>
                      {h.promise_date && (
                        <span>| Promised: <strong>{new Date(h.promise_date).toLocaleDateString()}</strong> {h.promise_amount ? `(ETB ${Number(h.promise_amount).toLocaleString()})` : ''}</span>
                      )}
                      <span>| Officer: <strong>{h.performed_by_name}</strong></span>
                    </div>
                    {h.notes && (
                      <p className="text-slate-600 italic text-[11px] bg-white p-2 rounded-lg border border-slate-100 mt-1">
                        "{h.notes}"
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
