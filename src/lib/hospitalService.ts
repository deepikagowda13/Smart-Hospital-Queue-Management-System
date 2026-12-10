import {
  collection,
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { OperationType, handleFirestoreError } from './firestoreError';
import { SEED_DEPARTMENTS } from './previewSeed';
import {
  computeDepartmentWaitMins,
  computeQueueOrder,
  generateTicketCode,
} from './queueEngine';
import { VALIDATION_LIMITS, isValidDateStr, sanitizeString } from './validation';
import type {
  Appointment,
  BoardTicket,
  Department,
  DepartmentStatus,
  PriorityTier,
  TicketStatus,
  VisitType,
} from '../types';

export interface CheckInPayload {
  department: Department;
  existingTickets: BoardTicket[];
  patientName: string;
  patientPhone: string;
  visitType: VisitType;
  priorityTier: PriorityTier;
  symptomCategory: string;
  triageNotes: string;
  appointmentSlot: string;
  appointmentIdToCheckIn?: string;
}

export async function createPatientCheckIn(payload: CheckInPayload): Promise<{
  ticketId: string;
  ticketCode: string;
}> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Authentication required to issue a live queue ticket.');
  }

  const ticketRef = doc(collection(db, 'board_tickets'));
  const ticketId = ticketRef.id;
  const privateRef = doc(db, 'tickets_private', ticketId);
  const ticketCode = generateTicketCode(payload.department.code, payload.existingTickets);
  const queueOrder = computeQueueOrder(payload.priorityTier);
  const estimatedWaitMins = computeDepartmentWaitMins(
    payload.department,
    payload.existingTickets,
    queueOrder
  );

  const boardDoc = {
    ticketCode: sanitizeString(ticketCode, VALIDATION_LIMITS.TICKET_CODE_MAX),
    departmentId: sanitizeString(payload.department.id, VALIDATION_LIMITS.DEPARTMENT_ID_MAX),
    departmentName: sanitizeString(payload.department.name, VALIDATION_LIMITS.DEPARTMENT_NAME_MAX),
    priorityTier: payload.priorityTier,
    status: 'waiting' as TicketStatus,
    assignedRoom: 'Pending',
    estimatedWaitMins: Math.max(0, Math.min(600, Math.round(estimatedWaitMins))),
    queueOrder,
    ownerId: uid,
    visibility: 'waiting_room' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const privateDoc = {
    ticketId,
    ticketCode: boardDoc.ticketCode,
    departmentId: boardDoc.departmentId,
    patientName: sanitizeString(payload.patientName, VALIDATION_LIMITS.PATIENT_NAME_MAX) || 'Walk-in Patient',
    patientPhone: sanitizeString(payload.patientPhone, VALIDATION_LIMITS.PATIENT_PHONE_MAX) || 'Not provided',
    visitType: payload.visitType,
    symptomCategory: sanitizeString(payload.symptomCategory, VALIDATION_LIMITS.SYMPTOM_CATEGORY_MAX) || 'General Consultation',
    triageNotes: sanitizeString(payload.triageNotes, VALIDATION_LIMITS.TRIAGE_NOTES_MAX),
    appointmentSlot: sanitizeString(payload.appointmentSlot, VALIDATION_LIMITS.APPOINTMENT_SLOT_MAX) || 'Walk-in',
    ownerId: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(ticketRef, boardDoc);
    batch.set(privateRef, privateDoc);
    if (payload.appointmentIdToCheckIn) {
      const aptRef = doc(db, 'appointments', payload.appointmentIdToCheckIn);
      batch.update(aptRef, {
        status: 'checked_in',
        ticketId,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return { ticketId, ticketCode: boardDoc.ticketCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `board_tickets/${ticketId}`);
  }
}

export async function cancelOwnTicket(ticketId: string): Promise<void> {
  const path = `board_tickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'board_tickets', ticketId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function staffUpdateTicket(
  ticketId: string,
  updates: Partial<{
    status: TicketStatus;
    priorityTier: PriorityTier;
    assignedRoom: string;
    estimatedWaitMins: number;
    queueOrder: number;
  }>
): Promise<void> {
  const path = `board_tickets/${ticketId}`;
  const cleanUpdates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.status !== undefined) cleanUpdates.status = updates.status;
  if (updates.priorityTier !== undefined) {
    cleanUpdates.priorityTier = updates.priorityTier;
    cleanUpdates.queueOrder = updates.queueOrder ?? computeQueueOrder(updates.priorityTier);
  }
  if (updates.assignedRoom !== undefined) {
    cleanUpdates.assignedRoom = sanitizeString(updates.assignedRoom, VALIDATION_LIMITS.ASSIGNED_ROOM_MAX) || 'Pending';
  }
  if (updates.estimatedWaitMins !== undefined) {
    cleanUpdates.estimatedWaitMins = Math.max(0, Math.min(600, Math.round(updates.estimatedWaitMins)));
  }

  try {
    await updateDoc(doc(db, 'board_tickets', ticketId), cleanUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function staffUpdateDepartment(
  departmentId: string,
  updates: {
    activeRooms?: number;
    avgConsultMins?: number;
    status?: DepartmentStatus;
  }
): Promise<void> {
  const path = `departments/${departmentId}`;
  const cleanUpdates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.activeRooms !== undefined) {
    cleanUpdates.activeRooms = Math.max(1, Math.min(50, Math.round(updates.activeRooms)));
  }
  if (updates.avgConsultMins !== undefined) {
    cleanUpdates.avgConsultMins = Math.max(5, Math.min(120, Math.round(updates.avgConsultMins)));
  }
  if (updates.status !== undefined) {
    cleanUpdates.status = updates.status;
  }

  try {
    await updateDoc(doc(db, 'departments', departmentId), cleanUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createAppointmentRecord(params: {
  department: Department;
  dateStr: string;
  slotLabel: string;
  patientName: string;
  patientPhone: string;
  reason: string;
}): Promise<Appointment> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Authentication required to book an appointment.');
  }
  if (!isValidDateStr(params.dateStr)) {
    throw new Error('Invalid appointment date format.');
  }

  const aptRef = doc(collection(db, 'appointments'));
  const path = `appointments/${aptRef.id}`;

  const docPayload = {
    departmentId: sanitizeString(params.department.id, VALIDATION_LIMITS.DEPARTMENT_ID_MAX),
    departmentName: sanitizeString(params.department.name, VALIDATION_LIMITS.DEPARTMENT_NAME_MAX),
    dateStr: params.dateStr,
    slotLabel: sanitizeString(params.slotLabel, VALIDATION_LIMITS.SLOT_LABEL_MAX),
    patientName: sanitizeString(params.patientName, VALIDATION_LIMITS.PATIENT_NAME_MAX) || 'Patient',
    patientPhone: sanitizeString(params.patientPhone, VALIDATION_LIMITS.PATIENT_PHONE_MAX) || 'Not provided',
    reason: sanitizeString(params.reason, VALIDATION_LIMITS.REASON_MAX) || 'Scheduled consultation',
    status: 'confirmed' as const,
    ticketId: '',
    ownerId: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(aptRef, docPayload);
    await batch.commit();
    return {
      id: aptRef.id,
      ...docPayload,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cancelAppointmentRecord(appointmentId: string): Promise<void> {
  const path = `appointments/${appointmentId}`;
  try {
    await updateDoc(doc(db, 'appointments', appointmentId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function seedHospitalEnvironment(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Staff authentication required to initialize hospital departments.');
  }

  try {
    // Step 1: Create the 5 hospital departments first so exists() passes for tickets
    const deptBatch = writeBatch(db);
    for (const dept of SEED_DEPARTMENTS) {
      deptBatch.set(doc(db, 'departments', dept.id), {
        name: dept.name,
        code: dept.code,
        floor: dept.floor,
        leadDoctor: dept.leadDoctor,
        activeRooms: dept.activeRooms,
        avgConsultMins: dept.avgConsultMins,
        status: dept.status,
        visibility: dept.visibility,
        updatedAt: serverTimestamp(),
      });
    }
    await deptBatch.commit();

    // Step 2: Seed 4 active sample tickets (<= 10 docs total)
    const sampleTickets: Array<{
      id: string;
      code: string;
      deptId: string;
      deptName: string;
      tier: PriorityTier;
      status: TicketStatus;
      room: string;
      wait: number;
      patient: string;
      phone: string;
      visitType: VisitType;
      symptom: string;
    }> = [
      {
        id: 'seed_emg_101',
        code: 'EMG-101',
        deptId: 'dept_urgent',
        deptName: 'Urgent Triage',
        tier: 'emergency',
        status: 'called',
        room: 'Triage Bay 1',
        wait: 0,
        patient: 'Daniel Mercer',
        phone: '(555) 204-8891',
        visitType: 'urgent_triage',
        symptom: 'High fever, trauma, or acute severe pain',
      },
      {
        id: 'seed_car_104',
        code: 'CAR-104',
        deptId: 'dept_cardio',
        deptName: 'Cardiology Clinic',
        tier: 'appointment',
        status: 'in_service',
        room: 'Exam 2B',
        wait: 0,
        patient: 'Margaret Lin',
        phone: '(555) 319-4410',
        visitType: 'scheduled',
        symptom: 'Cardiology follow-up',
      },
      {
        id: 'seed_ped_301',
        code: 'PED-301',
        deptId: 'dept_peds',
        deptName: 'Pediatrics',
        tier: 'priority',
        status: 'waiting',
        room: 'Pending',
        wait: 7,
        patient: 'Lucas Alvarez',
        phone: '(555) 892-1134',
        visitType: 'walk_in',
        symptom: 'Pediatric fever, earache, or infant check',
      },
      {
        id: 'seed_gen_201',
        code: 'GEN-201',
        deptId: 'dept_general',
        deptName: 'General Medicine',
        tier: 'standard',
        status: 'waiting',
        room: 'Pending',
        wait: 8,
        patient: 'Owen Gallagher',
        phone: '(555) 774-2055',
        visitType: 'walk_in',
        symptom: 'Routine consultation, lab follow-up, or prescription refill',
      },
    ];

    const ticketBatch = writeBatch(db);
    sampleTickets.forEach((t, idx) => {
      ticketBatch.set(doc(db, 'board_tickets', t.id), {
        ticketCode: t.code,
        departmentId: t.deptId,
        departmentName: t.deptName,
        priorityTier: t.tier,
        status: t.status,
        assignedRoom: t.room,
        estimatedWaitMins: t.wait,
        queueOrder: computeQueueOrder(t.tier, Date.now() - (15 - idx * 3) * 60000),
        ownerId: uid,
        visibility: 'waiting_room',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ticketBatch.set(doc(db, 'tickets_private', t.id), {
        ticketId: t.id,
        ticketCode: t.code,
        departmentId: t.deptId,
        patientName: t.patient,
        patientPhone: t.phone,
        visitType: t.visitType,
        symptomCategory: t.symptom,
        triageNotes: 'Initial triage intake recorded.',
        appointmentSlot: t.visitType === 'scheduled' ? '10:00 AM' : 'Walk-in',
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await ticketBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'departments');
  }
}
