import React, { useEffect, useRef, useState } from 'react';

type CashfreeClient = { checkout: (options: { paymentSessionId: string; redirectTarget: '_self' }) => Promise<unknown> };
declare global {
  interface Window { Cashfree?: (options: { mode: 'sandbox' | 'production' }) => CashfreeClient; }
}

function loadCashfreeSdk(): Promise<NonNullable<Window['Cashfree']>> {
  if (window.Cashfree) return Promise.resolve(window.Cashfree);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-cashfree-sdk="true"]');
    const reusable = existing && existing.dataset.loaded !== 'true' ? existing : null;
    if (existing && !reusable) existing.remove();
    const script = reusable || document.createElement('script');
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    script.async = true;
    script.dataset.cashfreeSdk = 'true';
    script.onload = () => {
      script.dataset.loaded = 'true';
      if (window.Cashfree) resolve(window.Cashfree);
      else {
        script.remove();
        reject(new Error('Cashfree checkout SDK did not initialize.'));
      }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Could not load the secure checkout SDK.'));
    };
    if (!existing) document.head.appendChild(script);
  });
}
import { useApp } from '../../context/AppContext';
import {
  Booking,
  GSTInvoice,
  Quotation,
  PaymentMode,
  PaymentPlanType,
  PaymentRecord,
} from '../../types';
import { formatINR } from '../../utils/gstHelper';
import { getFullPaymentInputMinimum } from '../../utils/money.ts';
import { getSuggestedAdvanceAmount, validateManualPaymentAmount } from '../../utils/paymentAmountValidation.ts';
import { isCashOnSiteAvailable } from '../../utils/cashOnSiteAvailability.ts';
import { hasCashfreeCheckoutError } from '../../utils/paymentDisplay.ts';
import confetti from 'canvas-confetti';
import {
  X,
  CreditCard,
  QrCode,
  Building,
  Landmark,
  CheckCircle2,
  Copy,
  Check,
  FileText,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  Banknote,
  Smartphone,
} from 'lucide-react';

