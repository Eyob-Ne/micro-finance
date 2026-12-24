import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  X,
  Calculator,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ArrowDownRight,
  ArrowUpRight,
  DollarSign,
  FileCheck,
  Building,
  UserCheck,
  Loader2,
  Sparkles,
} from 'lucide-react';
import api from '../api/axios.js';

export default function DailyReconciliationModal({ isOpen, onClose, onSubmitted }) {
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [summary, setSummary] = useState(null);

  // Form fields
  const [openingCash, setOpeningCash] = useState(0);
  const [actualCash, setActualCash] = useState('');
  const [notes, setNotes] = useState('');

  const fetchSummary = async (targetDate) => {
    setLoading(true);
    try {
      const res = await api.get(`/reconciliation/summary?date=${targetDate}`);
      setSummary(res.data);

      if (res.data?.reconciliation) {
        setOpeningCash(Number(res.data.reconciliation.opening_cash) || 0);
        setActualCash(String(res.data.reconciliation.actual_cash_counted || ''));
        setNotes(res.data.reconciliation.notes || '');
      } else {
        setOpeningCash(Number(res.data?.opening_cash) || 0);
        setActualCash('');
        setNotes('');
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to fetch daily summary');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchSummary(date);
    }
  }, [isOpen, date]);

  if (!isOpen) return null;

  const totalCashIn = Number(summary?.inflows?.total_cash_in || 0);
  const totalCashOut = Number(summary?.outflows?.total_cash_out || 0);
  const openCashNum = Number(openingCash || 0);
  const systemCalculatedCash = Math.round((openCashNum + totalCashIn - totalCashOut + Number.EPSILON) * 100) / 100;

  const countedNum = actualCash !== '' ? Number(actualCash) : null;
  const difference = countedNum !== null ? Math.round((countedNum - systemCalculatedCash + Number.EPSILON) * 100) / 100 : null;

  const existingRec = summary?.reconciliation;
  const isApproved = existingRec?.status === 'approved';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (actualCash === '' || isNaN(Number(actualCash))) {
      toast.error('Please enter the actual physical cash counted');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        reconciliation_date: date,
        opening_cash: openCashNum,
        actual_cash_counted: Number(actualCash),
        notes: notes.trim(),
      };
      const res = await api.post('/reconciliation/submit', payload);
      toast.success(res.data.message || 'Daily reconciliation submitted successfully');
      fetchSummary(date);
      if (onSubmitted) onSubmitted();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to submit reconciliation');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-3xl rounded-3xl bg-white shadow-2xl overflow-hidden my-8">
        {/* Header */}
        <div className="flex items-center justify-between bg-gradient-to-r from-emerald-950 via-teal-900 to-emerald-800 px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-400 text-emerald-950 shadow-lg shadow-amber-400/30">
              <Calculator className="h-6 w-6" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold">Daily Teller Cash Reconciliation (EOD)</h3>
                <span className="rounded-full bg-emerald-800/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                  FR-26
                </span>
              </div>
              <p className="text-xs text-emerald-200/80">
                End-of-day physical cash verification & Branch Manager sign-off
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-2 transition hover:bg-white/15"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[80vh] overflow-y-auto p-6 space-y-6">
          {/* Top Bar: Date Selector & Teller / Branch Info */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-slate-50 p-4 border border-slate-200/70">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-emerald-700" />
              <label htmlFor="recon-date" className="text-xs font-bold text-slate-700">Reconciliation Date:</label>
              <input
                id="recon-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              {summary?.branch && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-100/70 px-2.5 py-1 font-semibold text-emerald-800">
                  <Building className="h-3.5 w-3.5" />
                  {summary.branch.branch_name} ({summary.branch.branch_code})
                </span>
              )}
              {existingRec?.status ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-bold capitalize ${
                    existingRec.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-800'
                      : existingRec.status === 'rejected'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {existingRec.status === 'approved' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : existingRec.status === 'rejected' ? (
                    <AlertTriangle className="h-3.5 w-3.5" />
                  ) : (
                    <Clock className="h-3.5 w-3.5" />
                  )}
                  {existingRec.status === 'submitted' ? 'Awaiting BM Sign-Off' : existingRec.status}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-200 px-2.5 py-1 font-bold text-slate-700">
                  Not Submitted
                </span>
              )}
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 text-slate-500 gap-2">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
              <p className="text-xs font-medium">Calculating daily transaction aggregates...</p>
            </div>
          ) : (
            <>
              {/* Transactions Grid: Inflows vs Outflows */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Cash Inflows */}
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-emerald-200/60 pb-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                      <ArrowDownRight className="h-4 w-4 text-emerald-600" />
                      Cash Inflows (Receipts)
                    </span>
                    <span className="text-sm font-extrabold text-emerald-700">
                      ETB {totalCashIn.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between items-center text-slate-700">
                      <span>Loan Repayments ({summary?.inflows?.repayments_count || 0})</span>
                      <span className="font-semibold">
                        ETB {Number(summary?.inflows?.repayments_cash || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-slate-700">
                      <span>Savings Deposits ({summary?.inflows?.deposits_count || 0})</span>
                      <span className="font-semibold">
                        ETB {Number(summary?.inflows?.deposits_cash || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Cash Outflows */}
                <div className="rounded-2xl border border-rose-100 bg-rose-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between border-b border-rose-200/60 pb-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
                      <ArrowUpRight className="h-4 w-4 text-rose-600" />
                      Cash Outflows (Disbursements)
                    </span>
                    <span className="text-sm font-extrabold text-rose-700">
                      ETB {totalCashOut.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between items-center text-slate-700">
                      <span>Loan Disbursements ({summary?.outflows?.disbursements_count || 0})</span>
                      <span className="font-semibold">
                        ETB {Number(summary?.outflows?.disbursements_cash || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-slate-700">
                      <span>Savings Withdrawals ({summary?.outflows?.withdrawals_count || 0})</span>
                      <span className="font-semibold">
                        ETB {Number(summary?.outflows?.withdrawals_cash || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Physical Cash Reconciliation Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-sm">
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                    <FileCheck className="h-4 w-4 text-emerald-700" />
                    Physical Cash Count vs System Book Cash
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {/* Opening Cash */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Opening Cash (ETB)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={isApproved}
                        value={openingCash}
                        onChange={(e) => setOpeningCash(e.target.value)}
                        placeholder="0.00"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500 disabled:bg-slate-100"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">Cash in drawer at start of day</p>
                    </div>

                    {/* System Calculated Closing Cash */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        System Book Cash (ETB)
                      </label>
                      <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-900">
                        ETB {systemCalculatedCash.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">Opening + Inflows - Outflows</p>
                    </div>

                    {/* Actual Physical Cash Counted */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Physical Cash Counted (ETB) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        disabled={isApproved}
                        value={actualCash}
                        onChange={(e) => setActualCash(e.target.value)}
                        placeholder="Counted cash amount..."
                        className="w-full rounded-xl border-2 border-emerald-400 bg-white px-3 py-2 text-sm font-bold text-emerald-950 outline-none focus:border-emerald-600 disabled:bg-slate-100"
                      />
                      <p className="mt-1 text-[11px] text-slate-400">Physical notes & coins in vault</p>
                    </div>
                  </div>

                  {/* Live Variance / Difference Indicator */}
                  {difference !== null && (
                    <div
                      className={`flex items-center justify-between rounded-xl p-3 border ${
                        difference === 0
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : difference > 0
                          ? 'border-sky-300 bg-sky-50 text-sky-900'
                          : 'border-rose-300 bg-rose-50 text-rose-900'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {difference === 0 ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                        ) : (
                          <AlertTriangle className={`h-5 w-5 ${difference > 0 ? 'text-sky-600' : 'text-rose-600'}`} />
                        )}
                        <div>
                          <p className="text-xs font-bold">
                            {difference === 0
                              ? 'Cash Drawer Balanced'
                              : difference > 0
                              ? 'Cash Surplus / Overage'
                              : 'Cash Shortage / Deficit'}
                          </p>
                          <p className="text-[11px] opacity-80">
                            {difference === 0
                              ? 'Physical count matches system ledger perfectly.'
                              : difference > 0
                              ? 'Physical cash exceeds system calculation. Branch Manager review required.'
                              : 'Physical cash is lower than system records. Audit note required.'}
                          </p>
                        </div>
                      </div>
                      <div className="text-right font-extrabold text-sm">
                        {difference > 0 ? `+ETB ${difference.toLocaleString(undefined, { minimumFractionDigits: 2 })}` : `ETB ${difference.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
                      </div>
                    </div>
                  )}

                  {/* Notes / Variance Explanation */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Teller Notes / Variance Explanation:
                    </label>
                    <textarea
                      rows={2}
                      disabled={isApproved}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Enter any notes on denomination breakdown, reasons for surplus/shortage..."
                      className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-800 outline-none focus:border-emerald-500 disabled:bg-slate-100"
                    />
                  </div>
                </div>

                {/* Branch Manager Sign-Off Section if already reviewed */}
                {existingRec?.bm_signed_off_name && (
                  <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                        <UserCheck className="h-4 w-4 text-indigo-600" />
                        Branch Manager Sign-Off Audit
                      </span>
                      <span className="text-xs font-bold uppercase text-indigo-700">
                        {existingRec.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 space-y-1">
                      <p>
                        <strong>Reviewed By:</strong> {existingRec.bm_signed_off_name}
                      </p>
                      {existingRec.bm_signed_off_at && (
                        <p>
                          <strong>Signed-Off At:</strong> {new Date(existingRec.bm_signed_off_at).toLocaleString()}
                        </p>
                      )}
                      {existingRec.bm_notes && (
                        <p>
                          <strong>BM Remarks:</strong> {existingRec.bm_notes}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Footer Buttons */}
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-slate-200 px-5 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
                  >
                    Close
                  </button>
                  {!isApproved && (
                    <button
                      type="submit"
                      disabled={submitting || actualCash === ''}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-700 to-teal-700 px-6 py-2.5 text-xs font-bold text-white shadow-lg shadow-emerald-900/20 transition hover:from-emerald-800 hover:to-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Submitting...
                        </>
                      ) : (
                        <>
                          <FileCheck className="h-4 w-4" />
                          {existingRec ? 'Update & Re-Submit Reconciliation' : 'Submit Reconciliation (EOD)'}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
