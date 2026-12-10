export type PriorityTier = 'emergency' | 'priority' | 'appointment' | 'standard';
export type TicketStatus = 'waiting' | 'called' | 'in_service' | 'completed' | 'cancelled';
export type VisitType = 'walk_in' | 'scheduled' | 'urgent_triage';
export type DepartmentStatus = 'open' | 'busy' | 'closed';
export type AppointmentStatus = 'confirmed' | 'checked_in' | 'cancelled';

export interface Department {
  id: string;
  name: string;
  code: string;
  floor: string;
  leadDoctor: string;
  activeRooms: number;
  avgConsultMins: number;
  status: DepartmentStatus;
  visibility: 'hospital_directory';
  updatedAt?: unknown;
}

export interface BoardTicket {
  id: string;
  ticketCode: string;
  departmentId: string;
  departmentName: string;
  priorityTier: PriorityTier;
  status: TicketStatus;
  assignedRoom: string;
  estimatedWaitMins: number;
  queueOrder: number;
  ownerId: string;
  visibility: 'waiting_room';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PrivateTicket {
  id: string;
  ticketId: string;
  ticketCode: string;
  departmentId: string;
  patientName: string;
  patientPhone: string;
  visitType: VisitType;
  symptomCategory: string;
  triageNotes: string;
  appointmentSlot: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Appointment {
  id: string;
  departmentId: string;
  departmentName: string;
  dateStr: string;
  slotLabel: string;
  patientName: string;
  patientPhone: string;
  reason: string;
  status: AppointmentStatus;
  ticketId: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppView = 'waiting-room' | 'check-in' | 'appointments' | 'staff-desk';

export interface TimeSlotRecommendation {
  slotLabel: string;
  bookedCount: number;
  capacity: number;
  predictedWaitMins: number;
  loadLevel: 'optimal' | 'moderate' | 'peak';
}
