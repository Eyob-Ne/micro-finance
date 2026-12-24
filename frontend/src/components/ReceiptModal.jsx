import { useEffect, useRef } from 'react';
import { Printer, X, CheckCircle2 } from 'lucide-react';

export default function ReceiptModal({ receipt, onClose }) {
  const printRef = useRef(null);

  useEffect(() => {
    if (!receipt) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [receipt, onClose]);

  if (!receipt) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="receipt-overlay fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <style>{`
        .receipt-scroll { scrollbar-width: thin; scrollbar-color: #cbd5e1 transparent; }
        .receipt-scroll::-webkit-scrollbar { width: 8px; }
        .receipt-scroll::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 999px; }
        .receipt-scroll::-webkit-scrollbar-track { background: transparent; }

        @media print {
          body * {
            visibility: hidden !important;
          }
          /* let the receipt print in full, without the on-screen size limits */
          .receipt-overlay {
            position: static !important;
            display: block !important;
            padding: 0 !important;
            background: transparent !important;
            overflow: visible !important;
          }
          .receipt-card {
            position: static !important;
            max-height: none !important;
            overflow: visible !important;
            border: none !important;
            box-shadow: none !important;
          }
          .receipt-scroll {
            max-height: none !important;
            overflow: visible !important;
          }
          #printable-receipt, #printable-receipt * {
            visibility: visible !important;
          }
          #printable-receipt {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 24px !important;
            background-color: #ffffff !important;
            color: #0f172a !important;
            box-shadow: none !important;
            border: 1px solid #ccc !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {/* Card: never taller than the screen. Header and footer stay put, the receipt scrolls. */}
      <div
        className="receipt-card relative flex w-full max-w-lg max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] flex-col rounded-3xl bg-white dark:bg-slate-900 shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-700"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar (Hidden when printing) */}
        <div className="no-print flex shrink-0 items-center justify-between border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Transaction Successful
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-md hover:bg-emerald-700 transition"
            >
              <Printer className="h-4 w-4" />
              <span>Print Receipt</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              title="Close receipt (Esc)"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-200 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 dark:hover:bg-rose-900/40 dark:hover:text-rose-300 transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable area: the receipt scrolls inside the card when the screen is short */}
        <div className="receipt-scroll min-h-0 flex-1 overflow-y-auto bg-white">
          {/* Printable Voucher Content — strictly white paper with dark text even in dark mode */}
          <div id="printable-receipt" ref={printRef} className="p-5 sm:p-8 space-y-5 text-slate-900 bg-white">
            {/* Header */}
            <div className="text-center border-b-2 border-dashed border-slate-200 pb-4">
              <div className="flex items-center justify-center gap-2 mb-1">
                <div className="h-8 w-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center font-black text-sm">
                  VF
                </div>
                <h2 className="text-xl font-black tracking-tight text-slate-900">
                  VisionFund Microfinance
                </h2>
              </div>
              <p className="text-xs text-slate-500 uppercase font-semibold tracking-wider">
                Digital Microfinance Management System (DMMS)
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Official Branch Cash Transaction Voucher
              </p>
            </div>

            {/* Metadata Row */}
            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Receipt Number</span>
                <strong className="font-mono text-slate-900 text-xs">{receipt.receipt_number || 'RCP-PENDING'}</strong>
              </div>
              <div className="text-right">
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Date & Time</span>
                <span className="text-slate-700">
                  {receipt.payment_date ? new Date(receipt.payment_date).toLocaleString() : new Date().toLocaleString()}
                </span>
              </div>
            </div>

            {/* Client & Account Details */}
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Client / Customer:</span>
                <strong className="text-slate-900">{receipt.client_name || 'Valued Customer'}</strong>
              </div>
              {receipt.account_number && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Account Number:</span>
                  <strong className="font-mono font-bold text-slate-900">{receipt.account_number}</strong>
                </div>
              )}
              {receipt.national_id && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">National / Kebele ID:</span>
                  <span className="font-mono text-slate-800">{receipt.national_id}</span>
                </div>
              )}
              {receipt.loan_code && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Loan Code:</span>
                  <span className="font-mono font-bold text-slate-800">{receipt.loan_code}</span>
                </div>
              )}
              {receipt.product_name && (
                <div className="flex justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Product:</span>
                  <span className="text-slate-800">{receipt.product_name}</span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Transaction Type:</span>
                <strong className="text-emerald-700">{receipt.transaction_type || 'Cash Transaction'}</strong>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Payment Mode:</span>
                <span className="font-semibold text-slate-800 uppercase">{receipt.payment_method || 'CASH'}</span>
              </div>
            </div>

            {/* Amount Box */}
            <div className="rounded-2xl border-2 border-emerald-600 bg-emerald-50/60 p-4 text-center">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                Amount Transacted
              </span>
              <p className="text-3xl font-black text-emerald-950 mt-1">
                ETB {Number(receipt.amount_paid || receipt.amount || receipt.amount_disbursed || 0).toLocaleString()}
              </p>
            </div>

            {/* Balances if available */}
            {(receipt.remaining_balance !== undefined || receipt.balance_after !== undefined) && (
              <div className="grid grid-cols-2 gap-3 text-xs text-center border-t border-slate-100 pt-3">
                {receipt.balance_before !== undefined && (
                  <div>
                    <span className="text-slate-400 block text-[10px]">Previous Balance</span>
                    <span className="font-semibold text-slate-700">ETB {Number(receipt.balance_before).toLocaleString()}</span>
                  </div>
                )}
                {receipt.balance_after !== undefined && (
                  <div>
                    <span className="text-slate-400 block text-[10px]">Updated Balance</span>
                    <strong className="text-emerald-800">ETB {Number(receipt.balance_after).toLocaleString()}</strong>
                  </div>
                )}
                {receipt.remaining_balance !== undefined && (
                  <div className="col-span-2">
                    <span className="text-slate-400 block text-[10px]">Remaining Loan Outstanding</span>
                    <strong className="text-slate-900">ETB {Number(receipt.remaining_balance).toLocaleString()}</strong>
                  </div>
                )}
              </div>
            )}

            {/* Signatures */}
            <div className="pt-6 grid grid-cols-2 gap-8 text-[11px] text-slate-600 border-t-2 border-dashed border-slate-200">
              <div>
                <div className="border-b border-slate-400 h-8" />
                <p className="mt-1 font-semibold text-slate-800">{receipt.received_by_name || receipt.teller_name || receipt.disbursed_by_name || 'Authorized Teller'}</p>
                <p className="text-[10px] text-slate-400">Teller / Cashier Signature</p>
              </div>
              <div className="text-right">
                <div className="border-b border-slate-400 h-8" />
                <p className="mt-1 font-semibold text-slate-800">{receipt.client_name || 'Customer'}</p>
                <p className="text-[10px] text-slate-400">Customer Signature / Thumbprint</p>
              </div>
            </div>

            {/* Footer note */}
            <p className="text-center text-[10px] text-slate-400 pt-2">
              Thank you for banking with VisionFund Ethiopia. Please keep this receipt for your records.
            </p>
          </div>
        </div>

        {/* Bottom Control Footer (Hidden when printing) */}
        <div className="no-print flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 px-4 py-3 sm:px-6 sm:py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-600 transition"
          >
            <X className="h-3.5 w-3.5" />
            Close
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Receipt
          </button>
        </div>
      </div>
    </div>
  );
}