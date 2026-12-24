import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ShieldCheck,
  Clock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  HelpCircle,
  TrendingUp,
  FileText,
  User,
  Users,
  Eye,
  ArrowRight,
  Loader2,
  Check,
  X,
  Building,
  Phone,
  CreditCard,
  Percent,
} from 'lucide-react';
import api from '../../api/axios.js';

export default function BccDashboard() {
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedLoan, setSelectedLoan] = useState(null);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewAction, setReviewAction] = useState('approve');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchLoans = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/loans');
      setLoans(data.loans || []);
    } catch (err) {
      toast.error('Failed to load loan applications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLoans();
  }, []);

  const pendingLoans = loans.filter((l) => l.status === 'pending');
  const highValuePending = pendingLoans.filter((l) => Number(l.principal) > 50000);
  const regularPending = pendingLoans.filter((l) => Number(l.principal) <= 50000);
  const approvedLoans = loans.filter((l) => l.bcc_status === 'approved' || l.status === 'approved');
  const moreInfoLoans = loans.filter((l) => l.status === 'more_info_required');

  const openReviewModal = async (loan) => {
    try {
      const { data } = await api.get(`/loans/${loan.id}`);
      setSelectedLoan(data);
      setRemarks('');
      setReviewAction('approve');
      setReviewModalOpen(true);
    } catch (err) {
      toast.error('Failed to fetch full loan details');
    }
  };

  const submitReview = async () => {
    if (!selectedLoan?.loan?.id) return;
    setSubmitting(true);
    try {
      const { data } = await api.put(`/loans/${selectedLoan.loan.id}/bcc-review`, {
        action: reviewAction,
        remarks,
      });
      toast.success(data.message || 'Review submitted successfully');
      setReviewModalOpen(false);
      fetchLoans();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to submit review');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-indigo-100 text-indigo-700">
              <ShieldCheck className="h-6 w-6" />
            </span>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Branch Credit Committee (BCC)
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Review loan applications, evaluate Debt-to-Income (DTI), verify collateral, and authorize approvals.
          </p>
        </div>
        <button
          onClick={fetchLoans}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <Clock className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Pending BCC Review
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Clock className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-black text-slate-900">{pendingLoans.length}</p>
          <p className="mt-1 text-xs text-slate-400">
            {regularPending.length} Standard &middot; {highValuePending.length} High-Value
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              High-Value (&gt; 50k ETB)
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
              <TrendingUp className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-black text-purple-700">{highValuePending.length}</p>
          <p className="mt-1 text-xs text-purple-600 font-medium">Auto-escalates to Branch Manager</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Approved Applications
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-black text-emerald-700">{approvedLoans.length}</p>
          <p className="mt-1 text-xs text-slate-400">Ready or disbursed by Cashier</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              More Info Required
            </span>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <HelpCircle className="h-5 w-5" />
            </span>
          </div>
          <p className="mt-3 text-3xl font-black text-blue-700">{moreInfoLoans.length}</p>
          <p className="mt-1 text-xs text-slate-400">Returned to Loan Officers</p>
        </div>
      </div>

      {/* Pending Applications Queue */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 bg-slate-50/80 px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Applications Awaiting Credit Committee Action</h2>
            <p className="text-xs text-slate-500">Select an application to evaluate DTI ratio, inspect collateral, and vote.</p>
          </div>
          <span className="rounded-lg bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
            {pendingLoans.length} to review
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-6 py-3.5">Client</th>
                <th className="px-6 py-3.5">Loan Code & Product</th>
                <th className="px-6 py-3.5">Principal</th>
                <th className="px-6 py-3.5">DTI Ratio</th>
                <th className="px-6 py-3.5">Threshold</th>
                <th className="px-6 py-3.5">Applied Date</th>
                <th className="px-6 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                [...Array(4)].map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-6 py-4"><div className="h-4 w-32 rounded bg-slate-200" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-28 rounded bg-slate-200" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-20 rounded bg-slate-200" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-16 rounded bg-slate-200" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-24 rounded bg-slate-200" /></td>
                    <td className="px-6 py-4"><div className="h-4 w-20 rounded bg-slate-200" /></td>
                    <td className="px-6 py-4 text-right"><div className="ml-auto h-8 w-24 rounded bg-slate-200" /></td>
                  </tr>
                ))
              ) : pendingLoans.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-16 text-center">
                    <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-500" />
                    <h3 className="text-base font-bold text-slate-800">Queue is clear!</h3>
                    <p className="text-xs text-slate-400 mt-1">No pending loan applications requiring BCC review right now.</p>
                  </td>
                </tr>
              ) : (
                pendingLoans.map((loan) => {
                  const isHighValue = Number(loan.principal) > 50000;
                  const dti = Number(loan.dti_ratio || 0);
                  const isDtiRisky = dti > 40;

                  return (
                    <tr key={loan.id} className="transition hover:bg-slate-50/70">
                      <td className="px-6 py-4">
                        <div className="font-bold text-slate-900">
                          {loan.first_name} {loan.last_name}
                        </div>
                        <div className="text-xs text-slate-400">ID: {loan.national_id}</div>
                      </td>

                      <td className="px-6 py-4">
                        <div className="font-semibold text-slate-800">{loan.product_name}</div>
                        <div className="text-xs font-mono text-slate-400">{loan.loan_code || `LN-${loan.id?.slice(0, 8)}`}</div>
                      </td>

                      <td className="px-6 py-4 font-black text-slate-900">
                        ETB {Number(loan.principal).toLocaleString()}
                      </td>

                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ring-inset ${
                            isDtiRisky
                              ? 'bg-rose-50 text-rose-700 ring-rose-200'
                              : 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                          }`}
                        >
                          <Percent className="h-3 w-3" />
                          {dti ? `${dti}%` : 'N/A'}
                        </span>
                      </td>

                      <td className="px-6 py-4">
                        {isHighValue ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-purple-50 px-2 py-0.5 text-xs font-bold text-purple-700 border border-purple-200">
                            BM Approval Required
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                            BCC Final Tier
                          </span>
                        )}
                      </td>

                      <td className="px-6 py-4 text-xs text-slate-500">
                        {loan.applied_at ? new Date(loan.applied_at).toLocaleDateString() : '—'}
                      </td>

                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={() => openReviewModal(loan)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-700"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Review</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Review Modal */}
      {reviewModalOpen && selectedLoan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-3xl rounded-3xl bg-white p-6 sm:p-8 shadow-2xl my-8">
            <button
              onClick={() => setReviewModalOpen(false)}
              className="absolute right-5 top-5 rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>

            {/* Modal Title */}
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-xl font-black text-slate-900">
                  Credit Committee Appraisal & Decision
                </h3>
                <p className="text-xs text-slate-500">
                  Loan Code: <span className="font-mono font-bold text-slate-700">{selectedLoan.loan?.loan_code || selectedLoan.loan?.id}</span> &middot; Client: <span className="font-bold text-slate-800">{selectedLoan.loan?.first_name} {selectedLoan.loan?.last_name}</span>
                </p>
              </div>
            </div>

            {/* Detailed Appraisal Grid */}
            <div className="mt-6 space-y-6 max-h-[60vh] overflow-y-auto pr-1">
              {/* Core Financials */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase">Requested Principal</span>
                  <p className="mt-1 text-base font-black text-slate-900">ETB {Number(selectedLoan.loan?.principal).toLocaleString()}</p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase">Interest & Term</span>
                  <p className="mt-1 text-base font-black text-slate-900">{selectedLoan.loan?.interest_rate}% ({selectedLoan.loan?.term_months} mos)</p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase">Total Repayable</span>
                  <p className="mt-1 text-base font-black text-slate-900">ETB {Number(selectedLoan.loan?.total_repayable).toLocaleString()}</p>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase">DTI Ratio</span>
                  <p className={`mt-1 text-base font-black ${Number(selectedLoan.loan?.dti_ratio) > 40 ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {selectedLoan.loan?.dti_ratio ? `${selectedLoan.loan?.dti_ratio}%` : 'N/A'}
                  </p>
                </div>
              </div>

              {/* Purpose & Description */}
              <div className="rounded-2xl border border-slate-200/80 p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Loan Purpose & Business</h4>
                <p className="text-sm font-semibold text-slate-800">{selectedLoan.loan?.purpose || 'Business activity'}</p>
                {selectedLoan.loan?.business_description && (
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{selectedLoan.loan?.business_description}</p>
                )}
              </div>

              {/* Financial Breakdown (DTI Inputs) */}
              <div className="rounded-2xl border border-slate-200/80 p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Applicant Monthly Cash Flow</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <span className="text-slate-400 block">Business Income:</span>
                    <span className="font-bold text-slate-800">ETB {Number(selectedLoan.loan?.monthly_business_income || 0).toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Other Income:</span>
                    <span className="font-bold text-slate-800">ETB {Number(selectedLoan.loan?.monthly_other_income || 0).toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Living Expenses:</span>
                    <span className="font-bold text-slate-800">ETB {Number(selectedLoan.loan?.monthly_expenses || 0).toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Existing Debt Obligations:</span>
                    <span className="font-bold text-slate-800">ETB {Number(selectedLoan.loan?.existing_loan_obligations || 0).toLocaleString()}</span>
                  </div>
                </div>
              </div>

              {/* Collateral Details */}
              <div className="rounded-2xl border border-slate-200/80 p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Pledged Collateral</h4>
                {selectedLoan.collaterals?.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No physical collateral registered for this loan.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedLoan.collaterals?.map((c) => (
                      <div key={c.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-xs">
                        <div>
                          <span className="font-bold text-slate-800">{c.type}</span>
                          <span className="ml-2 text-slate-500">{c.description}</span>
                          {c.location && <span className="ml-2 text-slate-400">({c.location})</span>}
                        </div>
                        <span className="font-bold text-emerald-700">Valued at ETB {Number(c.estimated_value).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Guarantors */}
              <div className="rounded-2xl border border-slate-200/80 p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Guarantors</h4>
                {selectedLoan.guarantors?.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No external guarantors listed.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedLoan.guarantors?.map((g) => (
                      <div key={g.id} className="rounded-xl bg-slate-50 p-3 text-xs">
                        <div className="flex items-center justify-between font-bold text-slate-800">
                          <span>Guarantor #{g.guarantor_number}: {g.full_name}</span>
                          <span className="text-slate-500 font-normal">{g.relationship}</span>
                        </div>
                        <div className="mt-1 text-slate-500">Phone: {g.phone} &middot; ID: {g.national_id}</div>
                        <div className="mt-1 font-semibold text-emerald-700">Income: ETB {Number(g.monthly_income).toLocaleString()}/mo</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Committee Decision Section */}
              <div className="rounded-2xl border-2 border-indigo-100 bg-indigo-50/40 p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-900 mb-3">Committee Vote & Remarks</h4>
                <div className="grid grid-cols-3 gap-3 mb-4">
                  <button
                    type="button"
                    onClick={() => setReviewAction('approve')}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
                      reviewAction === 'approve'
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30 ring-2 ring-emerald-500'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Check className="h-4 w-4" />
                    <span>Approve / Endorse</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setReviewAction('more_info_required')}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
                      reviewAction === 'more_info_required'
                        ? 'bg-amber-600 text-white shadow-md shadow-amber-600/30 ring-2 ring-amber-500'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <HelpCircle className="h-4 w-4" />
                    <span>Request More Info</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setReviewAction('reject')}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
                      reviewAction === 'reject'
                        ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30 ring-2 ring-rose-500'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <X className="h-4 w-4" />
                    <span>Reject Loan</span>
                  </button>
                </div>

                {reviewAction === 'approve' && Number(selectedLoan.loan?.principal) > 50000 && (
                  <div className="mb-3 rounded-xl bg-purple-100/70 p-3 text-xs text-purple-900">
                    <strong>Note:</strong> Because this loan exceeds ETB 50,000, approving it will endorse and escalate the file to the <strong>Branch Manager</strong> for final sign-off.
                  </div>
                )}

                <textarea
                  rows={3}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Enter committee appraisal notes or reason for rejection/info request..."
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div className="mt-6 flex justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setReviewModalOpen(false)}
                className="rounded-xl border border-slate-200 px-5 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={submitReview}
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-600/20 hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{submitting ? 'Submitting...' : 'Submit Decision'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
