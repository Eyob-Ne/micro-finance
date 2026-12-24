import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Wallet,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  ArrowUpRight,
  RefreshCw,
  BarChart3,
  Users,
  LineChart,
  Calculator,
  FileCheck,
  X,
  Clock,
  ShieldCheck,
  CheckCircle2,
  DollarSign,
  Building,
  UserCheck,
  Loader2,
} from 'lucide-react';
import api from '../../api/axios.js';
import { useAuth } from '../../context/AuthContext.jsx';

/* Manager brand: royal violet + fuchsia, with a gold accent */
const TONES = {
  violet: { tile: 'from-violet-500 to-purple-700', glow: 'shadow-violet-500/30', soft: 'bg-violet-50' },
  green: { tile: 'from-emerald-500 to-teal-600', glow: 'shadow-emerald-500/30', soft: 'bg-emerald-50' },
  sky: { tile: 'from-sky-500 to-blue-600', glow: 'shadow-sky-500/30', soft: 'bg-sky-50' },
  red: { tile: 'from-rose-500 to-red-600', glow: 'shadow-rose-500/30', soft: 'bg-rose-50' },
};

const BAR_GRADIENTS = [
  'from-violet-500 to-purple-600',
  'from-fuchsia-500 to-pink-500',
  'from-amber-400 to-orange-500',
  'from-sky-400 to-blue-600',
  'from-emerald-400 to-teal-600',
  'from-slate-400 to-slate-600',
];

const ACTIONS = [
  {
    to: '/loans',
    label: 'Approve loans',
    hint: 'Review pending applications',
    icon: CheckCircle,
    tile: 'from-violet-500 to-purple-700',
    glow: 'shadow-violet-500/30',
  },
  {
    to: '/arrears',
    label: 'PAR & Arrears',
    hint: 'Aging buckets & recovery',
    icon: AlertTriangle,
    tile: 'from-rose-500 to-red-600',
    glow: 'shadow-rose-500/30',
  },
  {
    to: '/reports',
    label: 'Staff performance',
    hint: 'Officer results and totals',
    icon: Users,
    tile: 'from-amber-400 to-orange-500',
    glow: 'shadow-orange-500/30',
  },
];

function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded-lg bg-slate-200/80 ${className}`} />;
}

function StatCard({ title, value, icon: Icon, tone, hint, loading }) {
  const t = TONES[tone];
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl">
      <div className={`pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full ${t.soft} opacity-90 transition duration-300 group-hover:scale-125`} />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500">{title}</p>
          {loading ? (
            <>
              <Skeleton className="mt-3 h-8 w-28" />
              <Skeleton className="mt-3 h-3 w-24" />
            </>
          ) : (
            <>
              <h3 className="mt-2 truncate text-2xl font-bold tracking-tight text-slate-900">{value}</h3>
              {hint && <p className="mt-2 text-xs text-slate-400">{hint}</p>}
            </>
          )}
        </div>
        <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${t.tile} text-white shadow-lg ${t.glow}`}>
          <Icon className="h-6 w-6" />
        </div>
      </div>
    </div>
  );
}

