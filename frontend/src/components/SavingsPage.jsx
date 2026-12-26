import { useEffect, useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import {
  Search,
  ArrowDownCircle,
  ArrowUpCircle,
  Wallet,
  X,
  History,
  User,
  PiggyBank,
  Banknote,
  Landmark,
  Smartphone,
  Loader2,
  TrendingUp,
  TrendingDown,
  Plus,
  Building2,
  Phone,
  Hash,
  CreditCard,
  AlertCircle,
} from 'lucide-react';
import api from '../api/axios.js';
import { isValidAmount } from '../utils/validators.js';
import ReceiptModal from './ReceiptModal.jsx';

function Pagination({ page, totalPages, onPageChange }) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50 text-xs dark:border-slate-800 dark:bg-slate-800/50">
      <span className="text-slate-600 dark:text-slate-400">Page {page} of {totalPages}</span>
      <div className="flex gap-2">
        <button
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >Previous</button>
        <button
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >Next</button>
      </div>
    </div>
  );
}

const METHODS = [
  { value: 'cash', label: 'Cash', icon: Banknote },
  { value: 'bank_transfer', label: 'Bank transfer', icon: Landmark },
  { value: 'mobile_money', label: 'Mobile money', icon: Smartphone },
];

const QUICK_AMOUNTS = [100, 500, 1000, 5000];

const AVATAR_GRADIENTS = [
  'from-emerald-500 to-emerald-700',
  'from-sky-500 to-blue-600',
  'from-violet-500 to-purple-700',
  'from-amber-400 to-orange-500',
  'from-rose-500 to-red-600',
  'from-teal-400 to-cyan-600',
];

const fieldClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 shadow-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder-slate-400';

