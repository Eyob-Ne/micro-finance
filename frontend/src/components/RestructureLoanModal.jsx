import { useState } from 'react';
import toast from 'react-hot-toast';
import {
  X,
  RefreshCw,
  Calendar,
  DollarSign,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Loader2,
  FileText,
  Building,
} from 'lucide-react';
import api from '../api/axios.js';

export default function RestructureLoanModal({ loan, onClose, onRestructured }) {
  const [newTerm, setNewTerm] = useState(12);
  const [graceDays, setGraceDays] = useState(0);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!loan) return null;

  const remainingBalance = Number(loan.outstanding_balance || loan.total_overdue_amount || 0);
  const calculatedInstallment = newTerm > 0
    ? (remainingBalance / Number(newTerm)).toFixed(2)
    : '0.00';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!newTerm || Number(newTerm) < 1) {
      toast.error('Please enter a valid term');
      return;
    }
    if (!reason || reason.trim().length < 5) {
      toast.error('Please enter a detailed restructuring justification');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post(`/arrears/${loan.loan_id}/restructure`, {
        new_term_months: Number(newTerm),
        grace_days: Number(graceDays || 0),
        reason: reason.trim(),
      });

      toast.success(res.data.message || 'Loan restructured successfully');
      if (onRestructured) onRestructured();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Restructuring failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-lg rounded-3xl bg-white shadow-2xl overflow-hidden my-6 border border-slate-200">
        <div className="flex items-center justify-between bg-gradient-to-r from-purple-950 via-indigo-900 to-purple-900 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-purple-950 shadow-md">
              <RefreshCw className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold">Restructure Delinquent Loan</h3>
              <p className="text-xs text-purple-200/80">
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {/* Current Status Box */}
          <div className="grid grid-cols-2 gap-3 bg-purple-50 p-4 rounded-2xl border border-purple-200">
            <div>
              <span className="text-slate-500 block">Remaining Loan Balance</span>
              <span className="font-extrabold text-purple-950 text-sm">
                ETB {remainingBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Current Term / Status</span>
              <span className="font-bold text-slate-800 text-sm">
                {loan.term_months} Months ({loan.loan_status})
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                New Repayment Term (Months) *
              </label>
              <input
                type="number"
                min="1"
                max="60"
                required
                value={newTerm}
                onChange={(e) => setNewTerm(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-purple-600"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Grace Period (Days)
              </label>
              <input
                type="number"
                min="0"
                max="90"
                value={graceDays}
                onChange={(e) => setGraceDays(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-purple-600"
              />
            </div>
          </div>

          {/* New Installment Estimate */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 flex justify-between items-center text-emerald-950">
            <div>
              <span className="font-bold block">Estimated New Monthly Installment:</span>
              <span className="text-[11px] text-emerald-700">Amortized evenly over {newTerm} months</span>
            </div>
            <span className="text-sm font-extrabold text-emerald-800">
              ETB {Number(calculatedInstallment).toLocaleString(undefined, { minimumFractionDigits: 2 })} / mo
            </span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Restructuring Committee Justification & Rationale *
            </label>
            <textarea
              rows={3}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Agricultural flood recovery agreement; borrower cash flow assessed and agreed on 12-month re-amortization schedule..."
              className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-900 outline-none focus:border-purple-600"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-5 py-2 font-bold text-white shadow-md hover:bg-purple-800 transition disabled:opacity-50"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {submitting ? 'Restructuring...' : 'Confirm Restructure'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
