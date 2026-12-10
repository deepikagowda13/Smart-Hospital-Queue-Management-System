import React, { useMemo, useState } from 'react';
import { Search, Volume2, XCircle } from 'lucide-react';
import {
  DOCTOR_AVATARS,
  PRIORITY_LABEL,
  STATUS_LABEL,
  computeDepartmentWaitMins,
  formatWaitDuration,
  sortTicketsByPriority,
} from '../lib/queueEngine';
import type { BoardTicket, Department } from '../types';

interface WaitingRoomViewProps {
  departments: Department[];
  tickets: BoardTicket[];
  currentUserId: string;
  onGoToCheckIn: () => void;
  onCancelOwnTicket: (ticketId: string) => Promise<void>;
}

const PRIORITY_TEXT_CLASS: Record<BoardTicket['priorityTier'], string> = {
  emergency: 'text-[#DC2626] font-semibold',
  priority: 'text-[#D97706] font-semibold',
  appointment: 'text-[#0F766E] font-medium',
  standard: 'text-[#475569] font-normal',
};

const STATUS_TEXT_CLASS: Record<BoardTicket['status'], string> = {
  called: 'text-[#0F766E] font-semibold',
  in_service: 'text-[#16A34A] font-semibold',
  waiting: 'text-[#475569] font-medium',
  completed: 'text-[#64748B]',
  cancelled: 'text-[#94A3B8]',
};

