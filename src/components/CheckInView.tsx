import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import {
  PRIORITY_LABEL,
  SYMPTOM_ROUTING_RULES,
  computeDepartmentWaitMins,
  formatWaitDuration,
} from '../lib/queueEngine';
import { VALIDATION_LIMITS } from '../lib/validation';
import type { Appointment, BoardTicket, Department, PriorityTier, VisitType } from '../types';

interface CheckInViewProps {
  departments: Department[];
  tickets: BoardTicket[];
  myAppointments: Appointment[];
  onSubmitCheckIn: (data: {
    department: Department;
    patientName: string;
    patientPhone: string;
    visitType: VisitType;
    priorityTier: PriorityTier;
    symptomCategory: string;
    triageNotes: string;
    appointmentSlot: string;
    appointmentIdToCheckIn?: string;
  }) => Promise<{ ticketId: string; ticketCode: string }>;
  onViewQueueBoard: () => void;
}

export const CheckInView: React.FC<CheckInViewProps> = ({
  departments,
  tickets,
  myAppointments,
  onSubmitCheckIn,
  onViewQueueBoard,
}) => {
  const [selectedRuleIdx, setSelectedRuleIdx] = useState<number>(4);
  const [departmentId, setDepartmentId] = useState<string>(
    departments[0]?.id || 'dept_general'
  );
  const [priorityTier, setPriorityTier] = useState<PriorityTier>('standard');
  const [visitType, setVisitType] = useState<VisitType>('walk_in');
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [triageNotes, setTriageNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [issuedPass, setIssuedPass] = useState<{
    ticketCode: string;
    departmentName: string;
    priorityLabel: string;
    estimatedWait: string;
    patientName: string;
  } | null>(null);

  const activeTickets = useMemo(
    () => tickets.filter((t) => t.status !== 'completed' && t.status !== 'cancelled'),
    [tickets]
  );

  const confirmedAppointments = useMemo(
    () => myAppointments.filter((a) => a.status === 'confirmed'),
    [myAppointments]
  );

  const selectedRule = SYMPTOM_ROUTING_RULES[selectedRuleIdx] || SYMPTOM_ROUTING_RULES[4];

  const handleSymptomChange = (idx: number) => {
    setSelectedRuleIdx(idx);
    const rule = SYMPTOM_ROUTING_RULES[idx];
    if (rule) {
      const targetExists = departments.some((d) => d.id === rule.departmentId);
      if (targetExists) {
        setDepartmentId(rule.departmentId);
      }
      setPriorityTier(rule.priorityTier);
      setVisitType(rule.visitType);
    }
  };

  const selectedDept = useMemo(
    () => departments.find((d) => d.id === departmentId) || departments[0],
    [departments, departmentId]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedDept) {
      setFormError('No clinical department is currently available.');
      return;
    }
    if (!patientName.trim()) {
      setFormError('Please enter the patient full name for confidential intake.');
      return;
    }
    if (!patientPhone.trim()) {
      setFormError('Please enter a contact phone number for SMS room call alerts.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onSubmitCheckIn({
        department: selectedDept,
        patientName: patientName.trim(),
        patientPhone: patientPhone.trim(),
        visitType,
        priorityTier,
        symptomCategory: selectedRule.symptom,
        triageNotes: triageNotes.trim(),
        appointmentSlot: 'Walk-in',
      });

      const waitMins = computeDepartmentWaitMins(selectedDept, activeTickets);
      setIssuedPass({
        ticketCode: result.ticketCode,
        departmentName: selectedDept.name,
        priorityLabel: PRIORITY_LABEL[priorityTier],
        estimatedWait: formatWaitDuration(waitMins),
        patientName: patientName.trim(),
      });
      setPatientName('');
      setPatientPhone('');
      setTriageNotes('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to issue ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAppointmentCheckIn = async (apt: Appointment) => {
    const dept = departments.find((d) => d.id === apt.departmentId);
    if (!dept) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const result = await onSubmitCheckIn({
        department: dept,
        patientName: apt.patientName,
        patientPhone: apt.patientPhone,
        visitType: 'scheduled',
        priorityTier: 'appointment',
        symptomCategory: apt.reason,
        triageNotes: `Scheduled appointment check-in (${apt.slotLabel})`,
        appointmentSlot: apt.slotLabel,
        appointmentIdToCheckIn: apt.id,
      });
      const waitMins = computeDepartmentWaitMins(dept, activeTickets);
      setIssuedPass({
        ticketCode: result.ticketCode,
        departmentName: dept.name,
        priorityLabel: PRIORITY_LABEL.appointment,
        estimatedWait: formatWaitDuration(waitMins),
        patientName: apt.patientName,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to check in appointment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#0F766E]">
          Automated Triage &amp; Digital Token Intake
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-[#0F172A] text-balance">
          Patient Self Check-In Kiosk
        </h1>
        <p className="text-sm text-[#475569] max-w-2xl">
          Replace paper clipboards with instant clinical routing. Patient names and contact details are kept strictly private and never shown on lobby boards.
        </p>
      </div>

      {/* Confirmed Appointments Quick Check-in */}
      {confirmedAppointments.length > 0 && (
        <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Express Check-In for Scheduled Appointments
              </h2>
              <p className="text-xs text-[#64748B]">
                On-time appointments receive priority queue placement ahead of general walk-ins.
              </p>
            </div>
          </div>
          <div className="divide-y divide-[#F1F5F9]">
            {confirmedAppointments.map((apt) => (
              <div
                key={apt.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="text-sm font-medium text-[#0F172A]">
                    {apt.patientName} · {apt.departmentName}
                  </div>
                  <div className="text-xs text-[#64748B] tabular-nums">
                    {apt.dateStr} at {apt.slotLabel} · {apt.reason}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleAppointmentCheckIn(apt)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  Check In Appointment
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2-Column Split: Intake Form + Live Department Load */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Check-In Form or Issued Digital Pass */}
        <section className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col justify-between">
          {issuedPass ? (
            <div className="space-y-6 my-auto py-4">
              <div className="flex items-center gap-3 text-[#16A34A]">
                <CheckCircle2 className="w-6 h-6 shrink-0" />
                <div>
                  <h2 className="text-lg font-semibold text-[#0F172A]">
                    Queue Ticket Issued
                  </h2>
                  <p className="text-xs text-[#475569]">
                    Private intake saved for {issuedPass.patientName}. Watch the waiting room board for your token.
                  </p>
                </div>
              </div>

              <div className="border border-[#E2E8F0] rounded-xl p-6 bg-[#F8FAFC] flex flex-col sm:flex-row items-center justify-between gap-6">
                <div className="space-y-2">
                  <span className="text-xs text-[#64748B] block">Your Anonymized Token</span>
                  <div className="text-4xl font-semibold font-mono-tabular text-[#0F172A]">
                    {issuedPass.ticketCode}
                  </div>
                  <div className="text-xs text-[#475569] space-x-2">
                    <span>{issuedPass.departmentName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{issuedPass.priorityLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#0F766E]">
                      Est. {issuedPass.estimatedWait}
                    </span>
                  </div>
                </div>

                {/* Clean deterministic SVG ticket barcode/matrix */}
                <svg
                  width="88"
                  height="88"
                  viewBox="0 0 88 88"
                  aria-label="Digital queue token verification code"
                  className="shrink-0 bg-white p-2 border border-[#E2E8F0] rounded-lg"
                >
                  <rect x="4" y="4" width="22" height="22" fill="none" stroke="#0F172A" strokeWidth="4" />
                  <rect x="10" y="10" width="10" height="10" fill="#0F172A" />
                  <rect x="62" y="4" width="22" height="22" fill="none" stroke="#0F172A" strokeWidth="4" />
                  <rect x="68" y="10" width="10" height="10" fill="#0F172A" />
                  <rect x="4" y="62" width="22" height="22" fill="none" stroke="#0F172A" strokeWidth="4" />
                  <rect x="10" y="68" width="10" height="10" fill="#0F172A" />
                  <rect x="34" y="8" width="8" height="8" fill="#0F766E" />
                  <rect x="46" y="16" width="8" height="8" fill="#0F172A" />
                  <rect x="34" y="34" width="20" height="20" fill="#0F766E" />
                  <rect x="12" y="38" width="14" height="8" fill="#0F172A" />
                  <rect x="62" y="38" width="18" height="10" fill="#0F172A" />
                  <rect x="38" y="64" width="14" height="14" fill="#0F172A" />
                  <rect x="62" y="62" width="18" height="18" fill="#0F766E" />
                </svg>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onViewQueueBoard}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer"
                >
                  Track on Live Board
                </button>
                <button
                  type="button"
                  onClick={() => setIssuedPass(null)}
                  className="px-4 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-lg transition-colors cursor-pointer"
                >
                  Check In Another Patient
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold text-[#0F172A]">
                  Walk-In &amp; Clinical Triage Registration
                </h2>
                <p className="text-xs text-[#64748B]">
                  Select primary symptoms to automatically assign priority and route to the fastest available wing.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="checkin-name" className="text-xs font-medium text-[#334155] block">
                    Patient Full Name
                  </label>
                  <input
                    id="checkin-name"
                    type="text"
                    required
                    maxLength={VALIDATION_LIMITS.PATIENT_NAME_MAX}
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    placeholder="e.g. Jordan Patel"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="checkin-phone" className="text-xs font-medium text-[#334155] block">
                    Mobile Phone (Room Alerts)
                  </label>
                  <input
                    id="checkin-phone"
                    type="tel"
                    required
                    maxLength={VALIDATION_LIMITS.PATIENT_PHONE_MAX}
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    placeholder="(555) 234-5678"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="checkin-symptom" className="text-xs font-medium text-[#334155] block">
                  Primary Visit Reason / Symptom Triage
                </label>
                <select
                  id="checkin-symptom"
                  value={selectedRuleIdx}
                  onChange={(e) => handleSymptomChange(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                >
                  {SYMPTOM_ROUTING_RULES.map((rule, idx) => (
                    <option key={rule.symptom} value={idx}>
                      {rule.symptom}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-[#0F766E]">{selectedRule.guidance}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="checkin-dept" className="text-xs font-medium text-[#334155] block">
                    Assigned Department
                  </label>
                  <select
                    id="checkin-dept"
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                  >
                    {departments.map((d) => (
                      <option key={d.id} value={d.id} disabled={d.status === 'closed'}>
                        {d.name} {d.status === 'closed' ? '(Closed)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="checkin-priority" className="text-xs font-medium text-[#334155] block">
                    Triage Priority Level
                  </label>
                  <select
                    id="checkin-priority"
                    value={priorityTier}
                    onChange={(e) => setPriorityTier(e.target.value as PriorityTier)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                  >
                    <option value="standard">Standard Walk-In</option>
                    <option value="appointment">Scheduled Appointment</option>
                    <option value="priority">Clinical Priority (Senior / Pediatric)</option>
                    <option value="emergency">Urgent Triage (Immediate Evaluation)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="checkin-notes" className="text-xs font-medium text-[#334155]">
                    Brief Intake Notes (Optional)
                  </label>
                  <span className="text-xs text-[#64748B] tabular-nums">
                    {triageNotes.length}/{VALIDATION_LIMITS.TRIAGE_NOTES_MAX}
                  </span>
                </div>
                <textarea
                  id="checkin-notes"
                  rows={2}
                  maxLength={VALIDATION_LIMITS.TRIAGE_NOTES_MAX}
                  value={triageNotes}
                  onChange={(e) => setTriageNotes(e.target.value)}
                  placeholder="Allergies, mobility assistance needed, or symptom duration..."
                  className="w-full px-3 py-2 text-sm bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              {formError && (
                <p role="alert" className="text-xs text-[#DC2626] font-medium">
                  {formError}
                </p>
              )}

              <div className="pt-2 flex items-center justify-between gap-4">
                <span className="text-xs text-[#64748B]">
                  Est. wait for {selectedDept?.name || 'selected wing'}:{' '}
                  <strong className="text-[#0F172A] tabular-nums">
                    {selectedDept
                      ? formatWaitDuration(computeDepartmentWaitMins(selectedDept, activeTickets))
                      : '5 min'}
                  </strong>
                </span>
                <button
                  type="submit"
                  disabled={submitting || !selectedDept || selectedDept.status === 'closed'}
                  className="px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Issuing Ticket...' : 'Issue Queue Ticket'}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Right: Real-Time Department Wait Comparison */}
        <aside className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden flex flex-col">
          <div className="p-5 border-b border-[#E2E8F0] space-y-1">
            <h2 className="text-base font-semibold text-[#0F172A]">
              Live Wing Wait Times
            </h2>
            <p className="text-xs text-[#64748B]">
              Real-time queue depth and active room capacity by department.
            </p>
          </div>
          <div className="divide-y divide-[#F1F5F9] flex-1">
            {departments.map((dept) => {
              const deptWaiting = activeTickets.filter(
                (t) => t.departmentId === dept.id && t.status === 'waiting'
              ).length;
              const waitMins = computeDepartmentWaitMins(dept, activeTickets);
              const isSelected = dept.id === departmentId;

              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => setDepartmentId(dept.id)}
                  className={`w-full text-left px-5 py-4 flex items-center justify-between gap-4 transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#F0FDFA]' : 'hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[#0F172A] truncate">
                        {dept.name}
                      </span>
                      <span className="text-xs font-mono-tabular text-[#64748B]">
                        {dept.code}
                      </span>
                    </div>
                    <p className="text-xs text-[#64748B] truncate">
                      {dept.floor} · {dept.activeRooms} rooms · {deptWaiting} waiting
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {dept.status === 'closed' ? (
                      <span className="text-xs font-medium text-[#94A3B8]">Closed</span>
                    ) : (
                      <>
                        <div className="text-sm font-semibold font-mono-tabular text-[#0F172A]">
                          {formatWaitDuration(waitMins)}
                        </div>
                        <span
                          className={`text-xs ${
                            waitMins >= 25
                              ? 'text-[#D97706]'
                              : 'text-[#16A34A]'
                          }`}
                        >
                          {waitMins >= 25 ? 'High Load' : 'Normal Flow'}
                        </span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
};
