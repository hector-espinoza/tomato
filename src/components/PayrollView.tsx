import React, { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, Download, Pencil, Plus, Trash2, UserPlus } from 'lucide-react';
import { getPayFrequencyLabel, tr } from '../i18n';
import {
  type AppLanguage,
  type Employee,
  type PayFrequency,
  type PayrollEntry,
  type PayrollStatus,
} from '../types';
import { formatDate, formatMonthLabel, formatMXN as rawFormatMXN, matchesMonth, todayISO } from '../utils/format';
import { downloadCSV } from '../utils/export';

interface PayrollViewProps {
  lang: AppLanguage;
  timezone: string;
  hideAmounts: boolean;
  monthKey: string;
  employees: Employee[];
  payroll: PayrollEntry[];
  onSaveEmployee: (
    data: Omit<Employee, 'id' | 'ownerId' | 'createdAt'>,
    existingId?: string
  ) => Promise<boolean>;
  onDeleteEmployee: (id: string) => void;
  onSavePayroll: (
    data: Omit<PayrollEntry, 'id' | 'ownerId' | 'createdAt'>,
    logToCashFlow: boolean
  ) => Promise<boolean>;
  onMarkPaid: (entry: PayrollEntry, logToCashFlow: boolean) => Promise<boolean>;
  onDeletePayroll: (id: string) => void;
}