export const PaymentModal: React.FC = () => {
  const {
    activePaymentModal,
    closePaymentModal,
    settings,
    recordPayment,
    setActiveReceipt,
    currentUser,
  } = useApp();

  const [paymentPlan, setPaymentPlan] = useState<PaymentPlanType>('Advance Payment');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(currentUser?.role === 'customer' ? 'Pay Now (Online)' : 'Bank Transfer');
  const [customAmount, setCustomAmount] = useState<string>('');
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [bankName, setBankName] = useState<string>('Kotak Mahindra Bank');
  const [paymentNotes, setPaymentNotes] = useState<string>('');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const processingRef = useRef(false);
  const [paymentError, setPaymentError] = useState('');

  // Each opened payment session gets a fresh form; never carry an amount or transaction reference to another invoice.
  useEffect(() => {
    if (!activePaymentModal?.isOpen) return;
    setPaymentPlan('Advance Payment');
    setPaymentMode(currentUser?.role === 'customer' ? 'Pay Now (Online)' : 'Bank Transfer');
    setCustomAmount('');
    setTransactionRef('');
    setBankName('Kotak Mahindra Bank');
    setPaymentNotes('');
    setCopiedField(null);
    setPaymentError('');
  }, [activePaymentModal?.idempotencyKey, activePaymentModal?.isOpen, currentUser?.role]);

  if (!activePaymentModal || !activePaymentModal.isOpen) return null;

  const { booking, invoice, quotation } = activePaymentModal;
  const idempotencyKey = activePaymentModal.idempotencyKey;

  // Determine total bill and balance
  const totalAmount = invoice?.grandTotal || 0;

  const alreadyPaid = invoice?.paidAmount || 0;
  const balanceDue = Math.max(0, totalAmount - alreadyPaid);

  const defaultAdvance = Math.round(totalAmount * (settings.paymentTerms?.standardAdvancePercentage ?? 40) / 100);
  const suggestedAdvanceAmount = getSuggestedAdvanceAmount(balanceDue, defaultAdvance);

  const effectiveAmount = paymentMode === 'Pay Now (Online)' ? balanceDue :
    paymentPlan === 'Full Payment'
      ? balanceDue
      : customAmount
      ? Number(customAmount)
      : suggestedAdvanceAmount;

  const customerName =
    invoice?.customerName || booking?.customerName || quotation?.customerName || currentUser?.name || '';
  const customerPhone =
    invoice?.customerPhone || booking?.customerPhone || quotation?.customerPhone || currentUser?.phone || '';
  const customerEmail =
    invoice?.customerEmail || booking?.customerEmail || quotation?.customerEmail || currentUser?.email || '';

  const copyToClipboard = (text: string, field: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (processingRef.current) return;
    setPaymentError('');
    if (!invoice) {
      setPaymentError('Create an official invoice before starting payment. Booking budgets and quotations are not payable totals.');
      return;
    }
    if (!Number.isFinite(balanceDue) || balanceDue <= 0) {
      setPaymentError('This invoice has no outstanding balance.');
      return;
    }
    if (paymentMode !== 'Pay Now (Online)') {
      const amountError = validateManualPaymentAmount(Number(effectiveAmount), balanceDue, paymentPlan);
      if (amountError) {
        setPaymentError(amountError);
        return;
      }
    }
    if (paymentMode === 'Pay Now (Online)') {
      if (currentUser?.role !== 'customer') {
        setPaymentError('Online checkout can only be started from the signed-in customer account.');
        return;
      }
      if (balanceDue <= 0) {
        setPaymentError('This invoice has no outstanding balance.');
        return;
      }
      processingRef.current = true;
      setIsProcessing(true);
      try {
        const response = await fetch('/api/cashfree/orders', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ invoiceId: invoice.id }),
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok || typeof payload?.paymentSessionId !== 'string'
          || !['sandbox', 'production'].includes(payload?.environment)) {
          throw new Error(payload?.error || 'Unable to start secure checkout.');
        }
        const Cashfree = await loadCashfreeSdk();
        const cashfree = Cashfree({ mode: payload.environment });
        const checkoutResult = await cashfree.checkout({ paymentSessionId: payload.paymentSessionId, redirectTarget: '_self' });
        if (hasCashfreeCheckoutError(checkoutResult)) {
          setPaymentError('Cashfree checkout did not complete. KlickKar has not confirmed this payment. Refresh the invoice to check its status before retrying.');
        }
      } catch (error) {
        setPaymentError(error instanceof Error ? error.message : 'Secure checkout could not be started.');
      } finally {
        processingRef.current = false;
        setIsProcessing(false);
      }
      return;
    }
    if (currentUser?.role !== 'admin') {
      setPaymentError('For UPI or bank transfer, complete the offline payment using the details below and share the actual reference with KlickKar. An admin will verify and confirm it; customers cannot mark an offline payment as paid.');
      return;
    }
    if (paymentMode !== 'Cash on Site' && !transactionRef.trim()) {
      setPaymentError('Enter the actual bank / UPI transaction reference. Do not use a generated placeholder.');
      return;
    }
    if (paymentMode === 'Cash on Site') {
      const cashLimit = settings.paymentTerms?.cashOnSiteMaxLimit ?? 20000;
      if (Math.round(effectiveAmount * 100) > Math.round(cashLimit * 100)) {
        setPaymentError(`Cash on Site collection is limited to ${formatINR(cashLimit)} per job. Enter a smaller amount or use another payment method.`);
        return;
      }
    }
    processingRef.current = true;
    setIsProcessing(true);
    try {
      const newReceipt = await recordPayment({
        bookingId: invoice.bookingId || booking?.id,
        bookingNumber: booking?.bookingNumber,
        invoiceId: invoice.id,
        idempotencyKey,
        invoiceNumber: invoice.invoiceNumber,
        quotationId: invoice.quotationId || quotation?.id,
        customerName,
        customerPhone,
        customerEmail,
        amount: Number(effectiveAmount),
        paymentPlan,
        paymentMode,
        status: 'Paid',
        transactionRef: transactionRef.trim(),
        bankName: paymentMode === 'Cash on Site' ? 'Cash on Site' : bankName,
        date: new Date().toISOString().split('T')[0],
        notes: paymentNotes || `${paymentPlan} of ${formatINR(effectiveAmount)} received via ${paymentMode}`,
        recordedBy: currentUser ? `${currentUser.name} (${currentUser.role})` : 'Admin',
        totalBillAmount: totalAmount,
        balanceRemaining: Math.max(0, balanceDue - Number(effectiveAmount)),
      });
      closePaymentModal();
      setActiveReceipt(newReceipt);
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : 'Payment could not be recorded.');
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
    }
  };

  return (
    <div className="kk-modal-backdrop kk-payment-backdrop fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-modal-title"
        className="kk-modal-dialog kk-payment-dialog bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-4 animate-in fade-in zoom-in-95 duration-200 max-h-[92vh] flex flex-col"
      >
        {/* Header */}
        <div className="kk-modal-header kk-payment-header bg-slate-900 text-white p-5 sm:p-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-600 rounded-xl">
              <CreditCard className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950 px-2 py-0.5 rounded border border-emerald-800 uppercase font-bold">
                  Payment Processing
                </span>
                <span className="text-xs text-slate-400 font-mono">
                  {booking?.bookingNumber || invoice?.invoiceNumber || quotation?.quotationNumber || 'Order Checkout'}
                </span>
              </div>
              <h3 id="payment-modal-title" className="text-lg font-black text-white mt-0.5">
                Complete Payment & Receive Instant Receipt
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={closePaymentModal}
            disabled={isProcessing}
            aria-label="Close payment"
            className="text-slate-400 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed p-1.5 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Form Container */}
        <form onSubmit={handlePaySubmit} className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs text-slate-700 flex-1">
          {/* Order Summary Strip */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Order Reference</span>
              <div className="text-sm font-bold text-slate-900">
                {invoice?.invoiceNumber || booking?.serviceName || quotation?.serviceCategory || 'Fabrication & Engineering'}
              </div>
              <div className="text-slate-500 text-[11px]">
                Client: {customerName || 'Name not provided'} • {customerPhone || 'Phone not provided'}
              </div>
            </div>
            <div className="flex items-center gap-4 text-right">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Value</span>
                <span className="text-sm font-mono font-bold text-slate-900">{formatINR(totalAmount)}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Balance Due</span>
                <span className="text-sm font-mono font-bold text-rose-600">{formatINR(balanceDue)}</span>
              </div>
            </div>
          </div>

          {/* Payment Plan: Advance vs Full */}
          <div>
            <label className="font-bold text-slate-900 block mb-2">Select Payment Plan:</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isProcessing || suggestedAdvanceAmount <= 0}
                onClick={() => {
                  setPaymentPlan('Advance Payment');
                  setCustomAmount(String(suggestedAdvanceAmount));
                }}
                className={`p-3 rounded-2xl border text-left cursor-pointer transition-all ${
                  paymentPlan === 'Advance Payment'
                    ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-500/20'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">Advance Deposit</span>
                  {paymentPlan === 'Advance Payment' && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                </div>
                <div className="text-blue-700 font-mono font-bold text-base mt-1">
                  {formatINR(suggestedAdvanceAmount)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">{suggestedAdvanceAmount > 0 ? 'Order confirmation & raw material booking' : 'Balance below ₹500; select Full Payment'}</div>
              </button>

              <button
                type="button"
                disabled={isProcessing}
                onClick={() => {
                  setPaymentPlan('Full Payment');
                  setCustomAmount(String(balanceDue));
                }}
                className={`p-3 rounded-2xl border text-left cursor-pointer transition-all ${
                  paymentPlan === 'Full Payment'
                    ? 'border-emerald-600 bg-emerald-50/60 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">Full Settlement (100%)</span>
                  {paymentPlan === 'Full Payment' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                </div>
                <div className="text-emerald-700 font-mono font-bold text-base mt-1">
                  {formatINR(balanceDue)}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Clear entire pending order balance</div>
              </button>
            </div>
          </div>

          {/* Amount Input */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="font-bold text-slate-900">Amount to Remit (₹):</label>
              <span className="text-[11px] text-slate-500">Custom advance amount accepted</span>
            </div>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">₹</span>
              <input
                type="number"
                value={paymentMode === 'Pay Now (Online)' ? String(balanceDue) : customAmount || effectiveAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
                disabled={isProcessing || paymentMode === 'Pay Now (Online)' || paymentPlan === 'Full Payment'}
                min={paymentPlan === 'Full Payment' ? getFullPaymentInputMinimum(balanceDue) : 500}
                max={balanceDue || 5000000}
                className="w-full pl-8 pr-4 py-2.5 rounded-xl border border-slate-300 font-mono font-bold text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none"
                required
              />
            </div>
          </div>

          {/* Payment Mode Selection */}
          <div>
            <label className="font-bold text-slate-900 block mb-2">Select Payment Method:</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'Pay Now (Online)' as PaymentMode, label: 'Cashfree Online', icon: CreditCard, disabled: currentUser?.role !== 'customer' },
                { id: 'UPI' as PaymentMode, label: 'UPI / QR Code', icon: QrCode },
                { id: 'Bank Transfer' as PaymentMode, label: 'NEFT / RTGS', icon: Landmark },
                { id: 'Cash on Site' as PaymentMode, label: 'Cash on Site', icon: Banknote },
              ].map((m) => {
                const Icon = m.icon;
                const isSelected = paymentMode === m.id;
                const isDisabled = Boolean(m.disabled) || (m.id === 'Cash on Site' && !isCashOnSiteAvailable(settings.paymentTerms?.allowCashOnSite, settings.paymentTerms?.cashOnSiteMaxLimit));

                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={isProcessing || isDisabled || Boolean(m.disabled)}
                    onClick={() => !m.disabled && setPaymentMode(m.id)}
                    className={`p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50 text-blue-800 font-bold ring-1 ring-blue-500'
                        : isDisabled
                        ? 'opacity-40 cursor-not-allowed bg-slate-50 border-slate-200 text-slate-400'
                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isSelected ? 'text-blue-600' : 'text-slate-500'}`} />
                    <span className="text-[11px]">{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* DYNAMIC MODE DETAILS */}

          {/* 1. Pay Now (Online Gateway) */}
          {paymentMode === 'Pay Now (Online)' && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-slate-900 font-bold">
                <CreditCard className="w-4 h-4 text-blue-600" />
                <span>Secure Cashfree Hosted Checkout</span>
              </div>
              <p className="text-[11px] text-slate-600">
                You will be redirected to Cashfree to complete payment for the full outstanding invoice balance of <strong>{formatINR(balanceDue)}</strong>. KlickKar confirms payment only after server-side gateway verification.
              </p>
              <div className="flex items-center gap-2 pt-1 text-[11px] text-emerald-700 font-semibold">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Payment status is verified securely by KlickKar's server</span>
              </div>
            </div>
          )}

          {/* 2. UPI / QR Code */}
          {paymentMode === 'UPI' && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-4">
              <div className="flex flex-col sm:flex-row items-start gap-4">
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 sm:max-w-44 shrink-0">
                  <div className="text-xs font-bold text-amber-900">UPI QR unavailable</div>
                  <p className="text-[11px] text-amber-800 mt-1">
                    No verified scannable QR is configured here. Use the UPI ID shown and confirm the beneficiary in your UPI app before paying.
                  </p>
                </div>

                <div className="space-y-2 flex-1">
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">UPI ID:</span>
                    <div className="flex items-center gap-2 mt-0.5">
                      <code className="bg-white px-3 py-1.5 rounded-lg border border-slate-200 font-mono font-bold text-slate-900 text-xs">
                        mitakshinfra@kotak
                      </code>
                      <button
                        type="button"
                        onClick={() => copyToClipboard('mitakshinfra@kotak', 'upi')}
                        disabled={isProcessing}
                        className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
                        title="Copy UPI ID"
                      >
                        {copiedField === 'upi' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Beneficiary Name:</span>
                    <span className="font-bold text-slate-800 text-xs">{settings.legalEntity}</span>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Open GPay, PhonePe, Paytm, or BHIM. Pay <strong>{formatINR(effectiveAmount)}</strong>, then enter the 12-digit UTR reference below.
                  </p>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-900 block mb-1">Enter 12-Digit UPI UTR / Reference Number:</label>
                <input
                  type="text"
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  disabled={isProcessing}
                  placeholder="e.g. 62918402910"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs focus:border-blue-500 outline-none"
                  required
                />
              </div>
            </div>
          )}

          {/* 3. NEFT / RTGS / Bank Transfer */}
          {paymentMode === 'Bank Transfer' && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-4">
              <div className="flex items-center justify-between text-slate-900 font-bold">
                <div className="flex items-center gap-1.5">
                  <Landmark className="w-4 h-4 text-blue-600" />
                  <span>Kotak Mahindra Bank Transfer Details</span>
                </div>
                <span className="text-[10px] text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded font-mono">
                  Verified Corporate Current A/C
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white p-3.5 rounded-xl border border-slate-200 text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 block">Account Holder</span>
                  <span className="font-bold text-slate-900">{settings.bankAccount.accountHolder}</span>
                </div>

                <div>
                  <span className="text-[10px] text-slate-400 block">Bank & Branch</span>
                  <span className="font-bold text-slate-900">{settings.bankAccount.bankName} • {settings.bankAccount.branch}</span>
                </div>

                <div className="flex items-center justify-between bg-slate-50 p-2 rounded-lg">
                  <div>
                    <span className="text-[10px] text-slate-400 block">A/C Number</span>
                    <span className="font-mono font-black text-blue-700 text-sm">{settings.bankAccount.accountNumber}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(settings.bankAccount.accountNumber, 'ac')}
                            disabled={isProcessing}
                    className="p-1 rounded text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    {copiedField === 'ac' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>

                <div className="flex items-center justify-between bg-slate-50 p-2 rounded-lg">
                  <div>
                    <span className="text-[10px] text-slate-400 block">IFSC Code</span>
                    <span className="font-mono font-black text-amber-700 text-sm">{settings.bankAccount.ifsc}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(settings.bankAccount.ifsc, 'ifsc')}
                            disabled={isProcessing}
                    className="p-1 rounded text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    {copiedField === 'ifsc' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-900 block mb-1">Bank UTR / Transaction No:</label>
                  <input
                    type="text"
                    value={transactionRef}
                    onChange={(e) => setTransactionRef(e.target.value)}
                    disabled={isProcessing}
                    placeholder="e.g. KKBKH2629410182"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono text-xs focus:border-blue-500 outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-900 block mb-1">Remitting Bank Name:</label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    disabled={isProcessing}
                    placeholder="e.g. HDFC Bank, SBI, ICICI"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:border-blue-500 outline-none"
                    required
                  />
                </div>
              </div>
            </div>
          )}

          {/* 4. Cash on Site */}
          {paymentMode === 'Cash on Site' && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-amber-900 font-bold">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Cash on Site Terms & Maximum Limit</span>
              </div>
              <p className="text-[11px] text-amber-800 leading-relaxed">
                As per KlickKar company policy, cash collection is permitted up to <strong>{formatINR(settings.paymentTerms?.cashOnSiteMaxLimit ?? 20000)}</strong> per job. Cash must be handed over strictly to the designated certified KlickKar technician against an immediate SMS / portal acknowledgment.
              </p>
              <div className="text-[11px] text-amber-900 font-mono">
                Order advance: {formatINR(effectiveAmount)} will be collected on site visit.
              </div>
            </div>
          )}

          {/* Customer Confirmation */}
          <div className="border-t border-slate-200 pt-3 space-y-2">
            <span className="font-bold text-slate-900 block">Receipt Recipient Details:</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <span className="text-[10px] text-slate-400 block">Name</span>
                <span className="font-semibold text-slate-800">{customerName || 'Not provided'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Phone</span>
                <span className="font-semibold text-slate-800">{customerPhone || 'Not provided'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Email</span>
                <span className="font-mono text-slate-800 truncate block">{customerEmail || 'Not provided'}</span>
              </div>
            </div>
          </div>

          {/* Optional notes */}
          <div>
            <label className="font-bold text-slate-900 block mb-1">Optional Notes / Remarks:</label>
            <input
              type="text"
              value={paymentNotes}
              onChange={(e) => setPaymentNotes(e.target.value)}
              disabled={isProcessing}
              placeholder="e.g. 40% Advance for automatic sliding gate motor"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:border-blue-500 outline-none"
            />
          </div>

          {/* Submit Button */}
          {paymentError && <p role="alert" className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">{paymentError}</p>}
          {(!invoice || (currentUser?.role !== 'admin' && paymentMode !== 'Pay Now (Online)')) && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
              {!invoice ? 'An official invoice is required before payment can be started.' : 'Offline UPI/bank payments are confirmed by KlickKar admin after checking the received funds and transaction reference.'}
            </p>
          )}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isProcessing || !invoice || !Number.isFinite(effectiveAmount) || effectiveAmount <= 0 || effectiveAmount > balanceDue
                || (paymentMode === 'Pay Now (Online)' ? currentUser?.role !== 'customer' : currentUser?.role !== 'admin')}
              className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold py-3.5 px-6 rounded-2xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer text-sm"
            >
              {isProcessing ? (
                <span>{paymentMode === 'Pay Now (Online)' ? 'Connecting to Cashfree...' : 'Saving Confirmed Payment...'}</span>
              ) : paymentMode === 'Pay Now (Online)' ? (
                <>
                  <CreditCard className="w-5 h-5 text-white" />
                  <span>Continue to Cashfree • {formatINR(effectiveAmount)}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-5 h-5 text-white" />
                  <span>Record Confirmed Payment of {formatINR(effectiveAmount)} & View Receipt</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
