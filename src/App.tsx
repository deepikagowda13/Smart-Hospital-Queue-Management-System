import { useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { LogIn, LogOut } from 'lucide-react';
import { AppointmentsView } from './components/AppointmentsView';
import { CheckInView } from './components/CheckInView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StaffConsoleView } from './components/StaffConsoleView';
import { WaitingRoomView } from './components/WaitingRoomView';
import { auth, db, googleProvider } from './firebase';
import { OperationType, handleFirestoreError } from './lib/firestoreError';
import {
  cancelAppointmentRecord,
  cancelOwnTicket,
  createAppointmentRecord,
  createPatientCheckIn,
  seedHospitalEnvironment,
  staffUpdateDepartment,
  staffUpdateTicket,
} from './lib/hospitalService';
import {
  PREVIEW_APPOINTMENTS,
  PREVIEW_BOARD_TICKETS,
  PREVIEW_PRIVATE_TICKETS,
  SEED_DEPARTMENTS,
} from './lib/previewSeed';
import {
  computeDepartmentWaitMins,
  computeQueueOrder,
  generateTicketCode,
} from './lib/queueEngine';
import type {
  AppView,
  Appointment,
  BoardTicket,
  Department,
  DepartmentStatus,
  PriorityTier,
  PrivateTicket,
  TicketStatus,
  VisitType,
} from './types';

const BOOTSTRAP_ADMIN_EMAIL = 'd58940848@gmail.com';

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'waiting-room', label: 'Waiting Room' },
  { id: 'check-in', label: 'Self Check-In' },
  { id: 'appointments', label: 'Appointments' },
  { id: 'staff-desk', label: 'Staff Desk' },
];

