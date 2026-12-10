import React, { useMemo, useState } from 'react';
import { Calendar, Check, Clock, X } from 'lucide-react';
import { getTodayIsoDate } from '../lib/previewSeed';
import { formatWaitDuration, recommendTimeSlots } from '../lib/queueEngine';
import { VALIDATION_LIMITS } from '../lib/validation';
import type { Appointment, BoardTicket, Department } from '../types';

interface AppointmentsViewProps {
  departments: Department[];
  tickets: BoardTicket[];
  appointments: Appointment[];
  onBookAppointment: (params: {
    department: Department;
    dateStr: string;
    slotLabel: string;
    patientName: string;
    patientPhone: string;
    reason: string;
  }) => Promise<void>;
  onCheckInAppointment: (apt: Appointment) => Promise<void>;
  onCancelAppointment: (appointmentId: string) => Promise<void>;
}

const LOAD_COLOR: Record<'optimal' | 'moderate' | 'peak', string> = {
  optimal: 'text-[#16A34A]',
  moderate: 'text-[#D97706]',
  peak: 'text-[#DC2626]',
};

const LOAD_LABEL: Record<'optimal' | 'moderate' | 'peak', string> = {
  optimal: 'Low Wait',
  moderate: 'Moderate',
  peak: 'Peak Load',
};

