import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Plus,
  Search,
  UserCog,
  ShieldCheck,
  Mail,
  Trash2,
  X,
  AlertCircle,
  Pencil,
  Users,
  UserCheck,
  UserX,
  Eye,
  EyeOff,
  Lock,
  Loader2,
  RotateCcw,
  Building2,
  Globe,
  AlertTriangle,
} from 'lucide-react';
import api from '../api/axios.js';
import { useAuth } from '../context/AuthContext.jsx';
import { isValidEmail, isValidPassword } from '../utils/validators.js';

function Pagination({ page, totalPages, onPageChange }) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between px-6 py-3 border-t border-gray-100 bg-gray-50 text-sm dark:border-slate-800 dark:bg-slate-800/40">
      <span className="text-gray-600 dark:text-slate-400">Page {page} of {totalPages}</span>
      <div className="flex gap-2">
        <button
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >Previous</button>
        <button
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >Next</button>
      </div>
    </div>
  );
}

// Style mapping only (actual role options are loaded dynamically from /api/roles)
const ROLE_BADGE_STYLES = {
  admin: 'bg-violet-100 text-violet-700 ring-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:ring-violet-800',
  manager: 'bg-sky-100 text-sky-700 ring-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800',
  cashier: 'bg-emerald-100 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800',
  loan_officer: 'bg-amber-100 text-amber-800 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800',
  bcc: 'bg-indigo-100 text-indigo-700 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800',
  customer: 'bg-teal-100 text-teal-800 ring-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:ring-teal-800',
};

const AVATAR_GRADIENTS = [
  'from-emerald-500 to-emerald-700',
  'from-sky-500 to-blue-600',
  'from-violet-500 to-purple-700',
  'from-amber-400 to-orange-500',
  'from-rose-500 to-red-600',
  'from-teal-400 to-cyan-600',
];

const fieldClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 shadow-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-800/60';

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [inactiveCount, setInactiveCount] = useState(0);
  const [limit] = useState(10);

  // Modal State
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [confirmDel, setConfirmDel] = useState(null);
  const [confirmReactivate, setConfirmReactivate] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Form State
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role: '',
    branch_id: '',
  });

  // Load real branches and roles from backend
  const loadMeta = async () => {
    try {
      const [branchRes, roleRes] = await Promise.all([
        api.get('/branches'),
        api.get('/roles'),
      ]);
      setBranches(branchRes.data?.branches || []);
      setRoles(roleRes.data?.roles || []);
    } catch (error) {
      toast.error('Failed to load branches or roles');
    }
  };

  useEffect(() => {
    loadMeta();
  }, []);

  const loadUsers = async (pageNum = page, term = q, brFilter = branchFilter) => {
    setLoading(true);
    try {
      const params = { search: term.trim(), page: pageNum, limit };
      if (brFilter) params.branch_id = brFilter;
      const { data } = await api.get('/users', { params });
      const list = data.users || [];
      setUsers(list);
      setTotalPages(data.total_pages || 1);
      setTotalCount(data.total ?? list.length);
      setActiveCount(data.active_count ?? list.filter((u) => u.is_active).length);
      setInactiveCount(data.inactive_count ?? list.filter((u) => !u.is_active).length);
    } catch (error) {
      toast.error(error.response?.data?.error || 'Failed to load users');
    }
    setLoading(false);
  };

  useEffect(() => {
    setPage(1);
    const timer = setTimeout(() => {
      loadUsers(1, q, branchFilter);
    }, 300);
    return () => clearTimeout(timer);
  }, [q, branchFilter]); // eslint-disable-line

  const handlePageChange = (newPage) => {
    setPage(newPage);
    loadUsers(newPage, q, branchFilter);
  };

  const activeBranches = branches.filter((b) => b.status === 'ACTIVE');
  const activeRoles = roles.filter((r) => r.is_active);

  const openCreate = () => {
    setEditing(null);
    const defaultRole = activeRoles.find((r) => r.name === 'loan_officer')?.name || activeRoles[0]?.name || '';
    setForm({
      full_name: '',
      email: '',
      password: '',
      role: defaultRole,
      branch_id: '',
    });
    setShowPassword(false);
    setShowForm(true);
  };

  const openEdit = (u) => {
    setEditing(u);
    setForm({
      full_name: u.full_name,
      email: u.email,
      password: '',
      role: u.role,
      branch_id: u.branch_id || '',
    });
    setShowForm(true);
  };

  const isSelectedRoleAdmin = form.role === 'admin';

  const save = async (e) => {
    e.preventDefault();

    if (!form.full_name.trim()) {
      toast.error('Full name is required');
      return;
    }

    if (form.email && !isValidEmail(form.email)) {
      toast.error('Please enter a valid email address');
      return;
    }

    if (!form.role) {
      toast.error('Please select a role');
      return;
    }

    if (!isSelectedRoleAdmin && !form.branch_id) {
      toast.error('Please assign a branch for non-admin users');
      return;
    }

    if (!editing) {
      if (!isValidPassword(form.password)) {
        toast.error('Password must be between 6 and 72 characters');
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        full_name: form.full_name.trim(),
        role: form.role,
        branch_id: isSelectedRoleAdmin ? null : form.branch_id,
      };
      if (editing) {
        await api.put(`/users/${editing.id}`, payload);
        toast.success('User updated successfully');
      } else {
        await api.post('/users', {
          ...payload,
          email: form.email.trim(),
          password: form.password,
        });
        toast.success('User created successfully');
      }
      setShowForm(false);
      loadUsers(page, q, branchFilter);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save user');
    }
    setSaving(false);
  };

  const deactivateUser = async () => {
    setSaving(true);
    try {
      await api.delete(`/users/${confirmDel.id}`);
      toast.success('User deactivated successfully');
      setConfirmDel(null);
      loadUsers(page, q, branchFilter);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to deactivate user');
    }
    setSaving(false);
  };

  const reactivateUser = async () => {
    setSaving(true);
    try {
      await api.put(`/users/${confirmReactivate.id}/reactivate`);
      toast.success('User reactivated successfully');
      setConfirmReactivate(null);
      loadUsers(page, q, branchFilter);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to reactivate user');
    }
    setSaving(false);
  };

  const getRoleBadge = (u) => {
    const style =
      ROLE_BADGE_STYLES[u.role] ||
      'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700';
    const label = u.role_display_name || roles.find((r) => r.name === u.role)?.display_name || u.role;
    return (
      <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${style}`}>
        <ShieldCheck className="h-3.5 w-3.5" />
        {label}
      </span>
    );
  };

  const renderBranchCell = (u) => {
    if (u.role === 'admin') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
          <Globe className="h-3.5 w-3.5" />
          All Branches (Admin)
        </span>
      );
    }
    if (!u.branch_id) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
          <AlertTriangle className="h-3.5 w-3.5" />
          Unassigned
        </span>
      );
    }
    return (
      <div className="flex items-center gap-2">
        <Building2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <div>
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{u.branch_name || 'Branch'}</div>
          {u.branch_code && (
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{u.branch_code}</div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <style>{`
        @keyframes users-pop { from { opacity: 0; transform: translateY(12px) scale(.97); } to { opacity: 1; transform: none; } }
        @keyframes users-fade { from { opacity: 0; } to { opacity: 1; } }
        .users-pop { animation: users-pop .22s cubic-bezier(.2,.8,.2,1) both; }
        .users-fade { animation: users-fade .2s ease both; }
        @media (prefers-reduced-motion: reduce) { .users-pop, .users-fade { animation: none; } }
      `}</style>

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">System users</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Create employee accounts and manage branch &amp; role assignments.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-900/20 transition hover:-translate-y-0.5 hover:shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/40 active:translate-y-0"
        >
          <Plus className="h-4 w-4" /> Add staff member
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          { label: 'Total staff', value: activeCount + inactiveCount || totalCount, icon: Users, tile: 'from-sky-500 to-blue-600', glow: 'shadow-blue-500/30' },
          { label: 'Active', value: activeCount, icon: UserCheck, tile: 'from-emerald-500 to-emerald-700', glow: 'shadow-emerald-500/30' },
          { label: 'Deactivated', value: inactiveCount, icon: UserX, tile: 'from-slate-400 to-slate-600', glow: 'shadow-slate-500/30' },
        ].map(({ label, value, icon: Icon, tile, glow }) => (
          <div key={label} className="flex items-center gap-4 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${tile} text-white shadow-lg ${glow}`}>
              <Icon className="h-6 w-6" />
            </span>
            <div>
              <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100">{loading ? '...' : value}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Search & Branch Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input
            className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-12 pr-10 text-sm shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            placeholder="Search by name, email, role, or branch..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && (
            <button
              onClick={() => setQ('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <select
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          aria-label="Filter by branch"
          className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 shadow-sm outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <option value="">All Branches</option>
          <option value="unassigned">Unassigned Employees</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.branch_code} — {b.branch_name}
            </option>
          ))}
        </select>
      </div>

      {/* Users table */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/70 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-6 py-4">Employee Name</th>
                <th className="px-6 py-4">Email</th>
                <th className="px-6 py-4">Assigned Role</th>
                <th className="px-6 py-4">Assigned Branch</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                [...Array(4)].map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    {[...Array(6)].map((_, j) => (
                      <td key={j} className="px-6 py-5">
                        <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-700" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-20 text-center">
                    <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                      <UserCog className="h-8 w-8" />
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">No users found</h3>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Try a different filter or add a new staff member.</p>
                  </td>
                </tr>
              ) : (
                users.map((u, idx) => (
                  <tr key={u.id} className={`group transition-colors hover:bg-emerald-50/40 dark:hover:bg-slate-800/40 ${!u.is_active ? 'bg-slate-50/60 dark:bg-slate-800/20' : ''}`}>
                    <td className="px-6 py-4">
                      <div className={`flex items-center gap-3 ${!u.is_active ? 'opacity-60' : ''}`}>
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${
                            AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length]
                          } font-bold text-white shadow-md`}
                        >
                          {u.full_name?.charAt(0).toUpperCase() || '?'}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                            {u.full_name}
                            {u.id === currentUser?.id && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">You</span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            Joined {u.created_at ? new Date(u.created_at).toLocaleDateString() : 'N/A'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <Mail className="h-4 w-4 text-emerald-500" /> {u.email}
                      </span>
                    </td>
                    <td className="px-6 py-4">{getRoleBadge(u)}</td>
                    <td className="px-6 py-4">{renderBranchCell(u)}</td>
                    <td className="px-6 py-4">
                      {u.is_active ? (
                        <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <span className="relative flex h-2 w-2">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                          </span>
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-2 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                          <span className="h-2 w-2 rounded-full bg-rose-500" />
                          Deactivated
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() => openEdit(u)}
                          className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700 transition hover:bg-emerald-600 hover:text-white dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-600 dark:hover:text-white"
                          title="Edit"
                          aria-label="Edit user"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        {u.id !== currentUser?.id && u.is_active && (
                          <button
                            onClick={() => setConfirmDel(u)}
                            className="rounded-xl bg-rose-50 p-2.5 text-rose-600 transition hover:bg-rose-600 hover:text-white dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
                            title="Deactivate"
                            aria-label="Deactivate user"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                        {!u.is_active && (
                          <button
                            onClick={() => setConfirmReactivate(u)}
                            className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700 transition hover:bg-emerald-600 hover:text-white dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-600 dark:hover:text-white"
                            title="Reactivate user"
                            aria-label="Reactivate user"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} onPageChange={handlePageChange} />
      </div>

      {/* ───────── Create / edit modal ───────── */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="users-fade absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => setShowForm(false)} />
          <form
            onSubmit={save}
            className="users-pop relative flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-slate-900 dark:border dark:border-slate-700"
          >
            <div className="flex items-center justify-between bg-gradient-to-r from-emerald-900 to-emerald-700 px-6 py-5 text-white">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-emerald-950">
                  <UserCog className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-lg font-bold">{editing ? 'Edit user' : 'Add staff member'}</h3>
                  <p className="text-xs text-emerald-100/80">Fields marked * are required</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close"
                className="rounded-full p-2 transition hover:bg-white/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Full name <span className="text-rose-500">*</span>
                </label>
                <input
                  required
                  className={fieldClass}
                  placeholder="e.g. Abebe Bikila"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Email address <span className="text-rose-500">*</span>
                </label>
                <input
                  required
                  type="email"
                  disabled={!!editing}
                  className={fieldClass}
                  placeholder="name@company.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>

              {!editing && (
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Initial password <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      minLength={6}
                      className={`${fieldClass} pl-10 pr-12`}
                      placeholder="At least 6 characters"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {/* Dynamic Role Selection from /api/roles */}
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Role <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  className={fieldClass}
                  value={form.role}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      role: e.target.value,
                      branch_id: e.target.value === 'admin' ? '' : form.branch_id,
                    })
                  }
                >
                  <option value="">— Select a role —</option>
                  {activeRoles.map((r) => (
                    <option key={r.id} value={r.name}>
                      {r.display_name} ({r.name})
                    </option>
                  ))}
                </select>
              </div>

              {/* Dynamic Branch Selection from /api/branches */}
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Assigned branch {!isSelectedRoleAdmin && <span className="text-rose-500">*</span>}
                </label>
                {isSelectedRoleAdmin ? (
                  <div className="flex items-center gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2.5 text-xs font-semibold text-violet-700 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300">
                    <Globe className="h-4 w-4" />
                    System Admin has organization-wide access across all branches.
                  </div>
                ) : (
                  <select
                    required
                    className={fieldClass}
                    value={form.branch_id}
                    onChange={(e) => setForm({ ...form, branch_id: e.target.value })}
                  >
                    <option value="">— Select an active branch —</option>
                    {activeBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.branch_code} — {b.branch_name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4 dark:border-slate-800 dark:bg-slate-800/40">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-700 to-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-900/20 transition hover:shadow-xl focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/40 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? 'Saving...' : editing ? 'Save changes' : 'Create user'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ───────── Deactivate confirmation ───────── */}
      {confirmDel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="users-fade absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => setConfirmDel(null)} />
          <div className="users-pop relative w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl dark:bg-slate-900 dark:border dark:border-slate-800">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-lg shadow-red-500/30">
              <AlertCircle className="h-7 w-7" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Deactivate user</h3>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              Are you sure you want to deactivate <strong className="text-slate-800 dark:text-slate-200">{confirmDel.full_name}</strong>?
            </p>
            <p className="mb-6 mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              They will no longer be able to log in to the system. Their audit history will be preserved.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmDel(null)}
                className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={deactivateUser}
                disabled={saving}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-rose-600/25 transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? 'Deactivating...' : 'Deactivate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ───────── Reactivate confirmation ───────── */}
      {confirmReactivate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="users-fade absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={() => setConfirmReactivate(null)} />
          <div className="users-pop relative w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl dark:bg-slate-900 dark:border dark:border-slate-800">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-lg shadow-emerald-500/30">
              <RotateCcw className="h-7 w-7" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Reactivate user</h3>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              Are you sure you want to reactivate <strong className="text-slate-800 dark:text-slate-200">{confirmReactivate.full_name}</strong>?
            </p>
            <p className="mb-6 mt-3 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
              They will regain login access with their existing role ({confirmReactivate.role}) and branch.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setConfirmReactivate(null)}
                className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={reactivateUser}
                disabled={saving}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? 'Reactivating...' : 'Reactivate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
