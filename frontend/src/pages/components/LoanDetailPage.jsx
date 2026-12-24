import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  Check,
  X,
  Banknote,
  FileText,
  DollarSign,
  User,
  Calendar,
  Percent,
  Clock,
  AlertTriangle,
  Loader2,
  ShieldCheck,
  TrendingUp,
  HelpCircle,
  Building,
  Phone,
  Briefcase,
  Users,
  CreditCard,
  MapPin,
  Tag,
} from 'lucide-react';
import api from '../../api/axios.js';
import { useAuth } from '../../context/AuthContext.jsx';
import ReceiptModal from '../../components/ReceiptModal.jsx';

const STATUS_BADGES = {
  pending: 'bg-amber-100 text-amber-800 ring-amber-200',
  more_info_required: 'bg-blue-100 text-blue-800 ring-blue-200',
  approved: 'bg-sky-100 text-sky-800 ring-sky-200',
  disbursed: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
  active: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
  closed: 'bg-slate-100 text-slate-700 ring-slate-200',
  rejected: 'bg-rose-100 text-rose-800 ring-rose-200',
  restructured: 'bg-purple-100 text-purple-800 ring-purple-200',
  written_off: 'bg-gray-200 text-gray-800 ring-gray-300',
};

const SCHEDULE_STATUS_BADGES = {
  pending: 'bg-slate-100 text-slate-700 ring-slate-200',
  partial: 'bg-yellow-100 text-yellow-800 ring-yellow-200',
  paid: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
  overdue: 'bg-rose-100 text-rose-800 ring-rose-200',
};

