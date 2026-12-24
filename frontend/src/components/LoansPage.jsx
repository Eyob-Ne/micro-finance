import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Plus,
  Search,
  Check,
  X,
  Banknote,
  FileText,
  ChevronRight,
  Calculator,
  Pencil,
  Trash2,
  AlertCircle,
  AlertTriangle,
  ClipboardList,
  Layers,
  Loader2,
  Percent,
  CalendarClock,
  Coins,
  ShieldAlert,
  ShieldCheck,
  HelpCircle,
  Eye,
  Building,
  User,
  Users,
  Briefcase,
  TrendingUp,
} from 'lucide-react';
import api from '../api/axios.js';
import { useAuth } from '../context/AuthContext.jsx';
import { isValidAmount } from '../utils/validators.js';
import ReceiptModal from './ReceiptModal.jsx';

function Pagination({ page, totalPages, onPageChange }) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between px-6 py-3 border-t border-gray-100 bg-gray-50 text-sm">
      <span className="text-gray-600">Page {page} of {totalPages}</span>
      <div className="flex gap-2">
        <button
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium"
        >Previous</button>
        <button
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium"
        >Next</button>
      </div>
    </div>
  );
}

const EMPTY_PRODUCT = {
  name: '',
  interest_rate: '',
  calculation_method: 'flat',
  term_months: '',
  min_amount: '',
  max_amount: '',
  penalty_rate: 2,
  grace_period_days: 3,
};

const EMPTY_LOAN_APP = {
  client_id: '',
  product_id: '',
  principal: '',
  purpose: 'Micro Business Expansion',
  business_description: '',
  monthly_business_income: '',
  monthly_other_income: '',
  monthly_expenses: '',
  existing_loan_obligations: '',
  collateral: {
    type: 'Business Equipment',
    description: '',
    location: '',
    estimated_value: '',
  },
  guarantors: [
    { guarantor_number: 1, full_name: '', phone: '', national_id: '', monthly_income: '', relationship: 'Family Member' },
    { guarantor_number: 2, full_name: '', phone: '', national_id: '', monthly_income: '', relationship: 'Business Partner' },
  ],
};