function AppContent() {
  const [activeView, setActiveView] = useState<AppView>('waiting-room');
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Live Firestore state
  const [fsDepartments, setFsDepartments] = useState<Department[]>([]);
  const [fsBoardTickets, setFsBoardTickets] = useState<BoardTicket[]>([]);
  const [fsPrivateTickets, setFsPrivateTickets] = useState<PrivateTicket[]>([]);
  const [fsAppointments, setFsAppointments] = useState<Appointment[]>([]);
  const [loadingLive, setLoadingLive] = useState(false);

  // Preview state (used cleanly before user signs in)
  const [previewDepts, setPreviewDepts] = useState<Department[]>(() =>
    SEED_DEPARTMENTS.map((d) => ({ ...d }))
  );
  const [previewBoardTickets, setPreviewBoardTickets] = useState<BoardTicket[]>(
    PREVIEW_BOARD_TICKETS
  );
  const [previewPrivateTickets, setPreviewPrivateTickets] = useState<PrivateTicket[]>(
    PREVIEW_PRIVATE_TICKETS
  );
  const [previewAppointments, setPreviewAppointments] = useState<Appointment[]>(
    PREVIEW_APPOINTMENTS
  );

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setIsAdmin(false);
        setAuthReady(true);
        return;
      }

      const isBootstrapAdmin =
        currentUser.emailVerified && currentUser.email === BOOTSTRAP_ADMIN_EMAIL;
      if (isBootstrapAdmin) {
        setIsAdmin(true);
        setAuthReady(true);
        return;
      }

      try {
        const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
        setIsAdmin(adminSnap.exists());
      } catch {
        setIsAdmin(false);
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  // Firestore live listeners (only attached when authenticated)
  useEffect(() => {
    if (!authReady || !user) {
      setFsDepartments([]);
      setFsBoardTickets([]);
      setFsPrivateTickets([]);
      setFsAppointments([]);
      return;
    }

    setLoadingLive(true);
    const uid = user.uid;

    const deptQuery = query(
      collection(db, 'departments'),
      where('visibility', '==', 'hospital_directory'),
      limit(20)
    );
    const unsubDepts = onSnapshot(
      deptQuery,
      (snap) => {
        setFsDepartments(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Department, 'id'>) }))
        );
        setLoadingLive(false);
      },
      (err) => {
        setLoadingLive(false);
        handleFirestoreError(err, OperationType.LIST, 'departments');
      }
    );

    const boardQuery = query(
      collection(db, 'board_tickets'),
      where('visibility', '==', 'waiting_room'),
      limit(100)
    );
    const unsubBoard = onSnapshot(
      boardQuery,
      (snap) => {
        setFsBoardTickets(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BoardTicket, 'id'>) }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'board_tickets');
      }
    );

    const privateQuery = isAdmin
      ? query(collection(db, 'tickets_private'), limit(100))
      : query(collection(db, 'tickets_private'), where('ownerId', '==', uid), limit(50));
    const unsubPrivate = onSnapshot(
      privateQuery,
      (snap) => {
        setFsPrivateTickets(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PrivateTicket, 'id'>) }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'tickets_private');
      }
    );

    const aptQuery = isAdmin
      ? query(collection(db, 'appointments'), limit(100))
      : query(collection(db, 'appointments'), where('ownerId', '==', uid), limit(50));
    const unsubApts = onSnapshot(
      aptQuery,
      (snap) => {
        setFsAppointments(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Appointment, 'id'>) }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'appointments');
      }
    );

    return () => {
      unsubDepts();
      unsubBoard();
      unsubPrivate();
      unsubApts();
    };
  }, [authReady, user, isAdmin]);

  const isPreviewMode = !user;
  const departments = isPreviewMode ? previewDepts : fsDepartments;
  const boardTickets = isPreviewMode ? previewBoardTickets : fsBoardTickets;
  const privateTickets = isPreviewMode ? previewPrivateTickets : fsPrivateTickets;
  const appointments = isPreviewMode ? previewAppointments : fsAppointments;
  const currentUserId = user?.uid || 'preview_user';

  const myAppointments = useMemo(() => {
    if (isPreviewMode) {
      return previewAppointments.filter((a) => a.ownerId === 'preview_user');
    }
    return fsAppointments.filter((a) => a.ownerId === currentUserId);
  }, [isPreviewMode, previewAppointments, fsAppointments, currentUserId]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  const handleSubmitCheckIn = async (data: {
    department: Department;
    patientName: string;
    patientPhone: string;
    visitType: VisitType;
    priorityTier: PriorityTier;
    symptomCategory: string;
    triageNotes: string;
    appointmentSlot: string;
    appointmentIdToCheckIn?: string;
  }) => {
    if (isPreviewMode) {
      const ticketId = `prev_${Date.now()}`;
      const ticketCode = generateTicketCode(data.department.code, previewBoardTickets);
      const queueOrder = computeQueueOrder(data.priorityTier);
      const estimatedWaitMins = computeDepartmentWaitMins(
        data.department,
        previewBoardTickets,
        queueOrder
      );
      const newBoard: BoardTicket = {
        id: ticketId,
        ticketCode,
        departmentId: data.department.id,
        departmentName: data.department.name,
        priorityTier: data.priorityTier,
        status: 'waiting',
        assignedRoom: 'Pending',
        estimatedWaitMins,
        queueOrder,
        ownerId: 'preview_user',
        visibility: 'waiting_room',
      };
      const newPriv: PrivateTicket = {
        id: ticketId,
        ticketId,
        ticketCode,
        departmentId: data.department.id,
        patientName: data.patientName,
        patientPhone: data.patientPhone,
        visitType: data.visitType,
        symptomCategory: data.symptomCategory,
        triageNotes: data.triageNotes,
        appointmentSlot: data.appointmentSlot,
        ownerId: 'preview_user',
      };
      setPreviewBoardTickets((prev) => [...prev, newBoard]);
      setPreviewPrivateTickets((prev) => [...prev, newPriv]);
      if (data.appointmentIdToCheckIn) {
        setPreviewAppointments((prev) =>
          prev.map((a) =>
            a.id === data.appointmentIdToCheckIn
              ? { ...a, status: 'checked_in', ticketId }
              : a
          )
        );
      }
      return { ticketId, ticketCode };
    }

    return createPatientCheckIn({
      ...data,
      existingTickets: fsBoardTickets,
    });
  };

  const handleCancelOwnTicket = async (ticketId: string) => {
    if (isPreviewMode) {
      setPreviewBoardTickets((prev) =>
        prev.map((t) => (t.id === ticketId ? { ...t, status: 'cancelled' } : t))
      );
      return;
    }
    await cancelOwnTicket(ticketId);
  };

  const handleUpdateTicket = async (
    ticketId: string,
    updates: Partial<{
      status: TicketStatus;
      priorityTier: PriorityTier;
      assignedRoom: string;
      estimatedWaitMins: number;
    }>
  ) => {
    if (isPreviewMode) {
      setPreviewBoardTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId
            ? {
                ...t,
                ...updates,
                queueOrder: updates.priorityTier
                  ? computeQueueOrder(updates.priorityTier)
                  : t.queueOrder,
              }
            : t
        )
      );
      return;
    }
    await staffUpdateTicket(ticketId, updates);
  };

  const handleUpdateDepartment = async (
    departmentId: string,
    updates: {
      activeRooms?: number;
      avgConsultMins?: number;
      status?: DepartmentStatus;
    }
  ) => {
    if (isPreviewMode) {
      setPreviewDepts((prev) =>
        prev.map((d) => (d.id === departmentId ? { ...d, ...updates } : d))
      );
      return;
    }
    await staffUpdateDepartment(departmentId, updates);
  };

  const handleBookAppointment = async (params: {
    department: Department;
    dateStr: string;
    slotLabel: string;
    patientName: string;
    patientPhone: string;
    reason: string;
  }) => {
    if (isPreviewMode) {
      const newApt: Appointment = {
        id: `prev_apt_${Date.now()}`,
        departmentId: params.department.id,
        departmentName: params.department.name,
        dateStr: params.dateStr,
        slotLabel: params.slotLabel,
        patientName: params.patientName,
        patientPhone: params.patientPhone,
        reason: params.reason,
        status: 'confirmed',
        ticketId: '',
        ownerId: 'preview_user',
      };
      setPreviewAppointments((prev) => [newApt, ...prev]);
      return;
    }
    await createAppointmentRecord(params);
  };

  const handleCheckInAppointment = async (apt: Appointment) => {
    const dept = departments.find((d) => d.id === apt.departmentId);
    if (!dept) return;
    await handleSubmitCheckIn({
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
    setActiveView('waiting-room');
  };

  const handleCancelAppointment = async (appointmentId: string) => {
    if (isPreviewMode) {
      setPreviewAppointments((prev) =>
        prev.map((a) => (a.id === appointmentId ? { ...a, status: 'cancelled' } : a))
      );
      return;
    }
    await cancelAppointmentRecord(appointmentId);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Strictly 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-[#E2E8F0]">
        <div className="max-w-[1240px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveView('waiting-room')}
            className="text-xl font-bold tracking-tight font-display text-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer"
          >
            MedFlow
          </button>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
            {NAV_ITEMS.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#0F766E] text-[#0F172A]'
                      : 'border-transparent text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('check-in')}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Check In Patient
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-[#F1F5F9] px-4 py-2 flex items-center gap-2 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#F0FDFA] text-[#0F766E]'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Workspace Sync & Role Toolbar */}
      <div className="bg-[#F1F5F9]/70 border-b border-[#E2E8F0]">
        <div className="max-w-[1240px] mx-auto px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          {isPreviewMode ? (
            <div className="text-[#475569]">
              Interactive Preview Mode · Sign in with Google to save live hospital records and sync across terminals
            </div>
          ) : (
            <div className="text-[#334155] flex flex-wrap items-center gap-2">
              <span className="font-medium text-[#0F766E]">Live Sync Active</span>
              <span aria-hidden="true">·</span>
              <span>{user.email}</span>
              <span aria-hidden="true">·</span>
              <span>{isAdmin ? 'Staff Coordinator Access' : 'Patient Portal Access'}</span>
            </div>
          )}

          <div className="flex items-center gap-3 shrink-0">
            {authError && <span className="text-[#DC2626]">{authError}</span>}
            {!isPreviewMode && isAdmin && departments.length === 0 && !loadingLive && (
              <button
                type="button"
                onClick={() => void seedHospitalEnvironment()}
                className="px-3 py-1 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                Load Sample Hospital Queue
              </button>
            )}
            {isPreviewMode ? (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-[#0F766E]" />
                Sign In with Google
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-[#475569] bg-white border border-[#E2E8F0] hover:text-[#0F172A] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Viewport */}
      <main className="flex-1 max-w-[1240px] w-full mx-auto px-6 py-8">
        {!isPreviewMode && loadingLive ? (
          <div className="space-y-6">
            <div className="h-20 bg-white border border-[#E2E8F0] rounded-xl animate-pulse" />
            <div className="h-56 bg-white border border-[#E2E8F0] rounded-xl animate-pulse" />
            <div className="h-64 bg-white border border-[#E2E8F0] rounded-xl animate-pulse" />
          </div>
        ) : !isPreviewMode && departments.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
            <h1 className="text-xl font-semibold text-[#0F172A]">
              Initialize Hospital Departments
            </h1>
            <p className="text-sm text-[#475569]">
              Your live Firestore hospital workspace is connected. Load the initial department directory and sample queue to begin triaging patients.
            </p>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => void seedHospitalEnvironment()}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg transition-colors cursor-pointer"
              >
                Load Sample Hospital Queue
              </button>
            ) : (
              <p className="text-xs text-[#64748B]">
                Signed in as patient. Please wait for hospital staff ({BOOTSTRAP_ADMIN_EMAIL}) to initialize clinical departments.
              </p>
            )}
          </div>
        ) : (
          <>
            {activeView === 'waiting-room' && (
              <WaitingRoomView
                departments={departments}
                tickets={boardTickets}
                currentUserId={currentUserId}
                onGoToCheckIn={() => setActiveView('check-in')}
                onCancelOwnTicket={handleCancelOwnTicket}
              />
            )}
            {activeView === 'check-in' && (
              <CheckInView
                departments={departments}
                tickets={boardTickets}
                myAppointments={myAppointments}
                onSubmitCheckIn={handleSubmitCheckIn}
                onViewQueueBoard={() => setActiveView('waiting-room')}
              />
            )}
            {activeView === 'appointments' && (
              <AppointmentsView
                departments={departments}
                tickets={boardTickets}
                appointments={appointments}
                onBookAppointment={handleBookAppointment}
                onCheckInAppointment={handleCheckInAppointment}
                onCancelAppointment={handleCancelAppointment}
              />
            )}
            {activeView === 'staff-desk' && (
              <StaffConsoleView
                isAuthorizedStaff={isAdmin}
                isPreviewMode={isPreviewMode}
                departments={departments}
                boardTickets={boardTickets}
                privateTickets={privateTickets}
                onSignIn={() => void handleSignIn()}
                onSeedHospital={seedHospitalEnvironment}
                onUpdateTicket={handleUpdateTicket}
                onUpdateDepartment={handleUpdateDepartment}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-[#E2E8F0] bg-white mt-auto">
        <div className="max-w-[1240px] mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64748B]">
          <span>MedFlow Smart Hospital Queue &amp; Clinical Triage</span>
          <span>Zero-PII Lobby Display · Priority-Weighted Routing</span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
