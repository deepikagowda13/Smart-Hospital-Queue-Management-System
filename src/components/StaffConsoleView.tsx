import React, { useMemo, useState } from 'react';
import { BellRing, Check, Minus, Plus, ShieldAlert, UserCheck, X } from 'lucide-react';
import {
  PRIORITY_LABEL,
  STATUS_LABEL,
  computeDepartmentWaitMins,
  formatWaitDuration,
  sortTicketsByPriority,
} from '../lib/queueEngine';
import type {
  BoardTicket,
  Department,
  DepartmentStatus,
  PriorityTier,
  PrivateTicket,
  TicketStatus,
} from '../types';

interface StaffConsoleViewProps {
  isAuthorizedStaff: boolean;
  isPreviewMode: boolean;
  departments: Department[];
  boardTickets: BoardTicket[];
  privateTickets: PrivateTicket[];
  onSignIn: () => void;
  onSeedHospital: () => Promise<void>;
  onUpdateTicket: (
    ticketId: string,
    updates: Partial<{
      status: TicketStatus;
      priorityTier: PriorityTier;
      assignedRoom: string;
      estimatedWaitMins: number;
    }>
  ) => Promise<void>;
  onUpdateDepartment: (
    departmentId: string,
    updates: {
      activeRooms?: number;
      avgConsultMins?: number;
      status?: DepartmentStatus;
    }
  ) => Promise<void>;
}

const HOURLY_FLOW = [
  { hour: '08:00', arrivals: 12, served: 11 },
  { hour: '09:00', arrivals: 19, served: 17 },
  { hour: '10:00', arrivals: 24, served: 21 },
  { hour: '11:00', arrivals: 18, served: 20 },
  { hour: '12:00', arrivals: 14, served: 15 },
  { hour: '13:00', arrivals: 16, served: 16 },
  { hour: '14:00', arrivals: 13, served: 14 },
];