export const WaitingRoomView: React.FC<WaitingRoomViewProps> = ({
  departments,
  tickets,
  currentUserId,
  onGoToCheckIn,
  onCancelOwnTicket,
}) => {
  const [selectedDeptId, setSelectedDeptId] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const deptById = useMemo(() => {
    const map = new Map<string, Department>();
    departments.forEach((d) => map.set(d.id, d));
    return map;
  }, [departments]);

  const activeTickets = useMemo(
    () => tickets.filter((t) => t.status !== 'completed' && t.status !== 'cancelled'),
    [tickets]
  );

  const calledAndServing = useMemo(
    () =>
      sortTicketsByPriority(
        activeTickets.filter((t) => t.status === 'called' || t.status === 'in_service')
      ),
    [activeTickets]
  );

  const waitingQueue = useMemo(() => {
    const waitingOnly = sortTicketsByPriority(
      activeTickets.filter((t) => t.status === 'waiting')
    );
    return waitingOnly.filter((t) => {
      const matchesDept = selectedDeptId === 'all' || t.departmentId === selectedDeptId;
      const matchesSearch =
        searchTerm.trim() === '' ||
        t.ticketCode.toLowerCase().includes(searchTerm.trim().toLowerCase()) ||
        t.departmentName.toLowerCase().includes(searchTerm.trim().toLowerCase());
      return matchesDept && matchesSearch;
    });
  }, [activeTickets, selectedDeptId, searchTerm]);

  const myActiveTicket = useMemo(() => {
    return sortTicketsByPriority(
      activeTickets.filter((t) => t.ownerId === currentUserId)
    )[0];
  }, [activeTickets, currentUserId]);

  const myPeopleAhead = useMemo(() => {
    if (!myActiveTicket || myActiveTicket.status !== 'waiting') return 0;
    return activeTickets.filter(
      (t) =>
        t.departmentId === myActiveTicket.departmentId &&
        t.status === 'waiting' &&
        t.queueOrder < myActiveTicket.queueOrder
    ).length;
  }, [activeTickets, myActiveTicket]);

  const metrics = useMemo(() => {
    const waitingAll = activeTickets.filter((t) => t.status === 'waiting');
    const totalRooms = departments.reduce((acc, d) => acc + (d.status !== 'closed' ? d.activeRooms : 0), 0);
    const waitValues = waitingAll.map((t) => {
      const dept = deptById.get(t.departmentId);
      return dept ? computeDepartmentWaitMins(dept, activeTickets, t.queueOrder) : t.estimatedWaitMins;
    });
    const avgWait =
      waitValues.length > 0
        ? Math.round(waitValues.reduce((a, b) => a + b, 0) / waitValues.length)
        : 0;
    const completedToday = tickets.filter((t) => t.status === 'completed').length;

    return {
      waitingCount: waitingAll.length,
      avgWait,
      totalRooms,
      inProgressOrCompleted: calledAndServing.length + completedToday,
    };
  }, [activeTickets, departments, deptById, tickets, calledAndServing.length]);

  const handleAnnounceCalled = () => {
    const firstCalled = calledAndServing.find((t) => t.status === 'called') || calledAndServing[0];
    if (!firstCalled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(
      `Ticket ${firstCalled.ticketCode.split('').join(' ')}, please proceed to ${firstCalled.assignedRoom} in ${firstCalled.departmentName}.`
    );
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  };

  const handleCancel = async (ticketId: string) => {
    setCancellingId(ticketId);
    try {
      await onCancelOwnTicket(ticketId);
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Title & Quick Action */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#0F766E]">
            Live Outpatient &amp; Triage Display
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-[#0F172A] text-balance">
            Waiting Room Queue Board
          </h1>
          <p className="text-sm text-[#475569] max-w-2xl">
            Anonymized patient call status and dynamic wait estimates across all clinical wings.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {calledAndServing.length > 0 && (
            <button
              type="button"
              onClick={handleAnnounceCalled}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Volume2 className="w-4 h-4 text-[#0F766E]" />
              Announce Next Call
            </button>
          )}
          <button
            type="button"
            onClick={onGoToCheckIn}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Self Check-In
          </button>
        </div>
      </div>

      {/* Focal Anchor: Now Serving / Called Board */}
      <section aria-label="Now serving board" className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-[#0F172A]">
            Now Serving &amp; Active Consultations
          </h2>
          <span className="text-xs text-[#64748B] tabular-nums">
            {calledAndServing.length} active room{calledAndServing.length === 1 ? '' : 's'}
          </span>
        </div>

        {calledAndServing.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-medium text-[#0F172A]">
              No patients currently called to exam rooms
            </p>
            <p className="text-xs text-[#64748B]">
              Check in a patient or call the next ticket from the Staff Desk to populate this display.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#E2E8F0]">
            {calledAndServing.slice(0, 3).map((ticket) => {
              const dept = deptById.get(ticket.departmentId);
              const doctorName = dept?.leadDoctor || 'Attending Physician';
              const avatarSrc = DOCTOR_AVATARS[doctorName];

              return (
                <div key={ticket.id} className="p-6 flex flex-col justify-between gap-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <span className={`text-xs ${STATUS_TEXT_CLASS[ticket.status]}`}>
                        {STATUS_LABEL[ticket.status]}
                      </span>
                      <div className="text-3xl font-semibold tracking-tight font-mono-tabular text-[#0F172A]">
                        {ticket.ticketCode}
                      </div>
                      <p className="text-sm font-medium text-[#334155]">
                        {ticket.departmentName}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-xs text-[#64748B] block">Room</span>
                      <span className="text-base font-semibold text-[#0F172A]">
                        {ticket.assignedRoom}
                      </span>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[#F1F5F9] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {avatarSrc ? (
                        <img
                          src={avatarSrc}
                          alt={doctorName}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover border border-[#E2E8F0] shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-[#F1F5F9] text-[#0F172A] text-xs font-semibold flex items-center justify-center shrink-0">
                          {doctorName
                            .split(' ')
                            .slice(0, 2)
                            .map((s) => s[0])
                            .join('')}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#0F172A] truncate">
                          {doctorName}
                        </p>
                        <p className="text-xs text-[#64748B] truncate">
                          {dept?.floor || 'Main Wing'}
                        </p>
                      </div>
                    </div>
                    <span className={`text-xs whitespace-nowrap shrink-0 ${PRIORITY_TEXT_CLASS[ticket.priorityTier]}`}>
                      {PRIORITY_LABEL[ticket.priorityTier]}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4-Column KPI Strip */}
      <section aria-label="Hospital throughput summary" className="bg-white border border-[#E2E8F0] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#E2E8F0]">
        <div className="p-5 space-y-1">
          <span className="text-xs text-[#64748B]">Patients Waiting</span>
          <div className="text-2xl font-semibold text-[#0F172A] tabular-nums">
            {metrics.waitingCount}
          </div>
          <p className="text-xs text-[#475569]">Across active queues</p>
        </div>
        <div className="p-5 space-y-1">
          <span className="text-xs text-[#64748B]">Estimated Mean Wait</span>
          <div className="text-2xl font-semibold text-[#0F172A] tabular-nums">
            {formatWaitDuration(metrics.avgWait)}
          </div>
          <p className="text-xs text-[#475569]">Adjusted for open rooms</p>
        </div>
        <div className="p-5 space-y-1">
          <span className="text-xs text-[#64748B]">Open Exam Rooms</span>
          <div className="text-2xl font-semibold text-[#0F172A] tabular-nums">
            {metrics.totalRooms}
          </div>
          <p className="text-xs text-[#475569]">{departments.length} active departments</p>
        </div>
        <div className="p-5 space-y-1">
          <span className="text-xs text-[#64748B]">Called &amp; Served</span>
          <div className="text-2xl font-semibold text-[#0F172A] tabular-nums">
            {metrics.inProgressOrCompleted}
          </div>
          <p className="text-xs text-[#475569]">Current shift throughput</p>
        </div>
      </section>

      {/* Personal Active Ticket Tracker */}
      {myActiveTicket && (
        <section aria-label="Your active queue ticket" className="bg-white border border-[#0F766E]/30 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-[#0F766E] font-medium">
              <span>Your Active Ticket</span>
              <span aria-hidden="true">·</span>
              <span>{myActiveTicket.departmentName}</span>
              <span aria-hidden="true">·</span>
              <span>{PRIORITY_LABEL[myActiveTicket.priorityTier]}</span>
            </div>
            <div className="flex items-baseline gap-4">
              <span className="text-3xl font-semibold font-mono-tabular text-[#0F172A]">
                {myActiveTicket.ticketCode}
              </span>
              <span className={`text-sm ${STATUS_TEXT_CLASS[myActiveTicket.status]}`}>
                {myActiveTicket.status === 'called'
                  ? `Please proceed to ${myActiveTicket.assignedRoom}`
                  : myActiveTicket.status === 'in_service'
                  ? `Currently in ${myActiveTicket.assignedRoom}`
                  : `${myPeopleAhead} patient${myPeopleAhead === 1 ? '' : 's'} ahead · Est. ${formatWaitDuration(
                      deptById.get(myActiveTicket.departmentId)
                        ? computeDepartmentWaitMins(
                            deptById.get(myActiveTicket.departmentId)!,
                            activeTickets,
                            myActiveTicket.queueOrder
                          )
                        : myActiveTicket.estimatedWaitMins
                    )}`}
              </span>
            </div>
          </div>

          {(myActiveTicket.status === 'waiting' || myActiveTicket.status === 'called') && (
            <button
              type="button"
              disabled={cancellingId === myActiveTicket.id}
              onClick={() => void handleCancel(myActiveTicket.id)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#DC2626] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <XCircle className="w-4 h-4" />
              {cancellingId === myActiveTicket.id ? 'Cancelling...' : 'Cancel My Ticket'}
            </button>
          )}
        </section>
      )}

      {/* Waiting Queue Ledger */}
      <section aria-label="Upcoming waiting queue" className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[#E2E8F0] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg overflow-x-auto">
            <button
              type="button"
              onClick={() => setSelectedDeptId('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedDeptId === 'all'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              All Departments
            </button>
            {departments.map((dept) => (
              <button
                key={dept.id}
                type="button"
                onClick={() => setSelectedDeptId(dept.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedDeptId === dept.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {dept.name}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-64 shrink-0">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search ticket code..."
              aria-label="Search ticket code"
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0F766E]"
            />
          </div>
        </div>

        {waitingQueue.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-[#0F172A]">
              No waiting patients match this filter
            </p>
            <p className="text-xs text-[#64748B]">
              Patients checking in via the kiosk or scheduled appointments will appear here in priority order.
            </p>
            <button
              type="button"
              onClick={onGoToCheckIn}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer"
            >
              Check In Next Patient
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-5 w-16">Pos</th>
                  <th className="py-3 px-4">Ticket</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Triage Priority</th>
                  <th className="py-3 px-4">Wing / Floor</th>
                  <th className="py-3 px-5 text-right">Est. Wait</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-sm">
                {waitingQueue.map((ticket, index) => {
                  const dept = deptById.get(ticket.departmentId);
                  const liveWait = dept
                    ? computeDepartmentWaitMins(dept, activeTickets, ticket.queueOrder)
                    : ticket.estimatedWaitMins;
                  const isOwn = ticket.ownerId === currentUserId;

                  return (
                    <tr
                      key={ticket.id}
                      className={`h-11 transition-colors hover:bg-[#F8FAFC] ${
                        isOwn ? 'bg-[#F0FDFA]/60' : ''
                      }`}
                    >
                      <td className="py-2.5 px-5 text-xs font-mono-tabular text-[#64748B]">
                        {String(index + 1).padStart(2, '0')}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold text-[#0F172A]">
                        {ticket.ticketCode}
                        {isOwn && (
                          <span className="ml-2 text-xs font-sans font-medium text-[#0F766E]">
                            (You)
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-[#0F172A]">{ticket.departmentName}</td>
                      <td className={`py-2.5 px-4 text-xs ${PRIORITY_TEXT_CLASS[ticket.priorityTier]}`}>
                        {PRIORITY_LABEL[ticket.priorityTier]}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[#64748B]">
                        {dept?.floor || 'Main Wing'}
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono-tabular font-medium text-[#0F172A]">
                        {formatWaitDuration(liveWait)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
