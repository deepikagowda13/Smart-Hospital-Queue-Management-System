import type {
  Appointment,
  BoardTicket,
  Department,
  PriorityTier,
  TimeSlotRecommendation,
} from '../types';

export const PRIORITY_WEIGHT: Record<PriorityTier, number> = {
  emergency: 1000,
  priority: 2000,
  appointment: 3000,
  standard: 4000,
};

export const PRIORITY_LABEL: Record<PriorityTier, string> = {
  emergency: 'Urgent Triage',
  priority: 'Clinical Priority',
  appointment: 'Scheduled Slot',
  standard: 'Standard Walk-In',
};

export const STATUS_LABEL: Record<BoardTicket['status'], string> = {
  waiting: 'Waiting',
  called: 'Proceed to Room',
  in_service: 'In Consultation',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const DOCTOR_AVATARS: Record<string, string> = {
  'Dr. Elena Vance': '/src/assets/images/doctor_elena_vance_1796877220639.jpg',
  'Dr. Marcus Thorne': '/src/assets/images/doctor_marcus_thorne_1796877222311.jpg',
  'Dr. Priya Nair': '/src/assets/images/doctor_priya_nair_1796877221960.jpg',
};

export interface SymptomRouting {
  symptom: string;
  departmentId: string;
  priorityTier: PriorityTier;
  visitType: 'walk_in' | 'urgent_triage';
  guidance: string;
}

export const SYMPTOM_ROUTING_RULES: SymptomRouting[] = [
  {
    symptom: 'Chest pain, shortness of breath, or acute dizziness',
    departmentId: 'dept_cardio',
    priorityTier: 'emergency',
    visitType: 'urgent_triage',
    guidance: 'Routed to Cardiology Urgent Triage for immediate ECG & vitals.',
  },
  {
    symptom: 'High fever, trauma, or acute severe pain',
    departmentId: 'dept_urgent',
    priorityTier: 'emergency',
    visitType: 'urgent_triage',
    guidance: 'Priority Emergency Bay dispatch activated.',
  },
  {
    symptom: 'Pediatric fever, earache, or infant check',
    departmentId: 'dept_peds',
    priorityTier: 'priority',
    visitType: 'walk_in',
    guidance: 'Pediatric fast-track priority assigned to minimize lobby wait.',
  },
  {
    symptom: 'Joint injury, suspected fracture, or back strain',
    departmentId: 'dept_ortho',
    priorityTier: 'standard',
    visitType: 'walk_in',
    guidance: 'Routed to Orthopedics with X-Ray prep coordination.',
  },
  {
    symptom: 'Routine consultation, lab follow-up, or prescription refill',
    departmentId: 'dept_general',
    priorityTier: 'standard',
    visitType: 'walk_in',
    guidance: 'Assigned to General Outpatient Medicine.',
  },
  {
    symptom: 'Senior mobility / post-operative check-up',
    departmentId: 'dept_general',
    priorityTier: 'priority',
    visitType: 'walk_in',
    guidance: 'Clinical priority applied for senior/post-op comfort.',
  },
];

export function computeQueueOrder(priorityTier: PriorityTier, arrivalMs = Date.now()): number {
  // Priority tier dominates (1000..4000); arrival time fraction breaks ties strictly FIFO
  const minutesSince2025 = Math.max(0, (arrivalMs - 1735689600000) / 60000);
  return PRIORITY_WEIGHT[priorityTier] + (minutesSince2025 % 900) * 0.001;
}

export function sortTicketsByPriority(tickets: BoardTicket[]): BoardTicket[] {
  return [...tickets].sort((a, b) => a.queueOrder - b.queueOrder);
}

export function computeDepartmentWaitMins(
  department: Department,
  activeTickets: BoardTicket[],
  targetTicketOrder?: number
): number {
  const waitingInDept = sortTicketsByPriority(
    activeTickets.filter(
      (t) => t.departmentId === department.id && t.status === 'waiting'
    )
  );
  const aheadCount =
    targetTicketOrder === undefined
      ? waitingInDept.length
      : waitingInDept.filter((t) => t.queueOrder < targetTicketOrder).length;

  const rooms = Math.max(1, department.activeRooms);
  const baseMins = Math.round((aheadCount * department.avgConsultMins) / rooms);
  if (department.status === 'closed') return 0;
  return Math.min(240, Math.max(aheadCount === 0 ? 4 : department.avgConsultMins / rooms, baseMins));
}

export function generateTicketCode(deptCode: string, existingTickets: BoardTicket[]): string {
  const deptNumbers = existingTickets
    .filter((t) => t.ticketCode.startsWith(`${deptCode}-`))
    .map((t) => {
      const parts = t.ticketCode.split('-');
      const parsed = Number.parseInt(parts[1] || '100', 10);
      return Number.isFinite(parsed) ? parsed : 100;
    });
  const nextNum = deptNumbers.length > 0 ? Math.max(...deptNumbers) + 1 : 101;
  return `${deptCode}-${nextNum}`;
}

export const DAILY_TIME_SLOTS = [
  '09:00 AM',
  '09:30 AM',
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '01:00 PM',
  '01:30 PM',
  '02:00 PM',
  '02:30 PM',
  '03:00 PM',
  '03:30 PM',
  '04:00 PM',
];

export function recommendTimeSlots(
  department: Department,
  dateStr: string,
  appointments: Appointment[],
  activeTickets: BoardTicket[]
): TimeSlotRecommendation[] {
  const capacity = Math.max(2, department.activeRooms * 2);
  const currentBacklog = activeTickets.filter(
    (t) => t.departmentId === department.id && (t.status === 'waiting' || t.status === 'called')
  ).length;

  return DAILY_TIME_SLOTS.map((slotLabel, idx) => {
    const bookedCount = appointments.filter(
      (a) =>
        a.departmentId === department.id &&
        a.dateStr === dateStr &&
        a.slotLabel === slotLabel &&
        a.status !== 'cancelled'
    ).length;

    // Morning peak model (10:00 - 11:30 AM tends to accumulate walk-in spillover)
    const morningWalkInSpill = idx >= 2 && idx <= 5 ? Math.max(1, Math.round(currentBacklog * 0.45)) : 0;
    const totalLoad = bookedCount + morningWalkInSpill;
    const ratio = totalLoad / capacity;
    const predictedWaitMins = Math.max(
      3,
      Math.round((totalLoad * department.avgConsultMins) / Math.max(1, department.activeRooms) * 0.55)
    );

    const loadLevel: TimeSlotRecommendation['loadLevel'] =
      ratio >= 0.85 ? 'peak' : ratio >= 0.45 ? 'moderate' : 'optimal';

    return {
      slotLabel,
      bookedCount,
      capacity,
      predictedWaitMins,
      loadLevel,
    };
  });
}

export function formatWaitDuration(mins: number): string {
  if (mins <= 1) return '< 2 min';
  if (mins < 60) return `${Math.round(mins)} min`;
  const hrs = Math.floor(mins / 60);
  const rem = Math.round(mins % 60);
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}
