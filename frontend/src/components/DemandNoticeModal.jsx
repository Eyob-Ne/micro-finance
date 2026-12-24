import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import {
  X,
  Printer,
  Copy,
  AlertTriangle,
  Building,
  User,
  ShieldAlert,
  Calendar,
  Phone,
  FileText,
  Clock,
  Check,
  Scale,
  Loader2,
} from 'lucide-react';
import api from '../api/axios.js';

export default function DemandNoticeModal({ loanId, onClose }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!loanId) return;
    const fetchNotice = async () => {
      setLoading(true);
      try {
        const res = await api.get(`/arrears/${loanId}/demand-notice`);
        setData(res.data);
      } catch (err) {
        toast.error(err.response?.data?.error || 'Failed to generate demand notice');
        onClose();
      } finally {
        setLoading(false);
      }
    };
    fetchNotice();
  }, [loanId]);

  if (!loanId) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleCopySMS = () => {
    if (data?.sms_content) {
      navigator.clipboard.writeText(data.sms_content);
      setCopied(true);
      toast.success('SMS reminder text copied to clipboard');
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm overflow-y-auto">
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-demand-notice, #printable-demand-notice * {
            visibility: visible;
          }
          #printable-demand-notice {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 20px;
            background: white !important;
            box-shadow: none !important;
            border: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div className="relative w-full max-w-3xl rounded-3xl bg-white shadow-2xl overflow-hidden my-6 border border-slate-200">
        {/* Modal Header */}
        <div className="no-print flex items-center justify-between bg-gradient-to-r from-red-950 via-rose-900 to-red-900 px-6 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-red-950 shadow-md">
              <Scale className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-bold">Formal Loan Default & Arrears Demand Notice</h3>
              <p className="text-xs text-rose-200/80">Vision Fund Microfinance Credit Recovery Division</p>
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

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-500">
            <Loader2 className="h-8 w-8 animate-spin text-rose-600" />
            <p className="text-xs font-semibold">Compiling delinquent loan balance & guarantor registry...</p>
          </div>
        ) : data ? (
          <div className="max-h-[82vh] overflow-y-auto p-6 space-y-6">
            {/* Quick Action Toolbar */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-rose-50 border border-rose-200 p-3 rounded-2xl">
              <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                <span>Notice Ref: {data.notice_number}</span>
                <span className="text-rose-500 font-normal">|</span>
                <span className="text-rose-700 font-extrabold">{data.delinquency?.days_overdue} Days Past Due</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySMS}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-rose-300 px-3 py-1.5 text-xs font-bold text-rose-800 shadow-sm hover:bg-rose-100 transition"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5 text-rose-600" />}
                  {copied ? 'Copied' : 'Copy SMS'}
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-4 py-1.5 text-xs font-bold text-white shadow-md hover:bg-rose-800 transition"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Formal Letter
                </button>
              </div>
            </div>

            {/* Printable Letterhead Document */}
            <div
              id="printable-demand-notice"
              className="bg-white p-8 rounded-2xl border-2 border-slate-300 shadow-sm space-y-6 text-slate-900 font-serif"
            >
              {/* Institutional Letterhead */}
              <div className="text-center border-b-2 border-slate-900 pb-5">
                <h1 className="text-xl font-extrabold tracking-wide text-slate-950 uppercase font-sans">
                  VISION FUND MICROFINANCE INSTITUTION S.C.
                </h1>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-700 mt-1 font-sans">
                  CREDIT OPERATIONS & DEBT RECOVERY ENFORCEMENT UNIT
                </p>
                <p className="text-xs text-slate-600 font-sans mt-0.5">
                  {data.branch?.name} ({data.branch?.code}) — {data.branch?.address} | Tel: {data.branch?.phone}
                </p>
                <div className="mt-3 inline-block rounded border border-rose-800 bg-rose-50 px-4 py-1 text-xs font-extrabold text-rose-900 font-sans">
                  FINAL LEGAL DEMAND FOR IMMEDIATE OVERDUE LOAN REPAYMENT
                </div>
              </div>

              {/* Reference & Dates */}
              <div className="flex justify-between items-center text-xs font-sans border-b border-slate-200 pb-3">
                <div>
                  <span className="font-bold">Notice Reference: </span>
                  <span className="font-mono font-semibold">{data.notice_number}</span>
                </div>
                <div className="text-right">
                  <div>
                    <span className="font-bold">Date of Issuance: </span>
                    <span>{new Date(data.issued_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                  </div>
                  <div className="text-rose-700 font-extrabold mt-0.5">
                    <span>Payment Deadline: </span>
                    <span>{data.payment_deadline_formatted}</span>
                  </div>
                </div>
              </div>

              {/* Addressee (Borrower) */}
              <div className="text-xs font-sans space-y-1 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <p className="font-bold text-slate-900 uppercase">TO THE BORROWER:</p>
                <p className="font-extrabold text-sm text-slate-950">{data.borrower?.name}</p>
                <p>Account Number: <strong className="font-mono">{data.borrower?.account_number || 'N/A'}</strong> | National ID: <strong className="font-mono">{data.borrower?.national_id || 'N/A'}</strong> | Phone: <strong>{data.borrower?.phone}</strong></p>
                <p>Residential Address: {data.borrower?.address || 'N/A'} | Trade: {data.borrower?.business_type || 'Micro-Enterprise'}</p>
                <p>Loan Account: <strong className="font-mono">#{data.loan?.id?.substring(0, 8)}</strong> ({data.loan?.product_name})</p>
              </div>

              {/* Formal Warning Body */}
              <div className="text-xs leading-relaxed space-y-3 font-sans text-slate-800">
                <p>
                  <strong>RE: FORMAL NOTICE OF DEFAULT AND DEMAND FOR IMMEDIATE PAYMENT</strong>
                </p>
                <p>
                  Records at <strong>Vision Fund Microfinance ({data.branch?.name})</strong> reveal that your loan facility referenced above has fallen into serious delinquency, with repayments in arrears for <strong>{data.delinquency?.days_overdue} calendar days</strong>, representing <strong>{data.delinquency?.missed_installments_count} missed installment cycle(s)</strong>.
                </p>
                <p>
                  Despite verbal and informal notifications by your assigned Loan Officer, the overdue balance remains unpaid. Consequently, your loan account has been flagged under substandard portfolio risk, accumulating institutional late-payment penalties in accordance with loan covenants.
                </p>
              </div>

              {/* Itemized Delinquency Table */}
              <div className="overflow-hidden rounded-xl border border-slate-900 font-sans text-xs">
                <table className="w-full text-left">
                  <thead className="bg-slate-900 text-white font-bold">
                    <tr>
                      <th className="px-4 py-2.5">Arrears Item Description</th>
                      <th className="px-4 py-2.5 text-right">Amount (ETB)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="px-4 py-2">Overdue Principal in Arrears</td>
                      <td className="px-4 py-2 text-right font-semibold">
                        ETB {Number(data.delinquency?.overdue_principal || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2">Overdue Interest Accrued</td>
                      <td className="px-4 py-2 text-right font-semibold">
                        ETB {Number(data.delinquency?.overdue_interest || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 text-rose-700">Late Payment Penalty Charges Accrued</td>
                      <td className="px-4 py-2 text-right font-semibold text-rose-700">
                        ETB {Number(data.delinquency?.accrued_penalty || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                    <tr className="bg-rose-50 font-extrabold text-sm border-t-2 border-slate-900">
                      <td className="px-4 py-3 text-rose-950 uppercase">TOTAL IMMEDIATE PAYMENT DEMANDED</td>
                      <td className="px-4 py-3 text-right text-rose-950">
                        ETB {Number(data.delinquency?.total_demand_amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Co-Signers & Collateral Section */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-sans text-xs">
                {/* Guarantors */}
                <div className="rounded-xl border border-slate-200 p-3 bg-slate-50">
                  <h4 className="font-bold text-slate-900 uppercase mb-1.5 flex items-center gap-1.5 text-[11px]">
                    <User className="h-3.5 w-3.5 text-slate-700" />
                    Notified Loan Guarantors:
                  </h4>
                  {data.guarantors && data.guarantors.length > 0 ? (
                    <ul className="space-y-1.5">
                      {data.guarantors.map((g) => (
                        <li key={g.guarantor_number} className="text-slate-700">
                          <strong>#{g.guarantor_number} {g.full_name}</strong> ({g.relationship})
                          <div className="text-[11px] text-slate-500">Phone: {g.phone} | ID: {g.national_id || 'N/A'}</div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-500 italic">No individual guarantors registered.</p>
                  )}
                </div>

                {/* Collateral */}
                <div className="rounded-xl border border-slate-200 p-3 bg-slate-50">
                  <h4 className="font-bold text-slate-900 uppercase mb-1.5 flex items-center gap-1.5 text-[11px]">
                    <ShieldAlert className="h-3.5 w-3.5 text-rose-700" />
                    Pledged Security / Collateral:
                  </h4>
                  {data.collaterals && data.collaterals.length > 0 ? (
                    <ul className="space-y-1.5">
                      {data.collaterals.map((c, i) => (
                        <li key={i} className="text-slate-700">
                          <strong>{c.type}</strong>: {c.description}
                          <div className="text-[11px] text-slate-500">
                            Est. Value: ETB {Number(c.estimated_value || 0).toLocaleString()} | Loc: {c.location || 'N/A'}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-slate-500 italic">Micro-enterprise personal guarantee.</p>
                  )}
                </div>
              </div>

              {/* Legal Directive */}
              <div className="p-3 bg-amber-50/70 border border-amber-300 rounded-xl text-[11px] font-sans text-amber-950 space-y-1">
                <p className="font-extrabold uppercase">LEGAL DIRECTIVE & COVENANT ENFORCEMENT:</p>
                <p>
                  You are hereby ordered to deposit the full demanded amount of <strong>ETB {Number(data.delinquency?.total_demand_amount || 0).toLocaleString()}</strong> at any Vision Fund cashier teller on or before <strong>{data.payment_deadline_formatted}</strong>.
                </p>
                <p>
                  Failure to comply within <strong>seven (7) calendar days</strong> will immediately trigger formal legal proceedings under civil microfinance proclamations, including: (1) Seizure and public auction of pledged collateral; (2) Freezing and debiting bank savings accounts of listed guarantors; and (3) Reporting non-performing default to the National Bank of Ethiopia Credit Reference Bureau (NBE CRB).
                </p>
              </div>

              {/* Signatures */}
              <div className="pt-8 grid grid-cols-3 gap-6 text-center font-sans text-xs border-t border-slate-300">
                <div>
                  <div className="border-b border-slate-800 pb-1 font-bold">______________________</div>
                  <p className="mt-1 font-bold text-slate-900">Credit Recovery Officer</p>
                  <p className="text-[10px] text-slate-500">Signature & Date</p>
                </div>
                <div>
                  <div className="border-b border-slate-800 pb-1 font-bold">______________________</div>
                  <p className="mt-1 font-bold text-slate-900">Branch Manager</p>
                  <p className="text-[10px] text-slate-500">Authorized Stamp & Date</p>
                </div>
                <div>
                  <div className="border-b border-slate-800 pb-1 font-bold">______________________</div>
                  <p className="mt-1 font-bold text-slate-900">Borrower / Co-Signer</p>
                  <p className="text-[10px] text-slate-500">Acknowledgement Signature</p>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