export const PayrollView: React.FC<PayrollViewProps> = ({
  lang,
  timezone,
  hideAmounts,
  monthKey,
  employees,
  payroll,
  onSaveEmployee,
  onDeleteEmployee,
  onSavePayroll,
  onMarkPaid,
  onDeletePayroll,
}) => {
  const formatMXN = (v: number) => rawFormatMXN(v, hideAmounts);
  const [showEmpModal, setShowEmpModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [empForm, setEmpForm] = useState({
    name: '',
    role: '',
    phone: '',
    payFrequency: 'quincenal' as PayFrequency,
    baseSalary: '',
    startDate: todayISO(timezone),
    active: true,
  });

  const [showPayModal, setShowPayModal] = useState(false);
  const [payForm, setPayForm] = useState({
    employeeId: '',
    employeeName: '',
    payDate: todayISO(timezone),
    periodLabel: '',
    baseAmount: '',
    bonus: '0',
    deductions: '0',
    status: 'paid' as PayrollStatus,
    notes: '',
    logToCashFlow: true,
  });

  const [submitting, setSubmitting] = useState(false);

  const monthPayroll = useMemo(
    () => payroll.filter((p) => matchesMonth(p.payDate, monthKey)),
    [payroll, monthKey]
  );

  const stats = useMemo(() => {
    const activeEmployees = employees.filter((e) => e.active).length;
    const paidThisPeriod = monthPayroll
      .filter((p) => p.status === 'paid')
      .reduce((s, p) => s + p.netAmount, 0);
    const pendingThisPeriod = monthPayroll
      .filter((p) => p.status === 'pending')
      .reduce((s, p) => s + p.netAmount, 0);
    return { activeEmployees, paidThisPeriod, pendingThisPeriod };
  }, [employees, monthPayroll]);

  const openCreateEmp = () => {
    setEditingEmp(null);
    setEmpForm({
      name: '',
      role: '',
      phone: '',
      payFrequency: 'quincenal',
      baseSalary: '',
      startDate: todayISO(timezone),
      active: true,
    });
    setShowEmpModal(true);
  };

  const openEditEmp = (emp: Employee) => {
    setEditingEmp(emp);
    setEmpForm({
      name: emp.name,
      role: emp.role,
      phone: emp.phone || '',
      payFrequency: emp.payFrequency,
      baseSalary: String(emp.baseSalary),
      startDate: emp.startDate,
      active: emp.active,
    });
    setShowEmpModal(true);
  };

  const openCreatePayroll = (emp?: Employee) => {
    const chosen = emp || employees.find((e) => e.active) || employees[0];
    const today = todayISO(timezone);
    setPayForm({
      employeeId: chosen?.id || 'manual',
      employeeName: chosen?.name || '',
      payDate: today,
      periodLabel: chosen
        ? `${getPayFrequencyLabel(chosen.payFrequency, lang)} — ${formatMonthLabel(
            monthKey === 'all' ? today.slice(0, 7) : monthKey,
            lang
          )}`
        : tr(lang, 'Payroll payment', 'Pago de nómina'),
      baseAmount: chosen ? String(chosen.baseSalary) : '',
      bonus: '0',
      deductions: '0',
      status: 'paid',
      notes: '',
      logToCashFlow: true,
    });
    setShowPayModal(true);
  };

  const handleEmpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empForm.name.trim() || !empForm.role.trim()) return;
    setSubmitting(true);
    try {
      const ok = await onSaveEmployee(
        {
          name: empForm.name,
          role: empForm.role,
          phone: empForm.phone,
          payFrequency: empForm.payFrequency,
          baseSalary: Number(empForm.baseSalary) || 0,
          startDate: empForm.startDate,
          active: empForm.active,
        },
        editingEmp?.id
      );
      if (ok) setShowEmpModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payForm.employeeName.trim() || !payForm.periodLabel.trim()) return;
    const baseAmount = Number(payForm.baseAmount) || 0;
    const bonus = Number(payForm.bonus) || 0;
    const deductions = Number(payForm.deductions) || 0;
    const netAmount = Math.max(0, baseAmount + bonus - deductions);
    setSubmitting(true);
    try {
      const ok = await onSavePayroll(
        {
          employeeId: payForm.employeeId || 'manual',
          employeeName: payForm.employeeName,
          payDate: payForm.payDate,
          periodLabel: payForm.periodLabel,
          baseAmount,
          bonus,
          deductions,
          netAmount,
          status: payForm.status,
          notes: payForm.notes,
        },
        payForm.logToCashFlow
      );
      if (ok) setShowPayModal(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = () => {
    downloadCSV(
      `tomato-payroll-${monthKey}.csv`,
      lang === 'es'
        ? ['Fecha', 'Empleado', 'Periodo', 'Base MXN', 'Bonos MXN', 'Descuentos MXN', 'Neto MXN', 'Estado', 'Notas']
        : ['Date', 'Employee', 'Period', 'Base MXN', 'Bonus MXN', 'Deductions MXN', 'Net MXN', 'Status', 'Notes'],
      monthPayroll.map((p) => [
        p.payDate,
        p.employeeName,
        p.periodLabel,
        p.baseAmount,
        p.bonus,
        p.deductions,
        p.netAmount,
        p.status === 'paid' ? tr(lang, 'Paid', 'Pagado') : tr(lang, 'Pending', 'Pendiente'),
        p.notes || '',
      ])
    );
  };

  const computedNet = Math.max(
    0,
    (Number(payForm.baseAmount) || 0) + (Number(payForm.bonus) || 0) - (Number(payForm.deductions) || 0)
  );

  return (
    <>
      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-head"><span>{tr(lang, 'Active staff', 'Equipo activo')}</span></div>
          <div className="kpi-value">{stats.activeEmployees}</div>
          <div className="kpi-sub">
            {employees.length} {tr(lang, 'registered total', 'registrado(s) en total')}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head">
            <span>{tr(lang, 'Paid payroll', 'Nómina pagada')} ({formatMonthLabel(monthKey, lang)})</span>
          </div>
          <div className="kpi-value">{formatMXN(stats.paidThisPeriod)}</div>
          <div className="kpi-sub">{tr(lang, 'Settled in selected period', 'Pagos cubiertos en el periodo')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-head"><span>{tr(lang, 'Pending payroll', 'Nómina pendiente')}</span></div>
          <div className={`kpi-value ${stats.pendingThisPeriod > 0 ? 'warning' : 'positive'}`}>
            {formatMXN(stats.pendingThisPeriod)}
          </div>
          <div className="kpi-sub">{tr(lang, 'Scheduled to pay', 'Programada por liquidar')}</div>
        </div>
      </section>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">{tr(lang, 'Store team', 'Personal de la tienda')}</h2>
            <div className="panel-subtitle">
              {tr(lang, 'Roles, base salaries, and one-click payroll runs', 'Puestos, sueldos base y pago rápido de nómina')}
            </div>
          </div>
          <button className="btn btn-primary btn-sm" onClick={openCreateEmp}>
            <UserPlus size={15} /> {tr(lang, 'New employee', 'Nuevo empleado')}
          </button>
        </div>

        {employees.length === 0 ? (
          <div className="empty-state">
            <h3>{tr(lang, 'No employees registered', 'Sin empleados registrados')}</h3>
            <p>
              {tr(
                lang,
                'Add your store staff to record weekly, biweekly, or monthly pay with bonuses and deductions.',
                'Registra al equipo de tu tienda para calcular pagos semanales, quincenales o mensuales en un clic.'
              )}
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr(lang, 'Name', 'Nombre')}</th>
                  <th>{tr(lang, 'Role', 'Puesto')}</th>
                  <th>{tr(lang, 'Frequency', 'Frecuencia')}</th>
                  <th className="text-right">{tr(lang, 'Base salary', 'Sueldo base')}</th>
                  <th>{tr(lang, 'Start date', 'Ingreso')}</th>
                  <th>{tr(lang, 'Status', 'Estado')}</th>
                  <th className="text-right">{tr(lang, 'Actions', 'Acciones')}</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((emp) => (
                  <tr key={emp.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{emp.name}</div>
                      {emp.phone && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{emp.phone}</div>
                      )}
                    </td>
                    <td>{emp.role}</td>
                    <td>{getPayFrequencyLabel(emp.payFrequency, lang)}</td>
                    <td className="text-right mono" style={{ fontWeight: 600 }}>
                      {formatMXN(emp.baseSalary)}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatDate(emp.startDate, lang)}</td>
                    <td>
                      <span className={`pill ${emp.active ? 'pill-sage' : 'pill-neutral'}`}>
                        {emp.active ? tr(lang, 'Active', 'Activo') : tr(lang, 'Inactive', 'Inactivo')}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="row-actions">
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => openCreatePayroll(emp)}
                        >
                          <Banknote size={14} /> {tr(lang, 'Pay', 'Pagar')}
                        </button>
                        <button
                          className="btn btn-ghost btn-icon"
                          title={tr(lang, 'Edit', 'Editar')}
                          onClick={() => openEditEmp(emp)}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          className="btn btn-danger-ghost btn-icon"
                          title={tr(lang, 'Delete', 'Eliminar')}
                          onClick={() => onDeleteEmployee(emp.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              {tr(lang, 'Payroll history', 'Historial de pagos')} ({formatMonthLabel(monthKey, lang)})
            </h2>
            <div className="panel-subtitle">
              {tr(lang, 'Salaries, bonuses, advances, and deductions', 'Sueldos, bonos, anticipos y descuentos registrados')}
            </div>
          </div>
          <div className="toolbar-group">
            <button className="btn btn-secondary btn-sm" onClick={handleExport}>
              <Download size={15} /> CSV
            </button>
            <button className="btn btn-sage btn-sm" onClick={() => openCreatePayroll()}>
              <Plus size={15} /> {tr(lang, 'Record payment', 'Registrar pago')}
            </button>
          </div>
        </div>

        {monthPayroll.length === 0 ? (
          <div className="empty-state">
            <p>
              {tr(lang, 'No payroll entries in', 'No hay pagos de nómina en')}{' '}
              {formatMonthLabel(monthKey, lang)}.
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{tr(lang, 'Date', 'Fecha')}</th>
                  <th>{tr(lang, 'Employee', 'Empleado')}</th>
                  <th>{tr(lang, 'Period', 'Periodo')}</th>
                  <th className="text-right">{tr(lang, 'Base', 'Base')}</th>
                  <th className="text-right">{tr(lang, 'Bonus / Ded.', 'Bono / Desc.')}</th>
                  <th className="text-right">{tr(lang, 'Net', 'Neto')}</th>
                  <th>{tr(lang, 'Status', 'Estado')}</th>
                  <th className="text-right">{tr(lang, 'Actions', 'Acciones')}</th>
                </tr>
              </thead>
              <tbody>
                {monthPayroll.map((p) => (
                  <tr key={p.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatDate(p.payDate, lang)}</td>
                    <td style={{ fontWeight: 600 }}>{p.employeeName}</td>
                    <td>
                      <div>{p.periodLabel}</div>
                      {p.notes && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>{p.notes}</div>
                      )}
                    </td>
                    <td className="text-right mono">{formatMXN(p.baseAmount)}</td>
                    <td className="text-right mono" style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                      +{formatMXN(p.bonus)} / −{formatMXN(p.deductions)}
                    </td>
                    <td className="text-right mono" style={{ fontWeight: 700 }}>
                      {formatMXN(p.netAmount)}
                    </td>
                    <td>
                      <span className={`pill ${p.status === 'paid' ? 'pill-sage' : 'pill-amber'}`}>
                        {p.status === 'paid' ? tr(lang, 'Paid', 'Pagado') : tr(lang, 'Pending', 'Pendiente')}
                      </span>
                    </td>
                    <td className="text-right">
                      <div className="row-actions">
                        {p.status === 'pending' && (
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => onMarkPaid(p, true)}
                          >
                            <CheckCircle2 size={14} /> {tr(lang, 'Mark paid', 'Marcar pagado')}
                          </button>
                        )}
                        <button
                          className="btn btn-danger-ghost btn-icon"
                          title={tr(lang, 'Delete', 'Eliminar')}
                          onClick={() => onDeletePayroll(p.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showEmpModal && (
        <div className="modal-backdrop" onClick={() => setShowEmpModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>
                {editingEmp
                  ? tr(lang, 'Edit employee', 'Editar empleado')
                  : tr(lang, 'New employee', 'Nuevo empleado')}
              </h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowEmpModal(false)}>
                {tr(lang, 'Close', 'Cerrar')}
              </button>
            </div>
            <form onSubmit={handleEmpSubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  <div className="field full">
                    <label>{tr(lang, 'Full name', 'Nombre completo')}</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={empForm.name}
                      onChange={(e) => setEmpForm((s) => ({ ...s, name: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Role', 'Puesto')}</label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      placeholder={tr(lang, 'e.g. Cashier, Clerk, Manager', 'Ej. Cajero, Vendedor, Encargado')}
                      value={empForm.role}
                      onChange={(e) => setEmpForm((s) => ({ ...s, role: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Phone (optional)', 'Teléfono (opcional)')}</label>
                    <input
                      type="tel"
                      maxLength={30}
                      value={empForm.phone}
                      onChange={(e) => setEmpForm((s) => ({ ...s, phone: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Pay frequency', 'Frecuencia de pago')}</label>
                    <select
                      value={empForm.payFrequency}
                      onChange={(e) =>
                        setEmpForm((s) => ({ ...s, payFrequency: e.target.value as PayFrequency }))
                      }
                    >
                      <option value="semanal">{getPayFrequencyLabel('semanal', lang)}</option>
                      <option value="quincenal">{getPayFrequencyLabel('quincenal', lang)}</option>
                      <option value="mensual">{getPayFrequencyLabel('mensual', lang)}</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Base salary per period (MXN)', 'Sueldo base por periodo (MXN)')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={empForm.baseSalary}
                      onChange={(e) => setEmpForm((s) => ({ ...s, baseSalary: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Start date', 'Fecha de ingreso')}</label>
                    <input
                      type="date"
                      required
                      value={empForm.startDate}
                      onChange={(e) => setEmpForm((s) => ({ ...s, startDate: e.target.value }))}
                    />
                  </div>
                  <div className="field" style={{ justifyContent: 'flex-end' }}>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={empForm.active}
                        onChange={(e) => setEmpForm((s) => ({ ...s, active: e.target.checked }))}
                      />
                      <span>{tr(lang, 'Active employee', 'Empleado activo')}</span>
                    </label>
                  </div>
                </div>
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-secondary" onClick={() => setShowEmpModal(false)}>
                  {tr(lang, 'Cancel', 'Cancelar')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting
                    ? tr(lang, 'Saving…', 'Guardando…')
                    : tr(lang, 'Save employee', 'Guardar empleado')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showPayModal && (
        <div className="modal-backdrop" onClick={() => setShowPayModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>{tr(lang, 'Record payroll payment', 'Registrar pago de nómina')}</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowPayModal(false)}>
                {tr(lang, 'Close', 'Cerrar')}
              </button>
            </div>
            <form onSubmit={handlePaySubmit}>
              <div className="modal-body">
                <div className="form-grid">
                  {employees.length > 0 && (
                    <div className="field full">
                      <label>{tr(lang, 'Select employee', 'Seleccionar empleado')}</label>
                      <select
                        value={payForm.employeeId}
                        onChange={(e) => {
                          const found = employees.find((emp) => emp.id === e.target.value);
                          if (found) {
                            setPayForm((s) => ({
                              ...s,
                              employeeId: found.id,
                              employeeName: found.name,
                              baseAmount: String(found.baseSalary),
                            }));
                          }
                        }}
                      >
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} — {emp.role}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="field">
                    <label>{tr(lang, 'Name', 'Nombre')}</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={payForm.employeeName}
                      onChange={(e) => setPayForm((s) => ({ ...s, employeeName: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Pay date', 'Fecha de pago')}</label>
                    <input
                      type="date"
                      required
                      value={payForm.payDate}
                      onChange={(e) => setPayForm((s) => ({ ...s, payDate: e.target.value }))}
                    />
                  </div>
                  <div className="field full">
                    <label>{tr(lang, 'Period', 'Periodo')}</label>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      placeholder={tr(lang, 'e.g. 2nd Biweekly Dec 2026', 'Ej. 2a Quincena Diciembre 2026')}
                      value={payForm.periodLabel}
                      onChange={(e) => setPayForm((s) => ({ ...s, periodLabel: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Base salary (MXN)', 'Sueldo base (MXN)')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={payForm.baseAmount}
                      onChange={(e) => setPayForm((s) => ({ ...s, baseAmount: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Bonuses / Commissions (MXN)', 'Bonos / Comisiones (MXN)')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={payForm.bonus}
                      onChange={(e) => setPayForm((s) => ({ ...s, bonus: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Deductions / Advances (MXN)', 'Descuentos / Anticipos (MXN)')}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={payForm.deductions}
                      onChange={(e) => setPayForm((s) => ({ ...s, deductions: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label>{tr(lang, 'Status', 'Estado')}</label>
                    <select
                      value={payForm.status}
                      onChange={(e) =>
                        setPayForm((s) => ({ ...s, status: e.target.value as PayrollStatus }))
                      }
                    >
                      <option value="paid">{tr(lang, 'Paid', 'Pagado')}</option>
                      <option value="pending">{tr(lang, 'Pending', 'Pendiente')}</option>
                    </select>
                  </div>
                  <div className="field full">
                    <label>{tr(lang, 'Notes (optional)', 'Notas (opcional)')}</label>
                    <input
                      type="text"
                      maxLength={200}
                      value={payForm.notes}
                      onChange={(e) => setPayForm((s) => ({ ...s, notes: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="toolbar subtle-box">
                  <strong>{tr(lang, 'Net pay:', 'Neto a pagar:')}</strong>
                  <span className="mono" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--tomato)' }}>
                    {formatMXN(computedNet)}
                  </span>
                </div>

                {payForm.status === 'paid' && (
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={payForm.logToCashFlow}
                      onChange={(e) => setPayForm((s) => ({ ...s, logToCashFlow: e.target.checked }))}
                    />
                    <span>
                      {tr(
                        lang,
                        'Automatically log as a Payroll expense in Cash Flow',
                        'Registrar automáticamente como egreso de Nómina en Flujo de Caja'
                      )}
                    </span>
                  </label>
                )}
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-secondary" onClick={() => setShowPayModal(false)}>
                  {tr(lang, 'Cancel', 'Cancelar')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting
                    ? tr(lang, 'Saving…', 'Guardando…')
                    : tr(lang, 'Save payment', 'Guardar pago')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