export const AppointmentsView: React.FC<AppointmentsViewProps> = ({
  departments,
  tickets,
  appointments,
  onBookAppointment,
  onCheckInAppointment,
  onCancelAppointment,
}) => {
  const [departmentId, setDepartmentId] = useState<string>(
    departments[0]?.id || 'dept_general'
  );
  const [dateStr, setDateStr] = useState<string>(getTodayIsoDate());
  const [selectedSlot, setSelectedSlot] = useState<string>('02:00 PM');
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const selectedDept = useMemo(
    () => departments.find((d) => d.id === departmentId) || departments[0],
    [departments, departmentId]
  );

  const activeTickets = useMemo(
    () => tickets.filter((t) => t.status !== 'completed' && t.status !== 'cancelled'),
    [tickets]
  );

  const slots = useMemo(() => {
    if (!selectedDept) return [];
    return recommendTimeSlots(selectedDept, dateStr, appointments, activeTickets);
  }, [selectedDept, dateStr, appointments, activeTickets]);

  const optimalSlot = useMemo(
    () => slots.find((s) => s.loadLevel === 'optimal') || slots[0],
    [slots]
  );

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedDept) {
      setErrorMsg('Please select a hospital department.');
      return;
    }
    if (!patientName.trim() || !patientPhone.trim() || !reason.trim()) {
      setErrorMsg('Please enter patient name, phone number, and visit reason.');
      return;
    }

    setSubmitting(true);
    try {
      await onBookAppointment({
        department: selectedDept,
        dateStr,
        slotLabel: selectedSlot,
        patientName: patientName.trim(),
        patientPhone: patientPhone.trim(),
        reason: reason.trim(),
      });
      setSuccessMsg(
        `Appointment confirmed for ${selectedDept.name} on ${dateStr} at ${selectedSlot}.`
      );
      setPatientName('');
      setPatientPhone('');
      setReason('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to schedule appointment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#0F766E]">
          Congestion-Aware Time-Slot Balancing
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-[#0F172A] text-balance">
          Smart Appointment Scheduler
        </h1>
        <p className="text-sm text-[#475569] max-w-2xl">
          Smooth out morning overcrowding by guiding patients toward low-congestion windows with guaranteed priority check-in upon arrival.
        </p>
      </div>

      {/* 2-Column Split: Slot Load Matrix + Booking Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Department & Slot Matrix */}
        <section className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#0F172A]">
                Select Balanced Time Window
              </h2>
              {optimalSlot && (
                <p className="text-xs text-[#0F766E]">
                  Recommended lowest-wait window: {optimalSlot.slotLabel} (est.{' '}
                  {formatWaitDuration(optimalSlot.predictedWaitMins)})
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Calendar className="w-4 h-4 text-[#64748B]" />
              <input
                type="date"
                aria-label="Appointment date"
                value={dateStr}
                min={getTodayIsoDate()}
                onChange={(e) => setDateStr(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
              />
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg overflow-x-auto">
            {departments.map((dept) => (
              <button
                key={dept.id}
                type="button"
                onClick={() => setDepartmentId(dept.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  departmentId === dept.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {dept.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {slots.map((slot) => {
              const isSelected = selectedSlot === slot.slotLabel;
              const isFull = slot.bookedCount >= slot.capacity;

              return (
                <button
                  key={slot.slotLabel}
                  type="button"
                  disabled={isFull}
                  onClick={() => setSelectedSlot(slot.slotLabel)}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-45 ${
                    isSelected
                      ? 'border-[#0F766E] bg-[#F0FDFA]'
                      : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold font-mono-tabular text-[#0F172A]">
                      {slot.slotLabel}
                    </span>
                    <span className={`text-[11px] font-medium ${LOAD_COLOR[slot.loadLevel]}`}>
                      {isFull ? 'Full' : LOAD_LABEL[slot.loadLevel]}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[#64748B] tabular-nums">
                    Est. {formatWaitDuration(slot.predictedWaitMins)} · {slot.bookedCount}/
                    {slot.capacity}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Booking Form */}
        <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col justify-between">
          <form onSubmit={handleBook} className="space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#0F172A]">
                Confirm Appointment Slot
              </h2>
              <p className="text-xs text-[#64748B] tabular-nums">
                {selectedDept?.name} · {dateStr} · {selectedSlot}
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="apt-name" className="text-xs font-medium text-[#334155] block">
                Patient Full Name
              </label>
              <input
                id="apt-name"
                type="text"
                required
                maxLength={VALIDATION_LIMITS.PATIENT_NAME_MAX}
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="e.g. Claire Sterling"
                className="w-full px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="apt-phone" className="text-xs font-medium text-[#334155] block">
                Contact Phone
              </label>
              <input
                id="apt-phone"
                type="tel"
                required
                maxLength={VALIDATION_LIMITS.PATIENT_PHONE_MAX}
                value={patientPhone}
                onChange={(e) => setPatientPhone(e.target.value)}
                placeholder="(555) 603-7741"
                className="w-full px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="apt-reason" className="text-xs font-medium text-[#334155] block">
                Consultation Reason
              </label>
              <textarea
                id="apt-reason"
                rows={3}
                required
                maxLength={VALIDATION_LIMITS.REASON_MAX}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Follow-up consultation, lab review, or specialist evaluation..."
                className="w-full px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
              />
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-[#DC2626]">
                {errorMsg}
              </p>
            )}
            {successMsg && (
              <p className="text-xs font-medium text-[#16A34A] flex items-center gap-1.5">
                <Check className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !selectedDept || selectedDept.status === 'closed'}
              className="w-full py-2.5 px-4 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Scheduling...' : 'Reserve Priority Slot'}
            </button>
          </form>
        </section>
      </div>

      {/* Scheduled Appointments Table */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-[#0F172A]">
            Scheduled Appointments
          </h2>
          <span className="text-xs text-[#64748B] tabular-nums">
            {appointments.length} record{appointments.length === 1 ? '' : 's'}
          </span>
        </div>

        {appointments.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-medium text-[#0F172A]">
              No appointments reserved yet
            </p>
            <p className="text-xs text-[#64748B]">
              Pick a low-wait window above to schedule your hospital visit and skip walk-in congestion.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-5">Patient</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Date &amp; Window</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-sm">
                {appointments.map((apt) => (
                  <tr key={apt.id} className="h-12 hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-2.5 px-5 font-medium text-[#0F172A]">
                      {apt.patientName}
                    </td>
                    <td className="py-2.5 px-4 text-[#334155]">{apt.departmentName}</td>
                    <td className="py-2.5 px-4 font-mono-tabular text-xs text-[#475569]">
                      {apt.dateStr} · {apt.slotLabel}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#64748B] max-w-xs truncate">
                      {apt.reason}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium">
                      {apt.status === 'confirmed' && (
                        <span className="text-[#0F766E]">Confirmed</span>
                      )}
                      {apt.status === 'checked_in' && (
                        <span className="text-[#16A34A]">Checked In</span>
                      )}
                      {apt.status === 'cancelled' && (
                        <span className="text-[#94A3B8]">Cancelled</span>
                      )}
                    </td>
                    <td className="py-2.5 px-5 text-right">
                      {apt.status === 'confirmed' ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void onCheckInAppointment(apt)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            Check In
                          </button>
                          <button
                            type="button"
                            onClick={() => void onCancelAppointment(apt.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#DC2626] border border-[#FECACA] hover:bg-[#FEF2F2] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-[#94A3B8]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