export default function ManagerDashboard() {
  const auth = useAuth();
  const user = auth?.user;

  const [stats, setStats] = useState({});
  const [portfolio, setPortfolio] = useState(null);
  const [loading, setLoading] = useState(true);

  // Reconciliation State (FR-26)
  const [reconciliations, setReconciliations] = useState([]);
  const [recFilter, setRecFilter] = useState('submitted');
  const [recLoading, setRecLoading] = useState(false);
  const [selectedRec, setSelectedRec] = useState(null);
  const [bmNotes, setBmNotes] = useState('');
  const [signingOff, setSigningOff] = useState(false);

  const fetchReconciliations = async () => {
    setRecLoading(true);
    try {
      const res = await api.get('/reconciliation');
      setReconciliations(res.data?.reconciliations || []);
    } catch (err) {
      // Quiet fail if not accessible
    } finally {
      setRecLoading(false);
    }
  };

  const handleSignOff = async (action) => {
    if (!selectedRec) return;
    setSigningOff(true);
    try {
      const res = await api.put(`/reconciliation/${selectedRec.id}/sign-off`, {
        action,
        bm_notes: bmNotes.trim(),
      });
      toast.success(res.data.message || `Reconciliation ${action} successfully`);
      setSelectedRec(null);
      setBmNotes('');
      fetchReconciliations();
    } catch (err) {
      toast.error(err.response?.data?.error || `Failed to ${action} reconciliation`);
    } finally {
      setSigningOff(false);
    }
  };

  const fetchData = async () => {
    setLoading(true);
    // Load KPI summary first so the dashboard renders immediately without waiting on portfolio/reconciliations
    const dashPromise = api
      .get('/reports/dashboard')
      .then((dashRes) => setStats(dashRes.data || {}))
      .catch(() => toast.error('Failed to load manager statistics'))
      .finally(() => setLoading(false));

    const portPromise = api
      .get('/reports/portfolio')
      .then((portRes) => setPortfolio(portRes.data || null))
      .catch(() => {});

    fetchReconciliations();
    await Promise.allSettled([dashPromise, portPromise]);
  };

  useEffect(() => {
    fetchData();
  }, []);

  const formatCurrency = (val) => `ETB ${Number(val || 0).toLocaleString()}`;

  const firstName = (user?.full_name || user?.username || user?.email || 'there').split(' ')[0];

  const disbursed = Number(stats.total_disbursed_amount || 0);
  const collected = Number(stats.total_repayments_collected || 0);
  const overdue = Number(stats.total_overdue_amount || 0);
  const collectionRate = disbursed > 0 ? Math.min(100, Math.round((collected / disbursed) * 100)) : 0;
  const overdueShare = disbursed > 0 ? Math.min(100, Math.round((overdue / disbursed) * 100)) : 0;

  const products = portfolio?.by_product || [];
  const maxPrincipal = Math.max(...products.map((x) => Number(x.total_principal) || 0), 1);
  const totalPrincipal = products.reduce((s, x) => s + (Number(x.total_principal) || 0), 0);

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-violet-950 via-purple-800 to-fuchsia-600 p-6 text-white shadow-xl sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-amber-300/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/4 h-60 w-60 rounded-full bg-pink-400/25 blur-3xl" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />

        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-amber-200 backdrop-blur">
              <LineChart className="h-3.5 w-3.5" /> Manager dashboard
            </span>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">Welcome back, {firstName}</h1>
            <p className="mt-2 max-w-md text-violet-100/85">
              Monitor your loan portfolio and team performance.
            </p>
            <button
              onClick={fetchData}
              disabled={loading}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-amber-300 px-4 py-2.5 text-sm font-bold text-violet-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-200/50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>

          {/* Portfolio health */}
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/20 bg-white/10 p-5 backdrop-blur-md">
            <p className="text-sm font-semibold text-violet-100/90">Portfolio health</p>

            <div>
              <div className="flex justify-between text-sm">
                <span className="text-violet-100/85">Collected vs disbursed</span>
                <span className="font-bold">{loading ? '...' : `${collectionRate}%`}</span>
              </div>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-400 transition-all duration-700"
                  style={{ width: loading ? '0%' : `${collectionRate}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-sm">
                <span className="text-violet-100/85">Overdue vs disbursed</span>
                <span className="font-bold">{loading ? '...' : `${overdueShare}%`}</span>
              </div>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rose-300 to-rose-500 transition-all duration-700"
                  style={{ width: loading ? '0%' : `${overdueShare}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Disbursed portfolio"
          value={formatCurrency(stats.total_disbursed_amount)}
          icon={Wallet}
          tone="violet"
          loading={loading}
        />
        <StatCard
          title="Total collected"
          value={formatCurrency(stats.total_repayments_collected)}
          icon={TrendingUp}
          tone="green"
          loading={loading}
        />
        <StatCard
          title="Active loans"
          value={stats.active_loans_count || 0}
          icon={CheckCircle}
          tone="sky"
          loading={loading}
          hint={`Out of ${stats.total_loans_count || 0} total loans`}
        />
        <StatCard
          title="Overdue amount"
          value={formatCurrency(stats.total_overdue_amount)}
          icon={AlertTriangle}
          tone="red"
          loading={loading}
          hint={`${stats.overdue_loans_count || 0} loans overdue`}
        />
      </section>

      {/* Middle row */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Portfolio by product */}
        <div className="rounded-3xl border border-slate-200/70 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="mb-6 flex items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-3 text-lg font-bold text-slate-900">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-purple-700 text-white shadow-md shadow-violet-500/30">
                  <BarChart3 className="h-5 w-5" />
                </span>
                Portfolio by product
              </h2>
              <p className="mt-1 text-sm text-slate-500">Principal issued per loan product</p>
            </div>
            <Link
              to="/reports"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2 text-sm font-semibold text-violet-700 transition hover:bg-violet-600 hover:text-white"
            >
              Full report <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>

          {loading ? (
            <div className="space-y-5">
              {[...Array(3)].map((_, i) => (
                <div key={i}>
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="mt-3 h-3 w-full" />
                </div>
              ))}
            </div>
          ) : !products.length ? (
            <div className="py-14 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
                <BarChart3 className="h-8 w-8" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">No product data yet</h3>
              <p className="mt-1 text-sm text-slate-500">No loan products data available.</p>
            </div>
          ) : (
            <div className="space-y-5">
              {products.map((p, idx) => {
                const principal = Number(p.total_principal) || 0;
                const pct = (principal / maxPrincipal) * 100;
                const share = totalPrincipal > 0 ? Math.round((principal / totalPrincipal) * 100) : 0;
                return (
                  <div key={p.product_id}>
                    <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                      <span className="flex items-center gap-2 font-semibold text-slate-800">
                        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-500">
                          {idx + 1}
                        </span>
                        {p.product_name}
                      </span>
                      <span className="font-bold text-slate-900">{formatCurrency(p.total_principal)}</span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${BAR_GRADIENTS[idx % BAR_GRADIENTS.length]} transition-all duration-700`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex justify-between text-xs text-slate-500">
                      <span>{p.loans_count} loans issued</span>
                      <span>{share}% of portfolio</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Team actions */}
        <div className="rounded-3xl border border-slate-200/70 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Team actions</h2>
          <p className="mb-5 text-sm text-slate-500">What needs your attention</p>

          <div className="space-y-3">
            {ACTIONS.map(({ to, label, hint, icon: Icon, tile, glow }) => (
              <Link
                key={label}
                to={to}
                className="group flex items-center gap-3 rounded-2xl border border-slate-100 p-3 transition duration-200 hover:-translate-y-0.5 hover:border-slate-200 hover:bg-slate-50 hover:shadow-md"
              >
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${tile} text-white shadow-md ${glow}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-800">{label}</span>
                  <span className="block truncate text-xs text-slate-500">{hint}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-slate-700" />
              </Link>
            ))}
          </div>

          {!loading && Number(stats.overdue_loans_count) > 0 && (
            <div className="mt-6 flex items-start gap-3 rounded-2xl border border-rose-200 bg-gradient-to-r from-rose-50 to-white p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <p className="text-sm text-rose-800">
                <strong>{stats.overdue_loans_count}</strong> loans are overdue, totaling{' '}
                <strong>{formatCurrency(stats.total_overdue_amount)}</strong>.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Daily Teller Cash Reconciliations Section (FR-26) */}
      <section className="rounded-3xl border border-slate-200/70 bg-white p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
                <Calculator className="h-5 w-5" />
              </span>
              <h2 className="text-lg font-bold text-slate-900">Daily Teller Cash Reconciliations (EOD)</h2>
              <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-bold text-purple-800">
                FR-26
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Branch Manager daily cash verification, difference certification, and EOD sign-off.
            </p>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'submitted', label: 'Pending Sign-Off' },
              { id: 'all', label: 'All' },
              { id: 'approved', label: 'Approved' },
              { id: 'rejected', label: 'Rejected' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setRecFilter(f.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  recFilter === f.id
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
            <button
              type="button"
              onClick={fetchReconciliations}
              className="rounded-xl border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 transition"
              title="Refresh reconciliations"
            >
              <RefreshCw className={`h-4 w-4 ${recLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Table / List */}
        {recLoading ? (
          <div className="py-10 text-center text-xs text-slate-400">Loading reconciliations...</div>
        ) : reconciliations.filter((r) => recFilter === 'all' || r.status === recFilter).length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
            <p className="mt-2 text-sm font-semibold text-slate-700">No reconciliations in this view</p>
            <p className="text-xs text-slate-400">
              {recFilter === 'submitted' ? 'All submitted teller reconciliations have been signed off.' : 'No records found.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200/70">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-600 border-b border-slate-200/70">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Teller & Branch</th>
                  <th className="px-4 py-3 text-right">Opening Cash</th>
                  <th className="px-4 py-3 text-right">In / Out</th>
                  <th className="px-4 py-3 text-right">System Book</th>
                  <th className="px-4 py-3 text-right">Actual Counted</th>
                  <th className="px-4 py-3 text-right">Variance</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reconciliations
                  .filter((r) => recFilter === 'all' || r.status === recFilter)
                  .map((rec) => {
                    const diff = Number(rec.difference || 0);
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/60 transition">
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {rec.reconciliation_date ? new Date(rec.reconciliation_date).toLocaleDateString() : 'N/A'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{rec.teller_name}</div>
                          <div className="text-[11px] text-slate-400">{rec.branch_name || 'Main Branch'}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-600">
                          ETB {Number(rec.opening_cash || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="font-medium text-emerald-600">
                            +{(Number(rec.total_repayments_cash || 0) + Number(rec.total_savings_deposits_cash || 0)).toLocaleString(undefined, { minimumFractionDigits: 0 })}
                          </span>
                          {' / '}
                          <span className="font-medium text-rose-600">
                            -{(Number(rec.total_disbursements_cash || 0) + Number(rec.total_savings_withdrawals_cash || 0)).toLocaleString(undefined, { minimumFractionDigits: 0 })}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-800">
                          ETB {Number(rec.system_calculated_cash || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900">
                          ETB {Number(rec.actual_cash_counted || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className={`inline-block font-extrabold px-2 py-0.5 rounded text-[11px] ${
                              diff === 0
                                ? 'bg-emerald-100 text-emerald-800'
                                : diff > 0
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {diff > 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              rec.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : rec.status === 'rejected'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {rec.status === 'approved' ? (
                              <CheckCircle2 className="h-3 w-3" />
                            ) : rec.status === 'rejected' ? (
                              <AlertTriangle className="h-3 w-3" />
                            ) : (
                              <Clock className="h-3 w-3" />
                            )}
                            {rec.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRec(rec);
                              setBmNotes(rec.bm_notes || '');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm hover:bg-purple-700 transition"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Sign-Off
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* BM Review & Sign-Off Modal */}
      {selectedRec && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-lg rounded-3xl bg-white shadow-2xl overflow-hidden my-8">
            <div className="flex items-center justify-between bg-gradient-to-r from-purple-900 to-indigo-900 px-6 py-5 text-white">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-purple-950">
                  <UserCheck className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold">Branch Manager EOD Sign-Off</h3>
                  <p className="text-xs text-purple-200/80">Reconciliation for {selectedRec.teller_name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRec(null)}
                className="rounded-full p-2 hover:bg-white/15 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div>
                  <span className="text-slate-400 block">Date</span>
                  <span className="font-bold text-slate-800">
                    {new Date(selectedRec.reconciliation_date).toLocaleDateString()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Branch</span>
                  <span className="font-bold text-slate-800">{selectedRec.branch_name || 'Main Branch'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">System Book Cash</span>
                  <span className="font-bold text-slate-800">
                    ETB {Number(selectedRec.system_calculated_cash || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Actual Physical Cash</span>
                  <span className="font-bold text-emerald-700">
                    ETB {Number(selectedRec.actual_cash_counted || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* Difference card */}
              <div
                className={`p-3 rounded-xl border flex items-center justify-between font-bold ${
                  Number(selectedRec.difference) === 0
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : Number(selectedRec.difference) > 0
                    ? 'bg-sky-50 border-sky-200 text-sky-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <span>Reconciliation Variance:</span>
                <span>
                  {Number(selectedRec.difference) > 0 ? `+ETB ` : `ETB `}
                  {Number(selectedRec.difference || 0).toFixed(2)}
                </span>
              </div>

              {selectedRec.notes && (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="font-bold text-slate-700 block mb-1">Teller Notes:</span>
                  <p className="text-slate-600 italic">{selectedRec.notes}</p>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Branch Manager Audit Remarks / Conditions:
                </label>
                <textarea
                  rows={3}
                  value={bmNotes}
                  onChange={(e) => setBmNotes(e.target.value)}
                  placeholder="e.g., Physical vault count verified and agreed with teller..."
                  className="w-full rounded-xl border border-slate-300 p-2.5 outline-none focus:border-purple-600 text-xs"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedRec(null)}
                  className="flex-1 rounded-xl border border-slate-200 py-2.5 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={signingOff}
                  onClick={() => handleSignOff('rejected')}
                  className="flex-1 rounded-xl bg-rose-50 py-2.5 font-bold text-rose-600 hover:bg-rose-600 hover:text-white transition disabled:opacity-50"
                >
                  Reject / Flag
                </button>
                <button
                  type="button"
                  disabled={signingOff}
                  onClick={() => handleSignOff('approved')}
                  className="flex-1 rounded-xl bg-emerald-600 py-2.5 font-bold text-white hover:bg-emerald-700 transition disabled:opacity-50"
                >
                  {signingOff ? 'Signing...' : 'Approve & Sign Off'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}