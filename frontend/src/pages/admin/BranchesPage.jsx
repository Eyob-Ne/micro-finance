import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  Building,
  Plus,
  Search,
  Pencil,
  Power,
  Users,
  Phone,
  Mail,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  X,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import api from '../../api/axios.js';

const EMPTY_BRANCH = {
  branch_code: '',
  branch_name: '',
  region: 'Amhara',
  zone: '',
  woreda: '',
  phone: '',
  email: '',
  manager_id: '',
  status: 'ACTIVE',
};

export default function BranchesPage() {
  const [branches, setBranches] = useState([]);
  const [managers, setManagers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);
  const [form, setForm] = useState(EMPTY_BRANCH);
  const [saving, setSaving] = useState(false);

  const fetchBranches = async () => {
    setLoading(true);
    try {
      const [branchRes, usersRes] = await Promise.all([
        api.get('/branches'),
        api.get('/users', { params: { role: 'manager', is_active: 'true' } }),
      ]);
      setBranches(branchRes.data?.branches || []);
      setManagers(usersRes.data?.users || []);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to load branches');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBranches();
  }, []);

  const openCreateModal = () => {
    setEditingBranch(null);
    setForm(EMPTY_BRANCH);
    setShowModal(true);
  };

  const openEditModal = (b) => {
    setEditingBranch(b);
    setForm({
      branch_code: b.branch_code || '',
      branch_name: b.branch_name || '',
      region: b.region || 'Amhara',
      zone: b.zone || '',
      woreda: b.woreda || '',
      phone: b.phone || '',
      email: b.email || '',
      manager_id: b.manager_id || b.manager_user_id || '',
      status: b.status || 'ACTIVE',
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.branch_code.trim() || !form.branch_name.trim()) {
      toast.error('Branch code and branch name are required');
      return;
    }

    setSaving(true);
    try {
      if (editingBranch) {
        const res = await api.put(`/branches/${editingBranch.id}`, form);
        toast.success(res.data.message || 'Branch updated successfully');
      } else {
        const res = await api.post('/branches', form);
        toast.success(res.data.message || 'Branch created successfully');
      }
      setShowModal(false);
      fetchBranches();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to save branch');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (b) => {
    try {
      const res = await api.patch(`/branches/${b.id}/toggle-status`);
      toast.success(res.data.message || 'Branch status toggled');
      fetchBranches();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update branch status');
    }
  };

  // Filtered branches
  const filteredBranches = branches.filter((b) => {
    if (statusFilter && b.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const code = (b.branch_code || '').toLowerCase();
      const name = (b.branch_name || '').toLowerCase();
      const reg = (b.region || '').toLowerCase();
      const mgr = (b.manager_full_name || b.manager_name || '').toLowerCase();
      return code.includes(q) || name.includes(q) || reg.includes(q) || mgr.includes(q);
    }
    return true;
  });

  const totalStaff = branches.reduce((sum, b) => sum + Number(b.total_staff_count || 0), 0);
  const totalClients = branches.reduce((sum, b) => sum + Number(b.total_clients_count || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-100 text-primary-700">
              <Building className="h-5 w-5" />
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
              Branch Management
            </h1>
            <span className="rounded-full bg-primary-100 px-2.5 py-0.5 text-xs font-bold text-primary-800">
              Administrative Control
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Define organizational hierarchy, operational branch locations, and assigned leadership.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchBranches}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50 transition"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-primary-700 to-primary-600 px-4 py-2 text-xs font-bold text-white shadow-lg shadow-primary-900/20 hover:from-primary-800 hover:to-primary-700 transition"
          >
            <Plus className="h-4 w-4" /> Add New Branch
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 block">Total Branches</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{branches.length}</div>
          <p className="text-[11px] text-emerald-600 font-semibold mt-1">
            {branches.filter((b) => b.status === 'ACTIVE').length} Operational
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 block">Assigned Officers & Staff</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{totalStaff}</div>
          <p className="text-[11px] text-slate-400 mt-1">Across all active branches</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <span className="text-xs font-semibold text-slate-500 block">Network Client Base</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{totalClients}</div>
          <p className="text-[11px] text-slate-400 mt-1">Active borrowers and savers</p>
        </div>
      </div>

      {/* Main Table Section */}
      <section className="rounded-3xl border border-slate-200/70 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {['', 'ACTIVE', 'INACTIVE'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === st
                    ? 'bg-primary-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st === '' ? 'All Branches' : st}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search branch code or name..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-1.5 text-xs text-slate-900 outline-none focus:border-primary-500 focus:bg-white"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-16 text-center text-xs text-slate-400">Loading branch directory...</div>
        ) : filteredBranches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 py-12 text-center">
            <Building className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-700">No Branches Found</p>
            <p className="text-xs text-slate-400">Create your first branch or adjust your filter query.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200/70">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-600 border-b border-slate-200/70">
                <tr>
                  <th className="px-4 py-3">Code & Branch</th>
                  <th className="px-4 py-3">Region & Location</th>
                  <th className="px-4 py-3">Branch Manager</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3 text-center">Staff / Clients</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBranches.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-primary-100 px-2 py-0.5 font-mono font-bold text-primary-800">
                          {b.branch_code}
                        </span>
                        <span className="font-bold text-slate-900">{b.branch_name}</span>
                      </div>
                    </td>

                    <td className="px-4 py-3 text-slate-700">
                      <div>{b.region || 'Amhara'}</div>
                      <div className="text-[11px] text-slate-400">
                        {[b.zone, b.woreda].filter(Boolean).join(' • ') || 'N/A'}
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {b.manager_full_name || b.manager_name || 'Unassigned'}
                      </div>
                      {b.manager_email && (
                        <div className="text-[11px] text-slate-400">{b.manager_email}</div>
                      )}
                    </td>

                    <td className="px-4 py-3 text-slate-600">
                      <div className="flex items-center gap-1">
                        <Phone className="h-3 w-3 text-slate-400" />
                        <span>{b.phone || '—'}</span>
                      </div>
                      {b.email && (
                        <div className="flex items-center gap-1 text-[11px] text-slate-400">
                          <Mail className="h-3 w-3 text-slate-400" />
                          <span>{b.email}</span>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3 text-center font-semibold text-slate-700">
                      <span>{b.total_staff_count || 0} Staff</span>
                      <span className="text-slate-300 mx-1">|</span>
                      <span className="text-primary-700">{b.total_clients_count || 0} Clients</span>
                    </td>

                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          b.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {b.status}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(b)}
                          className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-200 transition"
                        >
                          <Pencil className="h-3 w-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(b)}
                          className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition ${
                            b.status === 'ACTIVE'
                              ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          <Power className="h-3 w-3" />
                          {b.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create / Edit Branch Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-lg rounded-3xl bg-white shadow-2xl overflow-hidden my-6 border border-slate-200">
            <div className="flex items-center justify-between bg-gradient-to-r from-primary-950 via-primary-900 to-primary-800 px-6 py-4 text-white">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-primary-950 shadow-md">
                  <Building className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold">
                    {editingBranch ? 'Edit Branch Details' : 'Create New Branch'}
                  </h3>
                  <p className="text-xs text-primary-200/80">
                    Vision Fund Microfinance Geographic Network
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-full p-2 hover:bg-white/15 transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Branch Code *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. MMB-01"
                    value={form.branch_code}
                    onChange={(e) => setForm({ ...form, branch_code: e.target.value.toUpperCase() })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono font-bold text-slate-900 outline-none focus:border-primary-600"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Branch Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Mekdela Main Branch"
                    value={form.branch_name}
                    onChange={(e) => setForm({ ...form, branch_name: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-primary-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Region</label>
                  <select
                    value={form.region}
                    onChange={(e) => setForm({ ...form, region: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-primary-600"
                  >
                    <option value="Amhara">Amhara</option>
                    <option value="Addis Ababa">Addis Ababa</option>
                    <option value="Oromia">Oromia</option>
                    <option value="Sidama">Sidama</option>
                    <option value="Tigray">Tigray</option>
                    <option value="SNNPR">SNNPR</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Zone</label>
                  <input
                    type="text"
                    placeholder="e.g. South Wollo"
                    value={form.zone}
                    onChange={(e) => setForm({ ...form, zone: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-primary-600"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Woreda</label>
                  <input
                    type="text"
                    placeholder="e.g. Tenta"
                    value={form.woreda}
                    onChange={(e) => setForm({ ...form, woreda: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-primary-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Branch Manager</label>
                  <select
                    value={form.manager_id}
                    onChange={(e) => setForm({ ...form, manager_id: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-primary-600"
                  >
                    <option value="">— Unassigned —</option>
                    {managers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name} ({m.branch_code || 'Unassigned'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Telephone</label>
                  <input
                    type="text"
                    placeholder="+251 33 221 4455"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-primary-600"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Branch Official Email</label>
                <input
                  type="email"
                  placeholder="branch@visionfund.et"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-primary-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary-700 px-5 py-2 font-bold text-white shadow-md hover:bg-primary-800 transition disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  {saving ? 'Saving...' : editingBranch ? 'Update Branch' : 'Create Branch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