export default function LoanDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [data, setData] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Review Modal State
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewAction, setReviewAction] = useState('approve');
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [activeReceipt, setActiveReceipt] = useState(null);

  const fetchLoan = async () => {
    setLoading(true);
    setNotFound(false);
    try {
      const res = await api.get(`/loans/${id}`);
      setData(res.data);
    } catch (err) {
      if (err.response?.status === 404) {
        setNotFound(true);
      } else {
        toast.error(err.response?.data?.error || 'Failed to load loan details');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLoan();
  }, [id]);

  const handleDisburse = async () => {
    setActionLoading(true);
    try {
      const { data: resData } = await api.put(`/loans/${id}/disburse`);
      toast.success(resData.message || 'Loan disbursed successfully in cash');
      if (resData.receipt) {
        setActiveReceipt(resData.receipt);
      }
      fetchLoan();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to disburse loan');
    } finally {
      setActionLoading(false);
    }
  };

  const handleExecuteReview = async () => {
    setActionLoading(true);
    try {
      const isBcc = user?.role === 'bcc';
      const endpoint = isBcc ? `/loans/${id}/bcc-review` : `/loans/${id}/bm-review`;
      const { data: resData } = await api.put(endpoint, {
        action: reviewAction,
        remarks: reviewRemarks,
      });
      toast.success(resData.message || 'Decision recorded');
      setShowReviewModal(false);
      fetchLoan();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Review failed');
    } finally {
      setActionLoading(false);
    }
  };

  if (notFound) {
    return (
      <div className="mx-auto max-w-7xl py-12 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <FileText className="h-8 w-8" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900">Loan not found</h2>
        <p className="mt-2 text-sm text-slate-500">The loan you requested does not exist or has been removed.</p>
        <Link
          to="/loans"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-emerald-700"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Loans
        </Link>
      </div>
    );
  }

  const loan = data?.loan;
  const schedules = data?.schedules || [];
  const repayments = data?.repayments || [];
  const collaterals = data?.collaterals || [];
  const guarantors = data?.guarantors || [];

  const role = user?.role;
  const isHighValue = Number(loan?.principal) > 50000;
  const canBccReview = ['admin', 'bcc'].includes(role) && (loan?.status === 'pending' || loan?.status === 'more_info_required');
  const canBmReview = ['admin', 'manager'].includes(role) && (loan?.status === 'pending' || loan?.status === 'more_info_required');
  const canDisburse = ['admin', 'cashier'].includes(role) && loan?.status === 'approved';

  const dti = Number(loan?.dti_ratio || 0);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Top back button & Action buttons */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>

        {/* Action buttons at top */}
        <div className="flex flex-wrap items-center gap-2.5">
          {canBccReview && (
            <button
              onClick={() => {
                setReviewAction('approve');
                setReviewRemarks('');
                setShowReviewModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-md hover:bg-indigo-700"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>BCC Appraisal Decision</span>
            </button>
          )}

          {canBmReview && (
            <button
              onClick={() => {
                setReviewAction('approve');
                setReviewRemarks('');
                setShowReviewModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2 text-sm font-bold text-white shadow-md hover:bg-purple-700"
            >
              <TrendingUp className="h-4 w-4" />
              <span>Manager Approval Decision</span>
            </button>
          )}

          {canDisburse && (
            <button
              disabled={actionLoading}
              onClick={handleDisburse}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 px-5 py-2 text-sm font-bold text-white shadow-md hover:shadow-lg disabled:opacity-60"
            >
              {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Banknote className="h-4 w-4" />}
              <span>Disburse Cash</span>
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="space-y-6">
          <div className="h-40 animate-pulse rounded-3xl bg-slate-200" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-200" />
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Header Card */}
          <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-100 px-3 py-1 font-mono text-sm font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                    <FileText className="h-4 w-4" /> {loan?.loan_code || `LN-${loan?.id?.slice(0, 8)}`}
                  </span>
                  {loan?.account_number && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1 font-mono text-xs font-bold text-slate-700">
                      Account #{loan.account_number}
                    </span>
                  )}
                  <span className="text-sm font-medium text-slate-500">
                    Product: <strong className="text-slate-900">{loan?.product_name || 'Standard'}</strong>
                  </span>
                  {isHighValue && (
                    <span className="rounded-md bg-purple-100 px-2.5 py-0.5 text-xs font-bold text-purple-800 border border-purple-200">
                      High-Value (&gt; 50k ETB)
                    </span>
                  )}
                </div>
                <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                  Client:{' '}
                  <Link
                    to={`/clients/${loan?.client_id}`}
                    className="text-emerald-700 hover:underline"
                  >
                    {loan?.first_name} {loan?.last_name}
                  </Link>
                </h1>
                <p className="mt-1 text-xs text-slate-500">
                  National ID: {loan?.national_id || '—'} &middot; Phone: {loan?.phone || '—'} &middot; Purpose: <strong className="text-slate-700">{loan?.purpose || 'General'}</strong>
                </p>
              </div>

              <div className="flex flex-col items-start gap-2 sm:items-end">
                <span
                  className={`inline-block rounded-full px-4 py-1.5 text-sm font-bold ring-1 ring-inset capitalize ${
                    STATUS_BADGES[loan?.status] || 'bg-slate-100 text-slate-700 ring-slate-200'
                  }`}
                >
                  Status: {loan?.status}
                </span>
                <span className="text-xs text-slate-400">
                  Applied: {loan?.applied_at ? new Date(loan.applied_at).toLocaleDateString() : '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Key Financial Metrics */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3 text-slate-500">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                  <DollarSign className="h-5 w-5" />
                </span>
                <span className="text-xs font-semibold uppercase tracking-wider">Principal</span>
              </div>
              <p className="mt-3 text-2xl font-extrabold text-slate-900">
                ETB {Number(loan?.principal || 0).toLocaleString()}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3 text-slate-500">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <Percent className="h-5 w-5" />
                </span>
                <span className="text-xs font-semibold uppercase tracking-wider">Interest Rate</span>
              </div>
              <p className="mt-3 text-2xl font-extrabold text-slate-900">
                {loan?.interest_rate}% <span className="text-xs font-normal text-slate-500">({loan?.calculation_method})</span>
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3 text-slate-500">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                  <Banknote className="h-5 w-5" />
                </span>
                <span className="text-xs font-semibold uppercase tracking-wider">Total Repayable</span>
              </div>
              <p className="mt-3 text-2xl font-extrabold text-emerald-700">
                ETB {Number(loan?.total_repayable || 0).toLocaleString()}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3 text-slate-500">
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${dti > 40 ? 'bg-rose-100 text-rose-700' : 'bg-teal-100 text-teal-700'}`}>
                  <Percent className="h-5 w-5" />
                </span>
                <span className="text-xs font-semibold uppercase tracking-wider">DTI Evaluation</span>
              </div>
              <p className={`mt-3 text-2xl font-extrabold ${dti > 40 ? 'text-rose-600' : 'text-emerald-700'}`}>
                {dti ? `${dti}%` : 'N/A'}
              </p>
            </div>
          </div>

          {/* Multi-Level Approval Workflow Audit Box */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-indigo-600" />
              <span>Multi-Level Approval & Governance History</span>
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              {/* 1. CSO */}
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <span className="font-bold text-slate-500 uppercase tracking-wider block mb-1">1. Loan Officer (CSO)</span>
                <p className="font-semibold text-slate-800">{loan?.applied_by_name || 'Staff User'}</p>
                <p className="text-slate-400 mt-1">Submitted on: {loan?.applied_at ? new Date(loan.applied_at).toLocaleString() : '—'}</p>
              </div>

              {/* 2. BCC */}
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <span className="font-bold text-slate-500 uppercase tracking-wider block mb-1">2. Credit Committee (BCC)</span>
                <p className="font-semibold text-slate-800">
                  {loan?.bcc_reviewed_by_name ? (
                    <>Reviewed by {loan.bcc_reviewed_by_name} &middot; <span className="capitalize font-bold text-indigo-700">{loan.bcc_status}</span></>
                  ) : (
                    <span className="text-amber-600 font-medium">Pending Review</span>
                  )}
                </p>
                {loan?.bcc_remarks && <p className="mt-1 text-slate-600 italic">"{loan.bcc_remarks}"</p>}
                {loan?.bcc_reviewed_at && <p className="text-slate-400 mt-1">{new Date(loan.bcc_reviewed_at).toLocaleString()}</p>}
              </div>

              {/* 3. BM */}
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4">
                <span className="font-bold text-slate-500 uppercase tracking-wider block mb-1">3. Branch Manager (BM)</span>
                <p className="font-semibold text-slate-800">
                  {loan?.bm_reviewed_by_name ? (
                    <>Reviewed by {loan.bm_reviewed_by_name} &middot; <span className="capitalize font-bold text-purple-700">{loan.bm_status}</span></>
                  ) : isHighValue ? (
                    <span className="text-purple-600 font-medium">Awaiting High-Value Review</span>
                  ) : (
                    <span className="text-slate-400">Not required (&le; 50k ETB)</span>
                  )}
                </p>
                {loan?.bm_remarks && <p className="mt-1 text-slate-600 italic">"{loan.bm_remarks}"</p>}
                {loan?.bm_reviewed_at && <p className="text-slate-400 mt-1">{new Date(loan.bm_reviewed_at).toLocaleString()}</p>}
              </div>
            </div>
          </div>

          {/* Collateral & Guarantors Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Pledged Collateral */}
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700 mb-4 flex items-center gap-2">
                <Building className="h-4 w-4 text-emerald-600" />
                <span>Pledged Collateral (FR-07)</span>
              </h3>

              {collaterals.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No physical collateral registered on this file.</p>
              ) : (
                <div className="space-y-3">
                  {collaterals.map((c) => (
                    <div key={c.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-xs space-y-1.5">
                      <div className="flex justify-between items-center">
                        <strong className="text-slate-900 text-sm">{c.type}</strong>
                        <span className="font-extrabold text-emerald-700">ETB {Number(c.estimated_value).toLocaleString()}</span>
                      </div>
                      <p className="text-slate-600">{c.description}</p>
                      {c.location && <p className="text-slate-400"><MapPin className="inline h-3 w-3 mr-1" />{c.location}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Guarantors */}
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700 mb-4 flex items-center gap-2">
                <Users className="h-4 w-4 text-indigo-600" />
                <span>Loan Guarantors (FR-08)</span>
              </h3>

              {guarantors.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No third-party guarantors registered.</p>
              ) : (
                <div className="space-y-3">
                  {guarantors.map((g) => (
                    <div key={g.id} className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-xs space-y-1.5">
                      <div className="flex justify-between items-center">
                        <strong className="text-slate-900 text-sm">Guarantor #{g.guarantor_number}: {g.full_name}</strong>
                        <span className="font-semibold text-indigo-700">{g.relationship}</span>
                      </div>
                      <p className="text-slate-500">Phone: {g.phone} &middot; ID: {g.national_id}</p>
                      <p className="font-semibold text-emerald-700">Monthly Income: ETB {Number(g.monthly_income).toLocaleString()}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Repayment Schedule Table */}
          <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Repayment Schedule</h2>
                <p className="text-xs text-slate-500">Scheduled monthly installment dues</p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                {schedules.length} installments
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-6 py-4">#</th>
                    <th className="px-6 py-4">Due Date</th>
                    <th className="px-6 py-4 text-right">Principal Due</th>
                    <th className="px-6 py-4 text-right">Interest Due</th>
                    <th className="px-6 py-4 text-right">Total Due</th>
                    <th className="px-6 py-4 text-right">Penalty</th>
                    <th className="px-6 py-4 text-right">Amount Paid</th>
                    <th className="px-6 py-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {schedules.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-12 text-center text-slate-500">
                        No repayment schedule generated for this loan yet.
                      </td>
                    </tr>
                  ) : (
                    schedules.map((s) => {
                      const hasPenalty = Number(s.penalty_accrued || 0) > 0;
                      return (
                        <tr key={s.id || s.installment_no} className="transition hover:bg-slate-50/70">
                          <td className="whitespace-nowrap px-6 py-4 font-mono font-bold text-slate-900">
                            #{s.installment_no}
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                            {s.due_date ? new Date(s.due_date).toLocaleDateString() : '—'}
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-right text-slate-800">
                            ETB {Number(s.principal_due || 0).toLocaleString()}
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-right text-slate-800">
                            ETB {Number(s.interest_due || 0).toLocaleString()}
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-right font-bold text-slate-900">
                            ETB {Number(s.total_due || 0).toLocaleString()}
                          </td>
                          <td
                            className={`whitespace-nowrap px-6 py-4 text-right font-semibold ${
                              hasPenalty ? 'text-rose-600' : 'text-slate-400'
                            }`}
                          >
                            ETB {Number(s.penalty_accrued || 0).toLocaleString()}
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-right font-bold text-emerald-700">
                            ETB {Number(s.amount_paid || 0).toLocaleString()}
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-center">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset capitalize ${
                                SCHEDULE_STATUS_BADGES[s.status] || 'bg-slate-100 text-slate-700 ring-slate-200'
                              }`}
                            >
                              {s.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payments Made Table */}
          <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Recorded Repayments</h2>
                <p className="text-xs text-slate-500">History of payments collected</p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                {repayments.length} transactions
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-6 py-4">Receipt #</th>
                    <th className="px-6 py-4">Payment Date</th>
                    <th className="px-6 py-4">Method</th>
                    <th className="px-6 py-4 text-right">Amount Paid</th>
                    <th className="px-6 py-4">Received By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {repayments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-12 text-center text-slate-500">
                        No repayments recorded for this loan yet.
                      </td>
                    </tr>
                  ) : (
                    repayments.map((r, i) => (
                      <tr key={r.id || i} className="transition hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-6 py-4 font-mono font-bold text-slate-900">
                          {r.receipt_number || `RCP-${r.id?.slice(0, 8)}`}
                        </td>
                        <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                          {r.created_at ? new Date(r.created_at).toLocaleString() : '—'}
                        </td>
                        <td className="whitespace-nowrap px-6 py-4 capitalize text-slate-700">
                          {r.payment_method || 'Cash'}
                        </td>
                        <td className="whitespace-nowrap px-6 py-4 text-right font-bold text-emerald-700">
                          ETB {Number(r.amount || 0).toLocaleString()}
                        </td>
                        <td className="whitespace-nowrap px-6 py-4 text-slate-600">
                          {r.received_by_name || 'Staff'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Review Modal */}
      {showReviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
            <button
              onClick={() => setShowReviewModal(false)}
              className="absolute right-4 top-4 rounded-full p-2 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>

            <h3 className="text-lg font-bold text-slate-900 mb-4">
              {user?.role === 'bcc' ? 'Branch Credit Committee (BCC) Vote' : 'Branch Manager Decision'}
            </h3>

            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-xs font-bold text-slate-700">Select Decision:</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setReviewAction('approve')}
                    className={`rounded-xl py-2 font-bold text-xs transition ${
                      reviewAction === 'approve' ? 'bg-emerald-600 text-white shadow-md' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewAction('more_info_required')}
                    className={`rounded-xl py-2 font-bold text-xs transition ${
                      reviewAction === 'more_info_required' ? 'bg-amber-600 text-white shadow-md' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    Request Info
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewAction('reject')}
                    className={`rounded-xl py-2 font-bold text-xs transition ${
                      reviewAction === 'reject' ? 'bg-rose-600 text-white shadow-md' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    Reject
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">Remarks / Conditions:</label>
                <textarea
                  rows={3}
                  value={reviewRemarks}
                  onChange={(e) => setReviewRemarks(e.target.value)}
                  placeholder="Appraisal justification or return rationale..."
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowReviewModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteReview}
                disabled={actionLoading}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-md hover:bg-indigo-700 disabled:opacity-50"
              >
                {actionLoading ? 'Saving...' : 'Submit Decision'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Modal */}
      {activeReceipt && (
        <ReceiptModal
          receipt={activeReceipt}
          onClose={() => setActiveReceipt(null)}
        />
      )}
    </div>
  );
}