const STATUS_STYLES = {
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

const FILTERS = [
  { label: 'All', value: '' },
  { label: 'Pending', value: 'pending' },
  { label: 'More Info Needed', value: 'more_info_required' },
  { label: 'Approved', value: 'approved' },
  { label: 'Disbursed', value: 'disbursed' },
  { label: 'Closed', value: 'closed' },
  { label: 'Rejected', value: 'rejected' },
];

const fieldClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 shadow-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15';

function Field({ label, required, children, className = '' }) {
  return (
    <div className={className}>
      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      {children}
    </div>
  );
}

function ModalHeader({ icon: Icon, title, subtitle, onClose }) {
  return (
    <div className="flex items-center justify-between bg-gradient-to-r from-emerald-900 to-emerald-700 px-6 py-5 text-white">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-emerald-950">
          <Icon className="h-5 w-5" />
        </span>
        <div>
          <h3 className="text-lg font-bold">{title}</h3>
          {subtitle && <p className="text-xs text-emerald-100/80">{subtitle}</p>}
        </div>
      </div>
      <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 transition hover:bg-white/15">
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}

export default function LoansPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('applications');

  // Data State
  const [loans, setLoans] = useState([]);
  const [products, setProducts] = useState([]);
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  // Modal State
  const [showLoanForm, setShowLoanForm] = useState(false);
  const [loanAppStep, setLoanAppStep] = useState(1); // 1: Core, 2: Financial/DTI, 3: Collateral & Guarantors
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [confirmProductDel, setConfirmProductDel] = useState(null);
  const [saving, setSaving] = useState(false);

  // Review Modal State (BCC / BM)
  const [reviewLoanTarget, setReviewLoanTarget] = useState(null);
  const [reviewAction, setReviewAction] = useState('approve');
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [activeReceipt, setActiveReceipt] = useState(null);

  // Form State
  const [loanForm, setLoanForm] = useState(EMPTY_LOAN_APP);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT);

  const loadData = async (term = q) => {
    setLoading(true);
    try {
      const [loansRes, productsRes, clientsRes] = await Promise.all([
        api.get('/loans', { params: { status: term } }),
        api.get('/loans/products'),
        api.get('/clients', { params: { limit: 100 } }),
      ]);
      setLoans(loansRes.data.loans || []);
      setProducts(productsRes.data.products || []);
      setClients(clientsRes.data.clients || []);
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to load loan data');
    }
    setLoading(false);
  };

  useEffect(() => { loadData(); }, [activeTab]); // eslint-disable-line

  const applyFilter = (value) => {
    setQ(value);
    setPage(1);
    loadData(value);
  };

  // --- REAL-TIME DTI CALCULATION HELPER ---
  const selectedProduct = products.find((p) => String(p.id) === String(loanForm.product_id));
  const principalAmount = Number(loanForm.principal) || 0;
  const termMonths = selectedProduct ? parseInt(selectedProduct.term_months, 10) : 12;
  const intRate = selectedProduct ? Number(selectedProduct.interest_rate) : 15;
  const estInterest = selectedProduct?.calculation_method === 'flat'
    ? principalAmount * (intRate / 100) * termMonths
    : principalAmount * (intRate / 100);
  const estInstallment = termMonths > 0 ? (principalAmount + estInterest) / termMonths : 0;

  const totalMonthlyIncome = (Number(loanForm.monthly_business_income) || 0) + (Number(loanForm.monthly_other_income) || 0);
  const totalMonthlyOutflow = (Number(loanForm.monthly_expenses) || 0) + (Number(loanForm.existing_loan_obligations) || 0) + estInstallment;
  const liveDti = totalMonthlyIncome > 0 ? Math.round((totalMonthlyOutflow / totalMonthlyIncome) * 100) : 0;

  // --- LOAN CREATION ---
  const handleCreateLoan = async (e) => {
    e.preventDefault();

    if (!loanForm.client_id) {
      toast.error('Please choose a client');
      setLoanAppStep(1);
      return;
    }

    if (!loanForm.product_id) {
      toast.error('Please choose a loan product');
      setLoanAppStep(1);
      return;
    }

    if (!isValidAmount(loanForm.principal)) {
      toast.error('Amount must be a positive number with up to 2 decimal places');
      setLoanAppStep(1);
      return;
    }

    if (selectedProduct) {
      const pNum = Number(loanForm.principal);
      const min = Number(selectedProduct.min_amount);
      const max = Number(selectedProduct.max_amount);
      if (pNum < min || pNum > max) {
        toast.error(`Amount must be between ETB ${min.toLocaleString()} and ETB ${max.toLocaleString()}`);
        setLoanAppStep(1);
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        client_id: loanForm.client_id,
        product_id: loanForm.product_id,
        principal: Number(loanForm.principal),
        purpose: loanForm.purpose,
        business_description: loanForm.business_description,
        monthly_business_income: Number(loanForm.monthly_business_income) || 0,
        monthly_other_income: Number(loanForm.monthly_other_income) || 0,
        monthly_expenses: Number(loanForm.monthly_expenses) || 0,
        existing_loan_obligations: Number(loanForm.existing_loan_obligations) || 0,
        collateral: loanForm.collateral.description ? {
          type: loanForm.collateral.type,
          description: loanForm.collateral.description,
          location: loanForm.collateral.location,
          estimated_value: Number(loanForm.collateral.estimated_value) || 0,
        } : null,
        guarantors: loanForm.guarantors.filter((g) => g.full_name && g.phone).map((g) => ({
          guarantor_number: g.guarantor_number,
          full_name: g.full_name,
          phone: g.phone,
          national_id: g.national_id,
          monthly_income: Number(g.monthly_income) || 0,
          relationship: g.relationship,
        })),
      };

      const { data } = await api.post('/loans/apply', payload);
      toast.success(data.message || 'Loan application submitted successfully');
      setShowLoanForm(false);
      setLoanForm(EMPTY_LOAN_APP);
      setLoanAppStep(1);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to submit loan application');
    } finally {
      setSaving(false);
    }
  };

  // --- REVIEW ACTION (BCC / BM) ---
  const handleOpenReview = (loan) => {
    setReviewLoanTarget(loan);
    setReviewAction('approve');
    setReviewRemarks('');
  };

  const handleExecuteReview = async () => {
    if (!reviewLoanTarget) return;
    setSaving(true);
    try {
      const isBcc = user?.role === 'bcc';
      const endpoint = isBcc ? `/loans/${reviewLoanTarget.id}/bcc-review` : `/loans/${reviewLoanTarget.id}/bm-review`;
      const { data } = await api.put(endpoint, {
        action: reviewAction,
        remarks: reviewRemarks,
      });
      toast.success(data.message || 'Review recorded successfully');
      setReviewLoanTarget(null);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Review failed');
    } finally {
      setSaving(false);
    }
  };

  // --- DISBURSE ACTION ---
  const handleDisburse = async (loanId) => {
    try {
      const { data } = await api.put(`/loans/${loanId}/disburse`);
      toast.success(data.message || 'Loan disbursed in cash');
      if (data.receipt) {
        setActiveReceipt(data.receipt);
      }
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Disbursement failed');
    }
  };

  // --- PRODUCT CRUD ---
  const openCreateProduct = () => {
    setEditingProduct(null);
    setProductForm(EMPTY_PRODUCT);
    setShowProductForm(true);
  };

  const openEditProduct = (p) => {
    setEditingProduct(p);
    setProductForm({
      name: p.name || '',
      interest_rate: p.interest_rate || '',
      calculation_method: p.calculation_method || 'flat',
      term_months: p.term_months || '',
      min_amount: p.min_amount || '',
      max_amount: p.max_amount || '',
      penalty_rate: p.penalty_rate || 2,
      grace_period_days: p.grace_period_days || 3,
    });
    setShowProductForm(true);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingProduct) {
        await api.put(`/loans/products/${editingProduct.id}`, productForm);
        toast.success('Product updated successfully');
      } else {
        await api.post('/loans/products', productForm);
        toast.success('Product created successfully');
      }
      setShowProductForm(false);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async () => {
    setSaving(true);
    try {
      await api.delete(`/loans/products/${confirmProductDel.id}`);
      toast.success('Product deactivated successfully');
      setConfirmProductDel(null);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to deactivate product');
    } finally {
      setSaving(false);
    }
  };

  const isAdmin = user?.role === 'admin';
  const isManager = user?.role === 'manager';
  const isBcc = user?.role === 'bcc';
  const isCashier = user?.role === 'cashier';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Loan Portfolio</h1>
          <p className="mt-1 text-sm text-slate-500">Appraise credit, evaluate DTI, manage committee approvals, and disburse.</p>
        </div>
        <div className="flex gap-2">
          {activeTab === 'applications' ? (
            <button
              onClick={() => {
                setLoanForm(EMPTY_LOAN_APP);
                setLoanAppStep(1);
                setShowLoanForm(true);
              }}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-900/20 transition hover:-translate-y-0.5"
            >
              <Plus className="h-4 w-4" /> New Loan Application
            </button>
          ) : (
            isAdmin && (
              <button
                onClick={openCreateProduct}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-900/20 transition hover:-translate-y-0.5"
              >
                <Plus className="h-4 w-4" /> New Product
              </button>
            )
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex gap-1 rounded-2xl bg-slate-200/70 p-1.5">
        <button
          onClick={() => setActiveTab('applications')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'applications' ? 'bg-white text-emerald-800 shadow-md' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ClipboardList className="h-4 w-4" /> Applications & Approvals
        </button>
        {isAdmin && (
          <button
            onClick={() => setActiveTab('products')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              activeTab === 'products' ? 'bg-white text-emerald-800 shadow-md' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="h-4 w-4" /> Loan Products (Config)
          </button>
        )}
      </div>

      {/* ───────── TAB 1: APPLICATIONS ───────── */}
      {activeTab === 'applications' && (
        <div className="overflow-hidden rounded-3xl border border-slate-200/70 bg-white shadow-sm">
          <div className="space-y-4 border-b border-slate-100 p-4 sm:p-5">
            <div className="relative max-w-md">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-12 pr-4 text-sm shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                placeholder="Search by client, Account #, ID or loan code..."
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadData()}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <button
                  key={f.label}
                  onClick={() => applyFilter(f.value)}
                  className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                    q === f.value
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/25'
                      : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-6 py-4">Client</th>
                  <th className="px-6 py-4">Loan Code & Product</th>
                  <th className="px-6 py-4 text-right">Principal</th>
                  <th className="px-6 py-4 text-center">DTI Ratio</th>
                  <th className="px-6 py-4 text-center">Status</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  [...Array(4)].map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      {[...Array(6)].map((_, j) => (
                        <td key={j} className="px-6 py-5">
                          <div className="h-4 w-3/4 rounded bg-slate-200" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : loans.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-20 text-center">
                      <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                        <ClipboardList className="h-8 w-8" />
                      </div>
                      <h3 className="text-lg font-bold text-slate-900">No loans found</h3>
                      <p className="mt-1 text-sm text-slate-500">Try another filter or submit a new application.</p>
                    </td>
                  </tr>
                ) : (
                  loans.map((loan) => {
                    const isHighValue = Number(loan.principal) > 50000;
                    const dti = Number(loan.dti_ratio || 0);

                    return (
                      <tr
                        key={loan.id}
                        className="group cursor-pointer transition-colors hover:bg-emerald-50/40"
                        onClick={() => navigate(`/loans/${loan.id}`)}
                      >
                        <td className="px-6 py-4">
                          <div className="font-semibold text-slate-900">
                            {loan.first_name} {loan.last_name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {loan.account_number && (
                              <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                #{loan.account_number}
                              </span>
                            )}
                            {loan.account_number ? ' · ' : ''}
                            {loan.national_id}
                          </div>
                        </td>

                        <td className="px-6 py-4">
                          <div className="font-medium text-slate-800">{loan.product_name}</div>
                          <div className="text-xs font-mono text-slate-400">
                            {loan.loan_code || `LN-${loan.id?.slice(0, 8)}`}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-6 py-4 text-right font-bold text-slate-900">
                          ETB {Number(loan.principal).toLocaleString()}
                        </td>

                        <td className="px-6 py-4 text-center">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ring-inset ${
                              dti > 40
                                ? 'bg-rose-50 text-rose-700 ring-rose-200'
                                : 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                            }`}
                          >
                            <Percent className="h-3 w-3" />
                            {dti ? `${dti}%` : 'N/A'}
                          </span>
                        </td>

                        <td className="px-6 py-4 text-center">
                          <span
                            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold capitalize ring-1 ring-inset ${
                              STATUS_STYLES[loan.status] || 'bg-slate-100 text-slate-700 ring-slate-200'
                            }`}
                          >
                            {loan.status}
                          </span>
                          {isHighValue && loan.status === 'pending' && (
                            <span className="block mt-1 text-[10px] font-bold text-purple-700">
                              Requires BM Tier
                            </span>
                          )}
                        </td>

                        <td className="whitespace-nowrap px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-end gap-1.5">
                            {/* Review Button for BCC / Manager / Admin */}
                            {(isBcc || isManager || isAdmin) && (loan.status === 'pending' || loan.status === 'more_info_required') && (
                              <button
                                onClick={() => handleOpenReview(loan)}
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-600 hover:text-white"
                                title="Appraise and review loan"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>Review</span>
                              </button>
                            )}

                            {/* Disburse Button for Cashier / Admin */}
                            {(isCashier || isAdmin) && loan.status === 'approved' && (
                              <button
                                onClick={() => handleDisburse(loan.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-600 hover:text-white"
                                title="Disburse funds"
                              >
                                <Banknote className="h-3.5 w-3.5" />
                                <span>Disburse</span>
                              </button>
                            )}

                            <button
                              onClick={() => navigate(`/loans/${loan.id}`)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              title="View full file"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ───────── TAB 2: PRODUCTS ───────── */}
      {activeTab === 'products' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {products.map((p) => (
            <div key={p.id} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900">{p.name}</h3>
                  <span className="rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 uppercase">
                    {p.calculation_method}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-500 leading-relaxed">{p.description || 'No description provided.'}</p>

                <div className="mt-5 space-y-2 text-xs text-slate-600 border-t border-slate-100 pt-4">
                  <div className="flex justify-between">
                    <span>Interest Rate:</span>
                    <strong className="text-slate-900">{p.interest_rate}%</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Term:</span>
                    <strong className="text-slate-900">{p.term_months} Months</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Amount Limits:</span>
                    <strong className="text-slate-900">ETB {Number(p.min_amount).toLocaleString()} &ndash; {Number(p.max_amount).toLocaleString()}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Late Penalty Rate:</span>
                    <strong className="text-slate-900">{p.penalty_rate}% (Grace: {p.grace_period_days} days)</strong>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  onClick={() => openEditProduct(p)}
                  className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                  title="Edit product"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setConfirmProductDel(p)}
                  className="rounded-xl border border-rose-200 bg-rose-50 p-2 text-rose-600 hover:bg-rose-100"
                  title="Deactivate product"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ───────── MODAL: COMPREHENSIVE MULTI-STEP LOAN APPLICATION ───────── */}
      {showLoanForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm overflow-y-auto">
          <form
            onSubmit={handleCreateLoan}
            className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl my-6"
          >
            <ModalHeader
              icon={ClipboardList}
              title="Comprehensive Loan Application & Appraisal"
              subtitle="Step-by-step credit assessment complying with Vision Fund Ethiopia operational model"
              onClose={() => setShowLoanForm(false)}
            />

            {/* Step Selector Tabs */}
            <div className="flex border-b border-slate-100 bg-slate-50 px-6 pt-3 gap-2">
              <button
                type="button"
                onClick={() => setLoanAppStep(1)}
                className={`flex items-center gap-2 pb-3 px-3 text-xs font-bold border-b-2 transition ${
                  loanAppStep === 1
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-400 hover:text-slate-600'
                }`}
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-[10px]">1</span>
                <span>Borrower & Product</span>
              </button>

              <button
                type="button"
                onClick={() => setLoanAppStep(2)}
                className={`flex items-center gap-2 pb-3 px-3 text-xs font-bold border-b-2 transition ${
                  loanAppStep === 2
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-400 hover:text-slate-600'
                }`}
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-[10px]">2</span>
                <span>Financial Appraisal & DTI</span>
              </button>

              <button
                type="button"
                onClick={() => setLoanAppStep(3)}
                className={`flex items-center gap-2 pb-3 px-3 text-xs font-bold border-b-2 transition ${
                  loanAppStep === 3
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-400 hover:text-slate-600'
                }`}
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-[10px]">3</span>
                <span>Collateral & Guarantors</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* STEP 1: Borrower & Product */}
              {loanAppStep === 1 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Client / Borrower" required>
                      <select
                        required
                        className={fieldClass}
                        value={loanForm.client_id}
                        onChange={(e) => setLoanForm({ ...loanForm, client_id: e.target.value })}
                      >
                        <option value="">-- Choose Client --</option>
                        {clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.first_name} {c.last_name} ({c.national_id})
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field label="Loan Product" required>
                      <select
                        required
                        className={fieldClass}
                        value={loanForm.product_id}
                        onChange={(e) => setLoanForm({ ...loanForm, product_id: e.target.value })}
                      >
                        <option value="">-- Choose Product --</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.interest_rate}% {p.calculation_method}, {p.term_months} mos)
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Requested Principal (ETB)" required>
                      <input
                        required
                        type="number"
                        min="1"
                        className={fieldClass}
                        placeholder="e.g. 25000"
                        value={loanForm.principal}
                        onChange={(e) => setLoanForm({ ...loanForm, principal: e.target.value })}
                      />
                      {selectedProduct && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Limit: ETB {Number(selectedProduct.min_amount).toLocaleString()} &ndash; ETB {Number(selectedProduct.max_amount).toLocaleString()}
                        </p>
                      )}
                    </Field>

                    <Field label="Loan Purpose" required>
                      <select
                        className={fieldClass}
                        value={loanForm.purpose}
                        onChange={(e) => setLoanForm({ ...loanForm, purpose: e.target.value })}
                      >
                        <option value="Micro Business Expansion">Micro Business Expansion</option>
                        <option value="Agricultural Inputs & Livestock">Agricultural Inputs & Livestock</option>
                        <option value="Equipment & Working Capital">Equipment & Working Capital</option>
                        <option value="Education & Family Needs">Education & Family Needs</option>
                        <option value="Housing & Home Improvement">Housing & Home Improvement</option>
                      </select>
                    </Field>
                  </div>

                  <Field label="Business / Activity Description">
                    <textarea
                      rows={2}
                      className={fieldClass}
                      placeholder="Brief description of the borrower's enterprise or trade..."
                      value={loanForm.business_description}
                      onChange={(e) => setLoanForm({ ...loanForm, business_description: e.target.value })}
                    />
                  </Field>

                  {principalAmount > 50000 && (
                    <div className="rounded-xl border border-purple-200 bg-purple-50 p-3 text-xs text-purple-800 flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-purple-600 shrink-0" />
                      <span>
                        <strong>High-Value Policy Notice:</strong> This loan exceeds ETB 50,000 and will automatically be routed to the <strong>Branch Manager</strong> for secondary sign-off following BCC review.
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* STEP 2: Financial Appraisal & DTI */}
              {loanAppStep === 2 && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">
                      Monthly Cash Flow (ETB)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Field label="Monthly Business Income">
                        <input
                          type="number"
                          min="0"
                          className={fieldClass}
                          placeholder="e.g. 18000"
                          value={loanForm.monthly_business_income}
                          onChange={(e) => setLoanForm({ ...loanForm, monthly_business_income: e.target.value })}
                        />
                      </Field>

                      <Field label="Other Household Income">
                        <input
                          type="number"
                          min="0"
                          className={fieldClass}
                          placeholder="e.g. 3000"
                          value={loanForm.monthly_other_income}
                          onChange={(e) => setLoanForm({ ...loanForm, monthly_other_income: e.target.value })}
                        />
                      </Field>

                      <Field label="Monthly Household Expenses">
                        <input
                          type="number"
                          min="0"
                          className={fieldClass}
                          placeholder="e.g. 6000"
                          value={loanForm.monthly_expenses}
                          onChange={(e) => setLoanForm({ ...loanForm, monthly_expenses: e.target.value })}
                        />
                      </Field>

                      <Field label="Existing Debt Obligations">
                        <input
                          type="number"
                          min="0"
                          className={fieldClass}
                          placeholder="e.g. 1500"
                          value={loanForm.existing_loan_obligations}
                          onChange={(e) => setLoanForm({ ...loanForm, existing_loan_obligations: e.target.value })}
                        />
                      </Field>
                    </div>
                  </div>

                  {/* Real-time DTI Evaluation Meter */}
                  <div className="rounded-2xl border-2 border-emerald-100 bg-emerald-50/40 p-5">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Automated Debt-To-Income (DTI) Evaluation
                        </span>
                        <p className="mt-1 text-sm font-semibold text-slate-800">
                          Total Income: ETB {totalMonthlyIncome.toLocaleString()} &middot; Monthly Outflow: ETB {Math.round(totalMonthlyOutflow).toLocaleString()}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className={`text-2xl font-black ${liveDti > 40 ? 'text-rose-600' : 'text-emerald-700'}`}>
                          {liveDti}%
                        </span>
                        <span className="block text-[10px] uppercase font-bold text-slate-400">DTI Ratio</span>
                      </div>
                    </div>

                    <div className="mt-3 h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          liveDti > 40 ? 'bg-rose-500' : 'bg-emerald-500'
                        }`}
                        style={{ width: `${Math.min(liveDti, 100)}%` }}
                      />
                    </div>

                    <p className="mt-2 text-xs text-slate-500">
                      {liveDti > 40 ? (
                        <span className="text-rose-700 font-semibold flex items-center gap-1">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          Caution: DTI exceeds the standard 40% prudential threshold. Credit Committee scrutiny will be required.
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-semibold flex items-center gap-1">
                          <Check className="h-3.5 w-3.5 shrink-0" />
                          Healthy repayment capacity: Total commitments are well within borrower cash flow.
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* STEP 3: Collateral & Guarantors */}
              {loanAppStep === 3 && (
                <div className="space-y-5">
                  {/* Collateral Section */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">
                      Pledged Collateral (FR-07)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <Field label="Collateral Type">
                        <select
                          className={fieldClass}
                          value={loanForm.collateral.type}
                          onChange={(e) => setLoanForm({
                            ...loanForm,
                            collateral: { ...loanForm.collateral, type: e.target.value }
                          })}
                        >
                          <option value="Land / Residential Plot">Land / Residential Plot</option>
                          <option value="Commercial Building">Commercial Building</option>
                          <option value="Vehicle / Motorcycle">Vehicle / Motorcycle</option>
                          <option value="Business Equipment">Business Equipment</option>
                          <option value="Livestock">Livestock</option>
                          <option value="Other Property">Other Property</option>
                        </select>
                      </Field>

                      <Field label="Estimated Market Value (ETB)">
                        <input
                          type="number"
                          className={fieldClass}
                          placeholder="e.g. 50000"
                          value={loanForm.collateral.estimated_value}
                          onChange={(e) => setLoanForm({
                            ...loanForm,
                            collateral: { ...loanForm.collateral, estimated_value: e.target.value }
                          })}
                        />
                      </Field>

                      <Field label="Location / Kebele">
                        <input
                          type="text"
                          className={fieldClass}
                          placeholder="e.g. Kebele 02, Hawassa"
                          value={loanForm.collateral.location}
                          onChange={(e) => setLoanForm({
                            ...loanForm,
                            collateral: { ...loanForm.collateral, location: e.target.value }
                          })}
                        />
                      </Field>
                    </div>

                    <div className="mt-3">
                      <Field label="Collateral Description">
                        <input
                          type="text"
                          className={fieldClass}
                          placeholder="e.g. 2022 Bajaj auto-rickshaw engine #123456"
                          value={loanForm.collateral.description}
                          onChange={(e) => setLoanForm({
                            ...loanForm,
                            collateral: { ...loanForm.collateral, description: e.target.value }
                          })}
                        />
                      </Field>
                    </div>
                  </div>

                  {/* Guarantors Section */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Guarantors (FR-08, Appendix B)
                    </h4>

                    {loanForm.guarantors.map((g, idx) => (
                      <div key={idx} className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
                        <span className="text-xs font-bold text-slate-800">Guarantor #{idx + 1}</span>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <Field label="Full Name">
                            <input
                              type="text"
                              className={fieldClass}
                              placeholder="e.g. Bekele Tadesse"
                              value={g.full_name}
                              onChange={(e) => {
                                const updated = [...loanForm.guarantors];
                                updated[idx].full_name = e.target.value;
                                setLoanForm({ ...loanForm, guarantors: updated });
                              }}
                            />
                          </Field>

                          <Field label="Phone Number">
                            <input
                              type="text"
                              className={fieldClass}
                              placeholder="0911234567"
                              value={g.phone}
                              onChange={(e) => {
                                const updated = [...loanForm.guarantors];
                                updated[idx].phone = e.target.value;
                                setLoanForm({ ...loanForm, guarantors: updated });
                              }}
                            />
                          </Field>

                          <Field label="National / Kebele ID">
                            <input
                              type="text"
                              className={fieldClass}
                              placeholder="ID-98765"
                              value={g.national_id}
                              onChange={(e) => {
                                const updated = [...loanForm.guarantors];
                                updated[idx].national_id = e.target.value;
                                setLoanForm({ ...loanForm, guarantors: updated });
                              }}
                            />
                          </Field>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <Field label="Monthly Income (ETB)">
                            <input
                              type="number"
                              className={fieldClass}
                              placeholder="e.g. 10000"
                              value={g.monthly_income}
                              onChange={(e) => {
                                const updated = [...loanForm.guarantors];
                                updated[idx].monthly_income = e.target.value;
                                setLoanForm({ ...loanForm, guarantors: updated });
                              }}
                            />
                          </Field>

                          <Field label="Relationship to Client">
                            <input
                              type="text"
                              className={fieldClass}
                              placeholder="e.g. Brother / Business Partner"
                              value={g.relationship}
                              onChange={(e) => {
                                const updated = [...loanForm.guarantors];
                                updated[idx].relationship = e.target.value;
                                setLoanForm({ ...loanForm, guarantors: updated });
                              }}
                            />
                          </Field>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-6 py-4">
              <div>
                {loanAppStep > 1 && (
                  <button
                    type="button"
                    onClick={() => setLoanAppStep((s) => s - 1)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Previous Step
                  </button>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowLoanForm(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>

                {loanAppStep < 3 ? (
                  <button
                    type="button"
                    onClick={() => setLoanAppStep((s) => s + 1)}
                    className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 shadow-md shadow-emerald-600/20"
                  >
                    Next: {loanAppStep === 1 ? 'Financial Appraisal' : 'Collateral & Guarantors'}
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 px-6 py-2 text-xs font-bold text-white shadow-lg shadow-emerald-900/20 hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>{saving ? 'Submitting...' : 'Submit to Credit Committee'}</span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ───────── MODAL: COMMITTEE & MANAGER REVIEW ───────── */}
      {reviewLoanTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl">
            <button
              onClick={() => setReviewLoanTarget(null)}
              className="absolute right-4 top-4 rounded-full p-2 text-slate-400 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
              <span className="p-2.5 rounded-xl bg-indigo-100 text-indigo-700">
                <ShieldCheck className="h-6 w-6" />
              </span>
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  {isBcc ? 'BCC Credit Appraisal Decision' : 'Branch Manager Loan Review'}
                </h3>
                <p className="text-xs text-slate-500">
                  Loan: <strong className="font-mono">{reviewLoanTarget.loan_code || reviewLoanTarget.id}</strong> &middot; Principal: <strong>ETB {Number(reviewLoanTarget.principal).toLocaleString()}</strong>
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3">
                <div>
                  <span className="text-slate-400">Borrower:</span>
                  <p className="font-bold text-slate-800">{reviewLoanTarget.first_name} {reviewLoanTarget.last_name}</p>
                </div>
                <div>
                  <span className="text-slate-400">Evaluated DTI:</span>
                  <p className={`font-bold ${Number(reviewLoanTarget.dti_ratio) > 40 ? 'text-rose-600' : 'text-emerald-700'}`}>
                    {reviewLoanTarget.dti_ratio ? `${reviewLoanTarget.dti_ratio}%` : 'N/A'}
                  </p>
                </div>
              </div>

              <div>
                <label className="mb-2 block font-bold text-slate-700">Select Decision:</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setReviewAction('approve')}
                    className={`rounded-xl py-2 font-bold transition text-xs ${
                      reviewAction === 'approve'
                        ? 'bg-emerald-600 text-white shadow-md'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewAction('more_info_required')}
                    className={`rounded-xl py-2 font-bold transition text-xs ${
                      reviewAction === 'more_info_required'
                        ? 'bg-amber-600 text-white shadow-md'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Request Info
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewAction('reject')}
                    className={`rounded-xl py-2 font-bold transition text-xs ${
                      reviewAction === 'reject'
                        ? 'bg-rose-600 text-white shadow-md'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Reject
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-bold text-slate-700">Committee / Manager Remarks:</label>
                <textarea
                  rows={3}
                  className={fieldClass}
                  placeholder="Enter appraisal rationale, conditions, or reasons for return..."
                  value={reviewRemarks}
                  onChange={(e) => setReviewRemarks(e.target.value)}
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setReviewLoanTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteReview}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-md hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Confirm Decision</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ───────── PRODUCT MODALS (CREATE/EDIT) ───────── */}
      {showProductForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <form
            onSubmit={handleSaveProduct}
            className="relative flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
          >
            <ModalHeader
              icon={Calculator}
              title={editingProduct ? 'Edit Loan Product' : 'Create Loan Product'}
              subtitle="Configure interest method, limits, and penalty rules"
              onClose={() => setShowProductForm(false)}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-6 overflow-y-auto">
              <Field label="Product Name" required className="sm:col-span-2">
                <input
                  required
                  className={fieldClass}
                  value={productForm.name}
                  onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                />
              </Field>

              <Field label="Interest Rate (%)" required>
                <input
                  required
                  type="number"
                  step="0.1"
                  className={fieldClass}
                  value={productForm.interest_rate}
                  onChange={(e) => setProductForm({ ...productForm, interest_rate: e.target.value })}
                />
              </Field>

              <Field label="Calculation Method">
                <select
                  className={fieldClass}
                  value={productForm.calculation_method}
                  onChange={(e) => setProductForm({ ...productForm, calculation_method: e.target.value })}
                >
                  <option value="flat">Flat Rate</option>
                  <option value="declining">Declining Balance</option>
                </select>
              </Field>

              <Field label="Term (Months)" required>
                <input
                  required
                  type="number"
                  className={fieldClass}
                  value={productForm.term_months}
                  onChange={(e) => setProductForm({ ...productForm, term_months: e.target.value })}
                />
              </Field>

              <Field label="Penalty Rate (%)">
                <input
                  type="number"
                  step="0.1"
                  className={fieldClass}
                  value={productForm.penalty_rate}
                  onChange={(e) => setProductForm({ ...productForm, penalty_rate: e.target.value })}
                />
              </Field>

              <Field label="Min Amount (ETB)" required>
                <input
                  required
                  type="number"
                  className={fieldClass}
                  value={productForm.min_amount}
                  onChange={(e) => setProductForm({ ...productForm, min_amount: e.target.value })}
                />
              </Field>

              <Field label="Max Amount (ETB)" required>
                <input
                  required
                  type="number"
                  className={fieldClass}
                  value={productForm.max_amount}
                  onChange={(e) => setProductForm({ ...productForm, max_amount: e.target.value })}
                />
              </Field>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-6 py-4">
              <button
                type="button"
                onClick={() => setShowProductForm(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow-md hover:bg-emerald-700"
              >
                {saving ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Product Delete */}
      {confirmProductDel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div className="relative w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl">
            <h3 className="text-lg font-bold text-slate-900">Deactivate Loan Product</h3>
            <p className="mt-2 text-xs text-slate-500">
              Are you sure you want to deactivate <strong>{confirmProductDel.name}</strong>?
            </p>
            <div className="mt-5 flex gap-2">
              <button
                onClick={() => setConfirmProductDel(null)}
                className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteProduct}
                disabled={saving}
                className="flex-1 rounded-xl bg-rose-600 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                Deactivate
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