export default function SavingsPage() {
  // Search state (never loads all clients upfront)
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searchPage, setSearchPage] = useState(1);
  const [searchTotalPages, setSearchTotalPages] = useState(1);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState('');

  // Selected Client & Account state
  const [selectedClient, setSelectedClient] = useState(null);
  const [accountData, setAccountData] = useState(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [txPage, setTxPage] = useState(1);
  const [txSearch, setTxSearch] = useState('');

  // Transaction Modal State
  const [showTxModal, setShowTxModal] = useState(false);
  const [txType, setTxType] = useState('deposit');
  const [activeReceipt, setActiveReceipt] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ amount: '', payment_method: 'cash' });

  const performSearch = useCallback(async (term, pageNum = 1) => {
    const trimmed = term.trim();
    if (!trimmed) {
      setResults([]);
      setSearchTotal(0);
      setSearchTotalPages(1);
      setHasSearched(false);
      setSearchError('');
      setSearching(false);
      return;
    }

    setSearching(true);
    setSearchError('');
    setHasSearched(true);
    try {
      const { data } = await api.get('/savings/search-clients', {
        params: { search: trimmed, page: pageNum, limit: 10 },
      });
      setResults(data.clients || []);
      setSearchTotal(data.total || 0);
      setSearchPage(data.page || pageNum);
      setSearchTotalPages(data.total_pages || 1);
    } catch (err) {
      setResults([]);
      const msg = err.response?.data?.error || 'Failed to search clients. Please try again.';
      setSearchError(msg);
      toast.error(msg);
    } finally {
      setSearching(false);
    }
  }, []);

  // Debounced backend search as the user types
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchPage(1);
      performSearch(searchQuery, 1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, performSearch]);

  const handleSelectClient = async (client) => {
    setSelectedClient(client);
    setTxPage(1);
    setTxSearch('');
    setAccountLoading(true);
    try {
      const { data } = await api.get(`/savings/client/${client.id}`);
      setAccountData(data);
    } catch (err) {
      if (err.response?.status === 404) {
        setAccountData(null);
      } else {
        toast.error(err.response?.data?.error || 'Failed to load savings account');
      }
    } finally {
      setAccountLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedClient || !accountData?.account?.id) return;
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get(`/savings/client/${selectedClient.id}`, {
          params: txSearch.trim() ? { search: txSearch.trim() } : {},
        });
        setAccountData(data);
        setTxPage(1);
      } catch {
        // Keep current view on transient search error
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [txSearch]); // eslint-disable-line

  const handleOpenAccount = async () => {
    if (!selectedClient) return;
    setAccountLoading(true);
    try {
      await api.post('/savings/open', { client_id: selectedClient.id });
      toast.success('Savings account opened successfully');
      const { data } = await api.get(`/savings/client/${selectedClient.id}`);
      setAccountData(data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to open account');
    } finally {
      setAccountLoading(false);
    }
  };

  const handleTransaction = async (e) => {
    e.preventDefault();
    if (!accountData?.account?.id) return;

    if (!isValidAmount(form.amount)) {
      toast.error('Amount must be a positive number with up to 2 decimal places');
      return;
    }

    setSaving(true);
    try {
      const endpoint = txType === 'deposit' ? '/savings/deposit' : '/savings/withdraw';
      const { data: resData } = await api.post(endpoint, {
        account_id: accountData.account.id,
        amount: Number(form.amount),
        payment_method: form.payment_method,
      });

      toast.success(`${txType === 'deposit' ? 'Deposit' : 'Withdrawal'} successful`);
      setShowTxModal(false);
      setForm({ amount: '', payment_method: 'cash' });

      if (resData.receipt) {
        setActiveReceipt(resData.receipt);
      }

      // Refresh selected account details & update balance in search results
      const { data } = await api.get(`/savings/client/${selectedClient.id}`);
      setAccountData(data);
      const updatedBal = data?.account?.balance;
      if (updatedBal !== undefined) {
        setResults((prev) =>
          prev.map((c) => (c.id === selectedClient.id ? { ...c, savings_balance: updatedBal } : c))
        );
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Transaction failed');
    } finally {
      setSaving(false);
    }
  };

  const openTx = (type) => {
    setTxType(type);
    setForm({ amount: '', payment_method: 'cash' });
    setShowTxModal(true);
  };

  const clearSearch = () => {
    setSearchQuery('');
    setResults([]);
    setHasSearched(false);
    setSearchError('');
    setSearchTotal(0);
    setSearchPage(1);
    setSearchTotalPages(1);
  };

  const isDeposit = txType === 'deposit';
  const balance = Number(accountData?.account?.balance || 0);
  const amountNum = Number(form.amount || 0);
  const newBalance = isDeposit ? balance + amountNum : balance - amountNum;
  const overdraw = !isDeposit && amountNum > balance;

  const txs = accountData?.recent_transactions || [];
  const totalIn = txs.filter((t) => t.type === 'deposit').reduce((s, t) => s + Number(t.amount || 0), 0);
  const totalOut = txs.filter((t) => t.type !== 'deposit').reduce((s, t) => s + Number(t.amount || 0), 0);

  return (
    <div className="flex flex-col gap-6 lg:h-[calc(100vh-8rem)] lg:flex-row">
      <style>{`
        @keyframes sav-pop { from { opacity: 0; transform: translateY(12px) scale(.97); } to { opacity: 1; transform: none; } }
        @keyframes sav-fade { from { opacity: 0; } to { opacity: 1; } }
        .sav-pop { animation: sav-pop .22s cubic-bezier(.2,.8,.2,1) both; }
        .sav-fade { animation: sav-fade .2s ease both; }
        @media (prefers-reduced-motion: reduce) { .sav-pop, .sav-fade { animation: none; } }
      `}</style>

      {/* ───────── LEFT: backend-powered client search ───────── */}
      <div className="flex max-h-[30rem] w-full flex-col overflow-hidden rounded-3xl border border-slate-200/70 bg-white shadow-sm lg:max-h-none lg:w-[27rem] lg:shrink-0 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 p-5 dark:border-slate-800">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-3 font-bold text-slate-900 dark:text-slate-100">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                <Search className="h-4 w-4" />
              </span>
              Find client
            </h2>
            <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
              All branches
            </span>
          </div>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Search across all branches by Account #, Name, Phone, or National ID.
          </p>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              autoFocus
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-9 text-sm shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              placeholder="e.g. 10002458, Abebe, or 0911..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  performSearch(searchQuery, 1);
                }
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {hasSearched && !searching && !searchError && (
            <p className="mt-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {searchTotal === 0
                ? 'No matching clients found.'
                : `Showing ${results.length} of ${searchTotal} matching client${searchTotal === 1 ? '' : 's'}`}
            </p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {searching ? (
            <div className="space-y-2 p-1">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="flex animate-pulse items-center gap-3 rounded-2xl p-3">
                  <div className="h-11 w-11 rounded-full bg-slate-200 dark:bg-slate-700" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-2/3 rounded bg-slate-200 dark:bg-slate-700" />
                    <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-700" />
                  </div>
                </div>
              ))}
            </div>
          ) : searchError ? (
            <div className="m-2 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center dark:border-rose-900 dark:bg-rose-950/40">
              <AlertCircle className="mx-auto mb-2 h-7 w-7 text-rose-500" />
              <p className="text-sm font-semibold text-rose-800 dark:text-rose-300">Search error</p>
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{searchError}</p>
            </div>
          ) : !hasSearched ? (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                <Search className="h-7 w-7" />
              </div>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">Search to get started</p>
              <p className="mt-1 max-w-[16rem] text-xs text-slate-500 dark:text-slate-400">
                Enter a client&apos;s account number, full name, phone number, or national ID to view their savings account.
              </p>
            </div>
          ) : results.length === 0 ? (
            <div className="p-8 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
                <User className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">No clients matched</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Try a different name, phone number, account #, or national ID.
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {results.map((c, idx) => {
                const active = selectedClient?.id === c.id;
                return (
                  <li key={c.id}>
                    <button
                      onClick={() => handleSelectClient(c)}
                      className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition ${
                        active
                          ? 'border-emerald-300 bg-emerald-50 shadow-sm dark:border-emerald-700 dark:bg-emerald-950/50'
                          : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${
                          AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length]
                        } font-bold text-white shadow-md`}
                      >
                        {c.first_name?.charAt(0).toUpperCase() || '?'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {c.first_name} {c.last_name}
                        </div>
                        <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                            #{c.account_number || '—'}
                          </span>
                          {' '}&middot; {c.phone || c.national_id}
                        </div>
                        {c.branch_name && (
                          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                            <Building2 className="h-3 w-3" /> {c.branch_code || c.branch_name}
                          </div>
                        )}
                      </div>
                      <span className="whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                        ETB {Number(c.savings_balance || 0).toLocaleString()}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {hasSearched && searchTotalPages > 1 && (
          <Pagination
            page={searchPage}
            totalPages={searchTotalPages}
            onPageChange={(p) => performSearch(searchQuery, p)}
          />
        )}
      </div>

      {/* ───────── RIGHT: account details & actions ───────── */}
      <div className="flex min-h-[28rem] w-full flex-1 flex-col overflow-hidden rounded-3xl border border-slate-200/70 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {!selectedClient ? (
          <div className="flex flex-1 flex-col items-center justify-center p-12 text-center">
            <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
              <PiggyBank className="h-10 w-10" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">No client selected</h3>
            <p className="mt-1 max-w-xs text-sm text-slate-500 dark:text-slate-400">
              Search and select a client on the left to view their savings balance, make a deposit or withdrawal, and review transactions.
            </p>
          </div>
        ) : accountLoading ? (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="h-9 w-9 animate-spin text-emerald-600" />
          </div>
        ) : !accountData ? (
          <div className="flex flex-1 flex-col items-center justify-center p-12 text-center">
            <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg shadow-orange-500/30">
              <Wallet className="h-10 w-10" />
            </div>
            <h3 className="mb-2 text-lg font-bold text-slate-900 dark:text-slate-100">No savings account</h3>
            <p className="mb-6 max-w-sm text-sm text-slate-500 dark:text-slate-400">
              {selectedClient.first_name} {selectedClient.last_name} does not have an active savings account yet.
            </p>
            <button
              onClick={handleOpenAccount}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-900/20 transition hover:-translate-y-0.5 hover:shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/40"
            >
              <Plus className="h-4 w-4" /> Open savings account
            </button>
          </div>
        ) : (
          <>
            {/* Balance hero */}
            <div className="relative overflow-hidden bg-gradient-to-br from-emerald-900 via-emerald-800 to-emerald-600 p-6 text-white sm:p-8">
              <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-amber-400/25 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-20 left-1/3 h-48 w-48 rounded-full bg-emerald-300/20 blur-3xl" />

              <div className="relative flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-emerald-100/85">Current savings balance</p>
                  <h2 className="mt-1 text-4xl font-extrabold tracking-tight">ETB {balance.toLocaleString()}</h2>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-medium backdrop-blur">
                      <User className="h-3.5 w-3.5" /> {selectedClient.first_name} {selectedClient.last_name}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-mono font-bold backdrop-blur">
                      <Hash className="h-3.5 w-3.5" /> {accountData.account.account_number || selectedClient.account_number || '—'}
                    </span>
                    {(selectedClient.phone || accountData.account.phone) && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-medium backdrop-blur">
                        <Phone className="h-3.5 w-3.5" /> {selectedClient.phone || accountData.account.phone}
                      </span>
                    )}
                    {selectedClient.national_id && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-medium backdrop-blur">
                        <CreditCard className="h-3.5 w-3.5" /> {selectedClient.national_id}
                      </span>
                    )}
                    {selectedClient.branch_name && (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/25 px-3 py-1 font-semibold text-amber-100 backdrop-blur">
                        <Building2 className="h-3.5 w-3.5" /> {selectedClient.branch_name}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex gap-3">
                  <button
                    onClick={() => openTx('deposit')}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-bold text-emerald-950 shadow-lg shadow-amber-400/25 transition hover:-translate-y-0.5 hover:bg-amber-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-300/50"
                  >
                    <ArrowDownCircle className="h-4 w-4" /> Deposit
                  </button>
                  <button
                    onClick={() => openTx('withdraw')}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-5 py-3 text-sm font-bold text-white backdrop-blur transition hover:-translate-y-0.5 hover:bg-white/20 focus:outline-none focus-visible:ring-4 focus-visible:ring-white/30"
                  >
                    <ArrowUpCircle className="h-4 w-4" /> Withdraw
                  </button>
                </div>
              </div>
            </div>

            {/* Transactions */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <h3 className="flex items-center gap-3 font-bold text-slate-900 dark:text-slate-100">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <History className="h-5 w-5" />
                  </span>
                  Recent transactions
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      className="rounded-xl border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs shadow-sm outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      placeholder="Filter receipt or type..."
                      value={txSearch}
                      onChange={(e) => setTxSearch(e.target.value)}
                    />
                  </div>
                  {txs.length > 0 && (
                    <div className="flex gap-2 text-xs font-semibold">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <TrendingUp className="h-3.5 w-3.5" /> In: {totalIn.toLocaleString()}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1.5 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                        <TrendingDown className="h-3.5 w-3.5" /> Out: {totalOut.toLocaleString()}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {txs.length === 0 ? (
                <div className="py-14 text-center">
                  <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
                    <History className="h-7 w-7" />
                  </div>
                  <p className="text-sm text-slate-500 dark:text-slate-400">No transactions yet. Make a deposit to get started.</p>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    {txs.slice((txPage - 1) * 5, txPage * 5).map((tx) => {
                      const dep = tx.type === 'deposit';
                      return (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 p-4 transition hover:border-slate-200 hover:bg-slate-50 hover:shadow-sm dark:border-slate-800 dark:hover:bg-slate-800/50"
                        >
                          <div className="flex items-center gap-4">
                            <div
                              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                                dep
                                  ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                                  : 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                              }`}
                            >
                              {dep ? <ArrowDownCircle className="h-5 w-5" /> : <ArrowUpCircle className="h-5 w-5" />}
                            </div>
                            <div>
                              <p className="font-semibold capitalize text-slate-900 dark:text-slate-100">{tx.type}</p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {new Date(tx.created_at).toLocaleString()} &middot; by {tx.recorded_by_name || 'System'}
                              </p>
                            </div>
                          </div>
                          <div className="text-right">
                            <p className={`font-bold ${dep ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                              {dep ? '+' : '-'} ETB {Number(tx.amount).toLocaleString()}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">Balance: {Number(tx.balance_after).toLocaleString()}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="mt-4 overflow-hidden rounded-xl border border-slate-100 dark:border-slate-800">
                    <Pagination
                      page={txPage}
                      totalPages={Math.ceil(txs.length / 5) || 1}
                      onPageChange={setTxPage}
                    />
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {/* ───────── Transaction modal ───────── */}
      {showTxModal && accountData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="sav-fade absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => setShowTxModal(false)} />
          <form
            onSubmit={handleTransaction}
            className="sav-pop relative flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:border dark:border-slate-700 dark:bg-slate-900"
          >
            <div
              className={`flex items-center justify-between px-6 py-5 text-white ${
                isDeposit ? 'bg-gradient-to-r from-emerald-900 to-emerald-700' : 'bg-gradient-to-r from-rose-700 to-red-600'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20">
                  {isDeposit ? <ArrowDownCircle className="h-5 w-5" /> : <ArrowUpCircle className="h-5 w-5" />}
                </span>
                <div>
                  <h3 className="text-lg font-bold">{isDeposit ? 'Deposit funds' : 'Withdraw funds'}</h3>
                  <p className="text-xs text-white/80">
                    {selectedClient.first_name} {selectedClient.last_name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTxModal(false)}
                aria-label="Close"
                className="rounded-full p-2 transition hover:bg-white/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/40">
                <p className="text-sm text-emerald-800 dark:text-emerald-300">Current balance</p>
                <p className="text-2xl font-extrabold text-emerald-900 dark:text-emerald-200">ETB {balance.toLocaleString()}</p>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Amount (ETB) <span className="text-rose-500">*</span>
                </label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="1"
                  className={fieldClass}
                  placeholder="e.g. 500"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                />
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {QUICK_AMOUNTS.map((a) => (
                    <button
                      type="button"
                      key={a}
                      onClick={() => setForm({ ...form, amount: String(a) })}
                      className="rounded-full bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-emerald-100 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300"
                    >
                      {a.toLocaleString()}
                    </button>
                  ))}
                </div>
              </div>

              {amountNum > 0 && (
                <div
                  className={`flex items-center justify-between rounded-2xl border p-4 text-sm ${
                    overdraw
                      ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                      : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <span>{overdraw ? 'Amount is higher than the balance' : 'Balance after this transaction'}</span>
                  <strong className="text-base">ETB {newBalance.toLocaleString()}</strong>
                </div>
              )}

              <div>
                <p className="mb-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300">Payment method</p>
                <div className="grid grid-cols-3 gap-3">
                  {METHODS.map(({ value, label, icon: Icon }) => {
                    const selected = form.payment_method === value;
                    return (
                      <button
                        type="button"
                        key={value}
                        onClick={() => setForm({ ...form, payment_method: value })}
                        aria-pressed={selected}
                        className={`flex flex-col items-center gap-2 rounded-2xl border-2 px-2 py-3.5 text-xs font-semibold transition ${
                          selected
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-800 shadow-md shadow-emerald-500/10 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:bg-emerald-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <span
                          className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                            selected ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <Icon className="h-5 w-5" />
                        </span>
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-800/40">
              <button
                type="button"
                onClick={() => setShowTxModal(false)}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-lg transition hover:shadow-xl focus:outline-none focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-60 ${
                  isDeposit
                    ? 'bg-gradient-to-r from-emerald-700 to-emerald-600 shadow-emerald-900/20 focus-visible:ring-emerald-500/40'
                    : 'bg-gradient-to-r from-rose-600 to-red-600 shadow-red-900/20 focus-visible:ring-rose-500/40'
                }`}
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? 'Processing...' : `Confirm ${isDeposit ? 'deposit' : 'withdrawal'}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Official Transaction Receipt Modal */}
      {activeReceipt && (
        <ReceiptModal
          receipt={activeReceipt}
          onClose={() => setActiveReceipt(null)}
        />
      )}
    </div>
  );
}