export const StaffConsoleView: React.FC<StaffConsoleViewProps> = ({
  isAuthorizedStaff,
  isPreviewMode,
  departments,
  boardTickets,
  privateTickets,
  onSignIn,
  onSeedHospital,
  onUpdateTicket,
  onUpdateDepartment,
}) => {
  const [filterDept, setFilterDept] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'completed'>('active');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const privateMap = useMemo(() => {
    const map = new Map<string, PrivateTicket>();
    privateTickets.forEach((p) => map.set(p.ticketId, p));
    return map;
  }, [privateTickets]);

  const activeTickets = useMemo(
    () => boardTickets.filter((t) => t.status !== 'completed' && t.status !== 'cancelled'),
    [boardTickets]
  );

  const filteredTickets = useMemo(() => {
    const base =
      statusFilter === 'active'
        ? sortTicketsByPriority(activeTickets)
        : boardTickets.filter((t) => t.status === 'completed' || t.status === 'cancelled');

    return base.filter((t) => filterDept === 'all' || t.departmentId === filterDept);
  }, [activeTickets, boardTickets, statusFilter, filterDept]);

  const handleCallNext = async (dept: Department) => {
    const nextTicket = sortTicketsByPriority(
      activeTickets.filter((t) => t.departmentId === dept.id && t.status === 'waiting')
    )[0];
    if (!nextTicket) return;

    const currentlyActiveInDept = activeTickets.filter(
      (t) => t.departmentId === dept.id && (t.status === 'called' || t.status === 'in_service')
    ).length;
    const roomIdx = (currentlyActiveInDept % Math.max(1, dept.activeRooms)) + 1;
    const roomLabel =
      dept.code === 'EMG' ? `Triage Bay ${roomIdx}` : `Exam ${dept.code}-${roomIdx}`;

    setBusyId(dept.id);
    try {
      await onUpdateTicket(nextTicket.id, {
        status: 'called',
        assignedRoom: roomLabel,
        estimatedWaitMins: 0,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleTicketAction = async (
    ticketId: string,
    updates: Partial<{
      status: TicketStatus;
      priorityTier: PriorityTier;
      assignedRoom: string;
      estimatedWaitMins: number;
    }>
  ) => {
    setBusyId(ticketId);
    try {
      await onUpdateTicket(ticketId, updates);
    } finally {
      setBusyId(null);
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedHospital();
    } finally {
      setSeeding(false);
    }
  };

  if (!isPreviewMode && !isAuthorizedStaff) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 max-w-2xl mx-auto space-y-4">
        <div className="flex items-center gap-3 text-[#D97706]">
          <ShieldAlert className="w-6 h-6 shrink-0" />
          <h1 className="text-xl font-semibold text-[#0F172A]">
            Clinical Staff Authorization Required
          </h1>
        </div>
        <p className="text-sm text-[#475569] leading-relaxed">
          Patient intake notes and room dispatch controls are protected by hospital role-based access rules. Please sign in with an authorized staff account to manage queues, adjust exam room capacity, or escalate triage priority.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer"
        >
          Switch to Staff Account
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#0F766E]">
            Clinical Dispatch &amp; Capacity Orchestration
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-[#0F172A] text-balance">
            Staff Triage &amp; Queue Control Desk
          </h1>
          <p className="text-sm text-[#475569] max-w-2xl">
            Dispatch next priority patients, rebalance exam rooms to clear bottlenecks, and update consultation states in real time.
          </p>
        </div>

        {!isPreviewMode && departments.length === 0 && (
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeed()}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {seeding ? 'Initializing Hospital...' : 'Load Sample Hospital Queue'}
          </button>
        )}
      </div>

      {/* Department Capacity & Quick Dispatch Grid */}
      <section aria-label="Department dispatch controls" className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-[#0F172A]">
            Department Room Capacity &amp; Dispatch
          </h2>
          <span className="text-xs text-[#64748B]">
            Adding an exam room recalculates wait estimates immediately
          </span>
        </div>

        <div className="divide-y divide-[#F1F5F9]">
          {departments.map((dept) => {
            const waitingCount = activeTickets.filter(
              (t) => t.departmentId === dept.id && t.status === 'waiting'
            ).length;
            const waitMins = computeDepartmentWaitMins(dept, activeTickets);

            return (
              <div
                key={dept.id}
                className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#0F172A]">
                      {dept.name}
                    </span>
                    <span className="text-xs font-mono-tabular text-[#64748B]">
                      {dept.code}
                    </span>
                    <span className="text-xs text-[#64748B]">·</span>
                    <span className="text-xs text-[#475569]">{dept.leadDoctor}</span>
                  </div>
                  <p className="text-xs text-[#64748B] tabular-nums">
                    {waitingCount} waiting · Est. {formatWaitDuration(waitMins)} · Avg{' '}
                    {dept.avgConsultMins} min/visit
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4 shrink-0">
                  {/* Active Rooms Stepper */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#64748B]">Rooms</span>
                    <div className="inline-flex items-center border border-[#E2E8F0] rounded-lg bg-[#F8FAFC]">
                      <button
                        type="button"
                        aria-label={`Decrease active rooms for ${dept.name}`}
                        disabled={dept.activeRooms <= 1}
                        onClick={() =>
                          void onUpdateDepartment(dept.id, {
                            activeRooms: Math.max(1, dept.activeRooms - 1),
                          })
                        }
                        className="p-1.5 text-[#475569] hover:text-[#0F172A] disabled:opacity-35 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-mono-tabular font-semibold text-[#0F172A]">
                        {dept.activeRooms}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase active rooms for ${dept.name}`}
                        onClick={() =>
                          void onUpdateDepartment(dept.id, {
                            activeRooms: dept.activeRooms + 1,
                          })
                        }
                        className="p-1.5 text-[#475569] hover:text-[#0F172A] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Status Selector */}
                  <select
                    aria-label={`Operational status for ${dept.name}`}
                    value={dept.status}
                    onChange={(e) =>
                      void onUpdateDepartment(dept.id, {
                        status: e.target.value as DepartmentStatus,
                      })
                    }
                    className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                  >
                    <option value="open">Open</option>
                    <option value="busy">High Load</option>
                    <option value="closed">Closed</option>
                  </select>

                  {/* Call Next Button */}
                  <button
                    type="button"
                    disabled={waitingCount === 0 || busyId === dept.id || dept.status === 'closed'}
                    onClick={() => void handleCallNext(dept)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    Call Next ({waitingCount})
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Full Clinical Queue Control Table */}
      <section aria-label="Triage queue operations" className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[#E2E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === 'active'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Active Queue ({activeTickets.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('completed')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === 'completed'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Completed / Closed
            </button>
          </div>

          <select
            aria-label="Filter queue by department"
            value={filterDept}
            onChange={(e) => setFilterDept(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        {filteredTickets.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[#0F172A]">
              No tickets in this queue view
            </p>
            <p className="text-xs text-[#64748B]">
              New check-ins and scheduled arrivals will populate here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-5">Token</th>
                  <th className="py-3 px-4">Patient &amp; Triage Intake</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Priority Override</th>
                  <th className="py-3 px-4">Room / Status</th>
                  <th className="py-3 px-5 text-right">Dispatch Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-sm">
                {filteredTickets.map((ticket) => {
                  const priv = privateMap.get(ticket.id);

                  return (
                    <tr key={ticket.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-3 px-5 font-mono-tabular font-semibold text-[#0F172A] align-top">
                        {ticket.ticketCode}
                      </td>
                      <td className="py-3 px-4 align-top max-w-xs">
                        <div className="font-medium text-[#0F172A]">
                          {priv?.patientName || 'Confidential Patient'}
                        </div>
                        <div className="text-xs text-[#64748B] truncate">
                          {priv?.symptomCategory || 'Intake record'}
                        </div>
                        {priv?.triageNotes && (
                          <div className="text-xs text-[#475569] mt-0.5 line-clamp-1">
                            {priv.triageNotes}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#334155] align-top">
                        {ticket.departmentName}
                      </td>
                      <td className="py-3 px-4 align-top">
                        {ticket.status === 'waiting' ? (
                          <select
                            aria-label={`Priority for ${ticket.ticketCode}`}
                            value={ticket.priorityTier}
                            disabled={busyId === ticket.id}
                            onChange={(e) =>
                              void handleTicketAction(ticket.id, {
                                priorityTier: e.target.value as PriorityTier,
                              })
                            }
                            className="px-2 py-1 text-xs bg-white border border-[#E2E8F0] rounded-md text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                          >
                            <option value="emergency">Urgent Triage</option>
                            <option value="priority">Clinical Priority</option>
                            <option value="appointment">Scheduled Slot</option>
                            <option value="standard">Standard Walk-In</option>
                          </select>
                        ) : (
                          <span className="text-xs text-[#475569]">
                            {PRIORITY_LABEL[ticket.priorityTier]}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="text-xs font-medium text-[#0F172A]">
                          {ticket.assignedRoom}
                        </div>
                        <div className="text-xs text-[#64748B]">
                          {STATUS_LABEL[ticket.status]}
                        </div>
                      </td>
                      <td className="py-3 px-5 text-right align-top">
                        <div className="inline-flex items-center gap-1.5">
                          {ticket.status === 'waiting' && (
                            <button
                              type="button"
                              disabled={busyId === ticket.id}
                              onClick={() =>
                                void handleTicketAction(ticket.id, {
                                  status: 'called',
                                  assignedRoom: 'Exam 1A',
                                  estimatedWaitMins: 0,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <BellRing className="w-3.5 h-3.5" />
                              Call
                            </button>
                          )}
                          {ticket.status === 'called' && (
                            <button
                              type="button"
                              disabled={busyId === ticket.id}
                              onClick={() =>
                                void handleTicketAction(ticket.id, {
                                  status: 'in_service',
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#16A34A] hover:bg-[#15803D] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              Start Exam
                            </button>
                          )}
                          {(ticket.status === 'called' || ticket.status === 'in_service') && (
                            <button
                              type="button"
                              disabled={busyId === ticket.id}
                              onClick={() =>
                                void handleTicketAction(ticket.id, {
                                  status: 'completed',
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                              Complete
                            </button>
                          )}
                          {(ticket.status === 'waiting' || ticket.status === 'called') && (
                            <button
                              type="button"
                              disabled={busyId === ticket.id}
                              onClick={() =>
                                void handleTicketAction(ticket.id, {
                                  status: 'cancelled',
                                })
                              }
                              aria-label={`Cancel ${ticket.ticketCode}`}
                              className="inline-flex items-center p-1.5 text-xs text-[#DC2626] border border-[#FECACA] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Hourly Throughput Chart */}
      <section aria-label="Hourly patient throughput" className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">
              Shift Arrival vs Consultation Throughput
            </h2>
            <p className="text-xs text-[#64748B]">
              Hourly patient intake compared against completed room consultations.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#475569]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#CBD5E1] inline-block" />
              Arrivals
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#0F766E] inline-block" />
              Served
            </span>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-3 pt-2 items-end h-36">
          {HOURLY_FLOW.map((bucket) => {
            const arrPct = Math.round((bucket.arrivals / 26) * 100);
            const srvPct = Math.round((bucket.served / 26) * 100);

            return (
              <div key={bucket.hour} className="flex flex-col items-center gap-2 h-full justify-end">
                <div className="flex items-end gap-1.5 w-full justify-center h-24">
                  <div
                    title={`${bucket.arrivals} arrivals`}
                    style={{ height: `${arrPct}%` }}
                    className="w-3 sm:w-4 bg-[#CBD5E1] rounded-t-sm"
                  />
                  <div
                    title={`${bucket.served} served`}
                    style={{ height: `${srvPct}%` }}
                    className="w-3 sm:w-4 bg-[#0F766E] rounded-t-sm"
                  />
                </div>
                <span className="text-[11px] font-mono-tabular text-[#64748B]">
                  {bucket.hour}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
