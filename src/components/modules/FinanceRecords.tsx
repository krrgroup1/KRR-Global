import React, { useEffect, useState } from 'react';
import { useEngine } from '../../context/EngineContext.tsx';
import { useTenant } from '../../context/TenantContext.tsx';
import { apiClient } from '../../services/api/apiClient.ts';
import { DollarSign, CheckCircle2 } from 'lucide-react';
import { StudentInvoice } from '../../types/index.ts';
import { ModuleDisabledState } from '../common/ModuleDisabledState.tsx';

export const FinanceRecords: React.FC = () => {
  const { currentSchool, currentConfig, formatSchoolMoney } = useTenant();
  const { invoices, students, refreshData } = useEngine();

  if (currentConfig.modules.finance === false) {
    return <ModuleDisabledState moduleId="finance" />;
  }

  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [selectedChannel, setSelectedChannel] = useState<string>('momo');
  const [paymentSuccess, setPaymentSuccess] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get('/payment-methods?enabledOnly=true')
      .then((res) => {
        const rows = res.paymentMethods || [];
        setPaymentMethods(rows);
        if (rows.length > 0) {
          setSelectedChannel(rows[0].code);
        }
      })
      .catch(() => {});
  }, []);

  const handleRecordGatewayPayment = async (inv: StudentInvoice) => {
    try {
      const ref = `${selectedChannel.toUpperCase()}-${Date.now().toString().slice(-6)}`;
      await apiClient.post('/finance/payments', {
        invoiceId: inv.id,
        amount: inv.balanceAmount,
        paymentMethod: selectedChannel,
        referenceCode: ref,
        notes: `Recorded via ${selectedChannel.toUpperCase()} channel`,
      });

      inv.paidAmount += inv.balanceAmount;
      inv.balanceAmount = 0;
      inv.status = 'paid';

      setPaymentSuccess(
        `Payment of ${inv.currency} ${inv.totalAmount} recorded via ${selectedChannel.toUpperCase()}! Reference: ${ref}`
      );
      refreshData();
    } catch (e: any) {
      setPaymentSuccess(`Payment notice: ${e.message}`);
    }
  };

  const totalBilled = invoices.reduce((acc, i) => acc + i.totalAmount, 0);
  const totalCollected = invoices.reduce((acc, i) => acc + i.paidAmount, 0);
  const totalOutstanding = invoices.reduce((acc, i) => acc + i.balanceAmount, 0);

  return (
    <div className="space-y-6 p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-blue-600 mb-1">
            <DollarSign className="w-4 h-4" />
            <span>Financial Management Module</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Fee Invoicing & Payments</h2>
          <p className="text-xs text-slate-500">
            Tuition schedules, itemized billing, and active MoMo/OM channel processing for {currentSchool.name}.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 font-semibold">Active Channel:</span>
          <select
            value={selectedChannel}
            onChange={(e) => setSelectedChannel(e.target.value)}
            className="text-xs bg-white text-slate-800 px-3 py-1.5 rounded-lg border border-slate-300 font-semibold"
          >
            {paymentMethods.length > 0 ? (
              paymentMethods.map((pm) => (
                <option key={pm.id} value={pm.code}>
                  {pm.name}
                </option>
              ))
            ) : (
              <>
                <option value="momo">MTN Mobile Money (MoMo)</option>
                <option value="om">Orange Money (OM)</option>
              </>
            )}
          </select>
        </div>
      </div>

      {/* Aggregate Financial Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Tuition Billed</span>
          <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">{formatSchoolMoney(totalBilled)}</div>
          <span className="text-[10px] text-slate-500">{invoices.length} Invoices Issued</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Collected</span>
          <div className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">{formatSchoolMoney(totalCollected)}</div>
          <span className="text-[10px] text-emerald-700 font-medium">Reconciled in accounts</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-slate-400 block">Outstanding Balance</span>
          <div className="text-2xl font-black text-amber-600 mt-1 tabular-nums">{formatSchoolMoney(totalOutstanding)}</div>
          <span className="text-[10px] text-amber-700 font-medium">Pending parent clearance</span>
        </div>
      </div>

      {paymentSuccess && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{paymentSuccess}</span>
        </div>
      )}

      {/* Invoice Directory & Action Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
            Issued Student Invoices
          </h3>
          <span className="text-xs text-slate-500">Tenant-isolated billing records</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-700 border-b border-slate-200 font-bold">
              <tr>
                <th className="py-3 px-4">Invoice #</th>
                <th className="py-3 px-4">Student</th>
                <th className="py-3 px-4">Fee Breakdown</th>
                <th className="py-3 px-4">Total Amount</th>
                <th className="py-3 px-4">Paid</th>
                <th className="py-3 px-4">Balance</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => {
                const invStudent = students.find((s) => s.id === inv.studentId);
                return (
                  <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-blue-700">
                      {inv.invoiceNumber}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">
                        {invStudent ? `${invStudent.firstName} ${invStudent.lastName}` : inv.studentId}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {invStudent?.admissionNumber}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {inv.items.map((it) => it.name).join(', ')}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900 font-mono">
                      {inv.currency} {inv.totalAmount.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-mono text-emerald-700">
                      {inv.currency} {inv.paidAmount.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-amber-700">
                      {inv.currency} {inv.balanceAmount.toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                          inv.status === 'paid'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : inv.status === 'partially_paid'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {inv.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {inv.balanceAmount > 0 ? (
                        <button
                          type="button"
                          onClick={() => handleRecordGatewayPayment(inv)}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded transition-colors"
                        >
                          Record Payment
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400 font-medium">Settled</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
