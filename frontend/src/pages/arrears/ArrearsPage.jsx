import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  RefreshCw,
  Phone,
  FileText,
  Calendar,
  DollarSign,
  Scale,
  Users,
  CheckCircle2,
  Clock,
  Building,
  ChevronRight,
  Filter,
  Search,
  ArrowRight,
  Printer,
  Copy,
} from 'lucide-react';
import api from '../../api/axios.js';
import { useAuth } from '../../context/AuthContext.jsx';
import DemandNoticeModal from '../../components/DemandNoticeModal.jsx';
import RecoveryActionModal from '../../components/RecoveryActionModal.jsx';
import RestructureLoanModal from '../../components/RestructureLoanModal.jsx';

const BUCKET_TABS = [
  { key: '', label: 'All Arrears' },
  { key: 'par_1_7', label: '1 - 7 Days (Early)', color: 'bg-yellow-50 text-yellow-800 border-yellow-200' },
  { key: 'par_8_30', label: '8 - 30 Days (Mild)', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  { key: 'par_31_60', label: '31 - 60 Days (Moderate)', color: 'bg-orange-50 text-orange-800 border-orange-200' },
  { key: 'par_61_90', label: '61 - 90 Days (High Risk)', color: 'bg-rose-50 text-rose-800 border-rose-200' },
  { key: 'par_over_90', label: '> 90 Days (Default/NPL)', color: 'bg-red-100 text-red-900 border-red-300' },
];

export default function ArrearsPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [activeBucket, setActiveBucket] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [selectedNoticeLoanId, setSelectedNoticeLoanId] = useState(null);
  const [selectedRecoveryLoan, setSelectedRecoveryLoan] = useState(null);
  const [selectedRestructureLoan, setSelectedRestructureLoan] = useState(null);

  const fetchParReport = async () => {
    setLoading(true);
    try {
      const res = await api.get('/arrears/par');
      setData(res.data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to load PAR report');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchParReport();
  }, []);

  const summary = data?.summary || {};
  const buckets = data?.buckets || {};
  const loans = data?.loans || [];

  // Filter loans by search query and bucket
  const filteredLoans = loans.filter((l) => {
    if (activeBucket && l.bucket_key !== activeBucket) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const name = `${l.first_name || ''} ${l.last_name || ''}`.toLowerCase();
      const phone = (l.phone || '').toLowerCase();
      const accountNumber = (l.account_number || '').toLowerCase();
      const loanId = (l.loan_id || '').toLowerCase();
      return name.includes(q) || phone.includes(q) || accountNumber.includes(q) || loanId.includes(q);
    }
    return true;
  });

  const isManagerOrAdmin = ['manager', 'admin'].includes(user?.role);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
              <Scale className="h-5 w-5" />
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Portfolio at Risk (PAR) & Arrears
            </h1>
            <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-800">
              Vision Fund Risk Model
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Standard Microfinance aging buckets (1-7d, 8-30d, 31-60d, 61-90d, 90+d), recovery tracking & loan restructuring.
          </p>
        </div>

        <button
          onClick={fetchParReport}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50 transition disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Metrics
        </button>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Gross Loan Portfolio */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
          <span className="text-xs font-semibold text-slate-500 block">Gross Loan Portfolio (GLP)</span>
          <div className="text-xl font-extrabold text-slate-950">
            ETB {Number(summary.gross_loan_portfolio || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
          <p className="text-[11px] text-slate-400">{summary.active_loans_count || 0} active loans</p>
        </div>

        {/* PAR > 30 Days */}
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900">PAR &gt; 30 Days Ratio</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                Number(summary.par_30_ratio || 0) <= 5
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              {Number(summary.par_30_ratio || 0) <= 5 ? 'Healthy (≤5%)' : 'Alert (>5%)'}
            </span>
          </div>
          <div className="text-xl font-extrabold text-amber-950">
            {Number(summary.par_30_ratio || 0).toFixed(2)}%
          </div>
          <p className="text-[11px] text-amber-800 font-semibold">
            ETB {Number(summary.par_30_balance || 0).toLocaleString()} exposed
          </p>
        </div>

        {/* PAR > 90 Days (NPL) */}
        <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-900">PAR &gt; 90 Days (NPL)</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                Number(summary.par_90_ratio || 0) <= 2
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-red-200 text-red-900'
              }`}
            >
              {Number(summary.par_90_ratio || 0) <= 2 ? 'Normal (≤2%)' : 'Critical (>2%)'}
            </span>
          </div>
          <div className="text-xl font-extrabold text-rose-950">
            {Number(summary.par_90_ratio || 0).toFixed(2)}%
          </div>
          <p className="text-[11px] text-rose-800 font-semibold">
            ETB {Number(summary.par_90_balance || 0).toLocaleString()} in default
          </p>
        </div>

        {/* Total Overdue Cash */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
          <span className="text-xs font-semibold text-slate-500 block">Total Overdue Installments</span>
          <div className="text-xl font-extrabold text-rose-700">
            ETB {Number(summary.total_overdue_amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
          <p className="text-[11px] text-slate-400">{summary.delinquent_loans_count || 0} loans behind schedule</p>
        </div>

        {/* Required Loan Loss Provision */}
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 shadow-sm space-y-2">
          <span className="text-xs font-bold text-indigo-900 block">Required Loss Provision</span>
          <div className="text-xl font-extrabold text-indigo-950">
            ETB {Number(summary.total_required_provision || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
          <p className="text-[11px] text-indigo-700 font-semibold">Statutory reserve requirement</p>
        </div>
      </div>

      {/* Visual Aging Distribution Cards */}
      <div className="rounded-3xl border border-slate-200/70 bg-white p-5 shadow-sm space-y-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Portfolio Aging Breakdown by Delinquency Buckets
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          {/* 1 - 7 Days */}
          <button
            type="button"
            onClick={() => setActiveBucket(activeBucket === 'par_1_7' ? '' : 'par_1_7')}
            className={`rounded-2xl border p-3 text-left transition ${
              activeBucket === 'par_1_7'
                ? 'border-yellow-400 bg-yellow-100/70 ring-2 ring-yellow-400'
                : 'border-yellow-200 bg-yellow-50/60 hover:bg-yellow-100/50'
            }`}
          >
            <div className="flex justify-between items-center text-yellow-900 font-bold mb-1">
              <span>1 - 7 Days</span>
              <span className="text-[10px] bg-yellow-200/80 px-1.5 py-0.5 rounded font-mono">5% Prov.</span>
            </div>
            <div className="text-base font-extrabold text-yellow-950">
              {buckets.par_1_7?.count || 0} loans
            </div>
            <div className="text-[11px] text-yellow-800 mt-1 font-semibold">
              ETB {Number(buckets.par_1_7?.outstanding_balance || 0).toLocaleString()}
            </div>
          </button>

          {/* 8 - 30 Days */}
          <button
            type="button"
            onClick={() => setActiveBucket(activeBucket === 'par_8_30' ? '' : 'par_8_30')}
            className={`rounded-2xl border p-3 text-left transition ${
              activeBucket === 'par_8_30'
                ? 'border-amber-400 bg-amber-100/70 ring-2 ring-amber-400'
                : 'border-amber-200 bg-amber-50/60 hover:bg-amber-100/50'
            }`}
          >
            <div className="flex justify-between items-center text-amber-900 font-bold mb-1">
              <span>8 - 30 Days</span>
              <span className="text-[10px] bg-amber-200/80 px-1.5 py-0.5 rounded font-mono">10% Prov.</span>
            </div>
            <div className="text-base font-extrabold text-amber-950">
              {buckets.par_8_30?.count || 0} loans
            </div>
            <div className="text-[11px] text-amber-800 mt-1 font-semibold">
              ETB {Number(buckets.par_8_30?.outstanding_balance || 0).toLocaleString()}
            </div>
          </button>

          {/* 31 - 60 Days */}
          <button
            type="button"
            onClick={() => setActiveBucket(activeBucket === 'par_31_60' ? '' : 'par_31_60')}
            className={`rounded-2xl border p-3 text-left transition ${
              activeBucket === 'par_31_60'
                ? 'border-orange-400 bg-orange-100/70 ring-2 ring-orange-400'
                : 'border-orange-200 bg-orange-50/60 hover:bg-orange-100/50'
            }`}
          >
            <div className="flex justify-between items-center text-orange-900 font-bold mb-1">
              <span>31 - 60 Days</span>
              <span className="text-[10px] bg-orange-200/80 px-1.5 py-0.5 rounded font-mono">25% Prov.</span>
            </div>
            <div className="text-base font-extrabold text-orange-950">
              {buckets.par_31_60?.count || 0} loans
            </div>
            <div className="text-[11px] text-orange-800 mt-1 font-semibold">
              ETB {Number(buckets.par_31_60?.outstanding_balance || 0).toLocaleString()}
            </div>
          </button>

          {/* 61 - 90 Days */}
          <button
            type="button"
            onClick={() => setActiveBucket(activeBucket === 'par_61_90' ? '' : 'par_61_90')}
            className={`rounded-2xl border p-3 text-left transition ${
              activeBucket === 'par_61_90'
                ? 'border-rose-400 bg-rose-100/70 ring-2 ring-rose-400'
                : 'border-rose-200 bg-rose-50/60 hover:bg-rose-100/50'
            }`}
          >
            <div className="flex justify-between items-center text-rose-900 font-bold mb-1">
              <span>61 - 90 Days</span>
              <span className="text-[10px] bg-rose-200/80 px-1.5 py-0.5 rounded font-mono">50% Prov.</span>
            </div>
            <div className="text-base font-extrabold text-rose-950">
              {buckets.par_61_90?.count || 0} loans
            </div>
            <div className="text-[11px] text-rose-800 mt-1 font-semibold">
              ETB {Number(buckets.par_61_90?.outstanding_balance || 0).toLocaleString()}
            </div>
          </button>

          {/* > 90 Days (NPL) */}
          <button
            type="button"
            onClick={() => setActiveBucket(activeBucket === 'par_over_90' ? '' : 'par_over_90')}
            className={`rounded-2xl border p-3 text-left transition ${
              activeBucket === 'par_over_90'
                ? 'border-red-500 bg-red-100 ring-2 ring-red-500'
                : 'border-red-300 bg-red-50/70 hover:bg-red-100/60'
            }`}
          >
            <div className="flex justify-between items-center text-red-950 font-bold mb-1">
              <span>&gt; 90 Days (NPL)</span>
              <span className="text-[10px] bg-red-300 px-1.5 py-0.5 rounded font-mono font-extrabold">100% Prov.</span>
            </div>
            <div className="text-base font-extrabold text-red-950">
              {buckets.par_over_90?.count || 0} loans
            </div>
            <div className="text-[11px] text-red-900 mt-1 font-semibold">
              ETB {Number(buckets.par_over_90?.outstanding_balance || 0).toLocaleString()}
            </div>
          </button>
        </div>
      </div>

      {/* Delinquency Management Table */}
      <section className="rounded-3xl border border-slate-200/70 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Bucket Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {BUCKET_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveBucket(tab.key)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  activeBucket === tab.key
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search borrower, Account #, or phone..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-1.5 text-xs text-slate-900 outline-none focus:border-rose-500 focus:bg-white"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-16 text-center text-xs text-slate-400">Loading delinquent portfolio records...</div>
        ) : filteredLoans.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 py-12 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
            <p className="mt-2 text-sm font-semibold text-slate-700">No Delinquent Loans In This Bucket</p>
            <p className="text-xs text-slate-400">Portfolio quality is compliant for this aging tier.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200/70">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-600 border-b border-slate-200/70">
                <tr>
                  <th className="px-4 py-3">Borrower & Contact</th>
                  <th className="px-4 py-3">Product & Loan ID</th>
                  <th className="px-4 py-3 text-center">Aging & Risk Tier</th>
                  <th className="px-4 py-3 text-right">Overdue Amount</th>
                  <th className="px-4 py-3 text-right">Outstanding Balance</th>
                  <th className="px-4 py-3 text-right">Provision (ETB)</th>
                  <th className="px-4 py-3 text-right">Recovery Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLoans.map((l) => (
                  <tr key={l.loan_id} className="hover:bg-slate-50/70 transition">
                    {/* Borrower */}
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{l.first_name} {l.last_name}</div>
                      {l.account_number && (
                        <div className="font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Acc #{l.account_number}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-500">{l.phone || 'No phone'}</div>
                      <div className="text-[10px] text-slate-400 font-medium">{l.branch_name || 'Main Branch'}</div>
                    </td>

                    {/* Product */}
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{l.product_name}</div>
                      <div className="font-mono text-[11px] text-slate-400">#{l.loan_id.substring(0, 8)}</div>
                      {l.is_restructured && (
                        <span className="inline-block rounded bg-purple-100 px-1.5 py-0.5 text-[9px] font-bold text-purple-800">
                          Restructured
                        </span>
                      )}
                    </td>

                    {/* Aging Badge */}
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-extrabold ${
                          l.days_overdue > 90
                            ? 'bg-red-100 text-red-900 border border-red-300'
                            : l.days_overdue > 60
                            ? 'bg-rose-100 text-rose-800 border border-rose-200'
                            : l.days_overdue > 30
                            ? 'bg-orange-100 text-orange-800 border border-orange-200'
                            : l.days_overdue > 7
                            ? 'bg-amber-100 text-amber-800 border border-amber-200'
                            : 'bg-yellow-100 text-yellow-800 border border-yellow-200'
                        }`}
                      >
                        {l.days_overdue} Days Past Due
                      </span>
                      <div className="text-[10px] text-slate-400 mt-0.5 font-medium">
                        Due: {new Date(l.oldest_due_date).toLocaleDateString()}
                      </div>
                    </td>

                    {/* Overdue Amount */}
                    <td className="px-4 py-3 text-right">
                      <div className="font-bold text-rose-700">
                        ETB {Number(l.total_overdue_amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </div>
                      {Number(l.total_penalty_accrued) > 0 && (
                        <div className="text-[10px] text-rose-500">
                          Incl. +{Number(l.total_penalty_accrued).toLocaleString()} penalty
                        </div>
                      )}
                    </td>

                    {/* Outstanding Balance */}
                    <td className="px-4 py-3 text-right">
                      <div className="font-semibold text-slate-900">
                        ETB {Number(l.outstanding_balance).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        of ETB {Number(l.principal).toLocaleString()}
                      </div>
                    </td>

                    {/* Loss Provision */}
                    <td className="px-4 py-3 text-right">
                      <div className="font-bold text-indigo-950">
                        ETB {Number(l.provision_amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </div>
                      <div className="text-[10px] text-indigo-600 font-mono">
                        {(l.provision_rate * 100).toFixed(0)}% reserve
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Log Follow-up Action */}
                        <button
                          type="button"
                          onClick={() => setSelectedRecoveryLoan(l)}
                          title="Log Phone Call / Visit / Promise"
                          className="inline-flex items-center gap-1 rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 transition shadow-sm"
                        >
                          <Phone className="h-3.5 w-3.5 text-amber-600" />
                          Log Contact
                        </button>

                        {/* Demand Notice */}
                        <button
                          type="button"
                          onClick={() => setSelectedNoticeLoanId(l.loan_id)}
                          title="Generate Official Formal Demand Letter"
                          className="inline-flex items-center gap-1 rounded-xl bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-[11px] font-bold text-rose-900 hover:bg-rose-100 transition shadow-sm"
                        >
                          <Printer className="h-3.5 w-3.5 text-rose-600" />
                          Demand Letter
                        </button>

                        {/* Restructure (Manager / Admin only) */}
                        {isManagerOrAdmin && (
                          <button
                            type="button"
                            onClick={() => setSelectedRestructureLoan(l)}
                            title="Restructure Loan Terms"
                            className="inline-flex items-center gap-1 rounded-xl bg-purple-50 border border-purple-200 px-2.5 py-1.5 text-[11px] font-bold text-purple-900 hover:bg-purple-100 transition shadow-sm"
                          >
                            <RefreshCw className="h-3.5 w-3.5 text-purple-700" />
                            Restructure
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Demand Notice Modal */}
      {selectedNoticeLoanId && (
        <DemandNoticeModal
          loanId={selectedNoticeLoanId}
          onClose={() => setSelectedNoticeLoanId(null)}
        />
      )}

      {/* Recovery Follow-Up Modal */}
      {selectedRecoveryLoan && (
        <RecoveryActionModal
          loan={selectedRecoveryLoan}
          onClose={() => setSelectedRecoveryLoan(null)}
          onActionLogged={fetchParReport}
        />
      )}

      {/* Restructure Modal */}
      {selectedRestructureLoan && (
        <RestructureLoanModal
          loan={selectedRestructureLoan}
          onClose={() => setSelectedRestructureLoan(null)}
          onRestructured={fetchParReport}
        />
      )}
    </div>
  );
}
