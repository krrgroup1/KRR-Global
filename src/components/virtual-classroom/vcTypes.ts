export type VcEducationLevel = 'nursery' | 'primary' | 'secondary';
export type VcBandwidthMode = 'standard' | 'low' | 'audio_only';
export type VcLanguage = 'en' | 'fr';

export interface VcSession {
  id: string;
  schoolId: string;
  educationLevelCode: VcEducationLevel | string;
  classLevelId: string;
  classLevelName: string;
  classSectionId: string;
  classSectionName: string;
  subjectId: string;
  subjectName: string;
  teacherUserId: string;
  teacherName: string;
  title: string;
  description: string;
  objectives: string;
  requiredMaterials: string;
  roomName: string;
  joinCode: string;
  scheduledStart: string;
  scheduledEnd: string;
  actualStartedAt: string | null;
  actualEndedAt: string | null;
  timezone: string;
  recurrenceRule: string;
  maxParticipants: number;
  waitingRoomEnabled: boolean;
  chatEnabled: boolean;
  studentMicAllowed: boolean;
  studentCamAllowed: boolean;
  studentScreenShareAllowed: boolean;
  recordingEnabled: boolean;
  isLocked: boolean;
  bandwidthMode: VcBandwidthMode;
  languageMode: 'en' | 'fr' | 'bilingual';
  minAttendanceMinutes: number;
  status: 'scheduled' | 'live' | 'paused' | 'ended' | 'canceled';
  activeStage: 'video' | 'screen' | 'whiteboard' | 'materials';
  activeBoardPageId: string;
  whiteboardEditors: string[];
  boardMode?: 'teacher_only' | 'collaborative' | 'read_only';
  timerEndAt?: string | null;
  timerLabel?: string;
  pinnedUserId?: string;
  myRoleInRoom?: 'host' | 'co_teacher' | 'student' | 'observer';
  roomType?: 'teacher_class' | 'student_study';
  totalParticipants?: number;
  onlineCount?: number;
  waitingCount?: number;
}

export interface VcParticipant {
  id: string;
  session_id: string;
  user_id: string;
  student_id: string;
  display_name: string;
  role_in_room: 'host' | 'co_teacher' | 'student' | 'observer';
  admission_status: 'waiting' | 'admitted' | 'removed' | 'banned';
  isOnline: boolean;
  isMutedByHost: boolean;
  isCamBlockedByHost: boolean;
  canDraw: boolean;
  canShareScreen: boolean;
  handRaised: boolean;
  hand_raised_at: string | null;
  current_breakout_id: string;
  first_joined_at: string | null;
  last_left_at: string | null;
  total_duration_seconds: number;
  reconnect_count: number;
  lateJoin: boolean;
  attendance_status: 'present' | 'late' | 'partial' | 'absent';
  engagement_events_count: number;
  connection_quality: string;
  guardian_consent_at: string | null;
  notes: string;
}

export type VcWbBackgroundType =
  | 'blank'
  | 'black'
  | 'grid'
  | 'dotted'
  | 'lined'
  | 'graph'
  | 'axis'
  | 'isometric'
  | 'tracing'
  | 'blueprint';

export type VcWbObjectType =
  | 'pen'
  | 'pencil'
  | 'highlighter'
  | 'marker'
  | 'calligraphy'
  | 'line'
  | 'arrow'
  | 'dimension'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'polygon'
  | 'angle'
  | 'text'
  | 'formula'
  | 'table'
  | 'sticky'
  | 'graph_plot'
  | 'image';

export interface VcWhiteboardObject {
  id: string;
  type: VcWbObjectType;
  color: string;
  fillColor?: string;
  opacity?: number;
  dashed?: boolean;
  rotation?: number;
  locked?: boolean;
  groupId?: string;
  width: number;
  points?: Array<{ x: number; y: number; p?: number }>;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  text?: string;
  imageUrl?: string;
  rows?: number;
  cols?: number;
  cells?: string[];
  expr?: string;
  angleDeg?: number;
  dimLabel?: string;
  scaleUnit?: string;
  fontSize?: number;
  createdBy?: string;
}

export interface VcWhiteboardPage {
  id: string;
  sessionId: string;
  pageIndex: number;
  title: string;
  backgroundType: VcWbBackgroundType;
  backgroundColor?: string;
  gridColor?: string;
  backgroundImageUrl?: string;
  objects: VcWhiteboardObject[];
  version: number;
  updatedBy?: string;
  updatedAt?: string;
}

export const VC_LABELS = {
  en: {
    virtualClassroom: 'Virtual Classroom',
    startInstant: 'Start Class Now',
    scheduleClass: 'Schedule Class',
    joinClass: 'Join Class',
    enterLiveClass: 'Enter Live Class',
    joinLiveNow: 'Join Live Now',
    startStudyRoom: 'Start Study Room',
    scheduleStudyRoom: 'Schedule Study Room',
    endStudyRoom: 'End Study Room',
    endClass: 'End Class',
    officialClass: 'Official Class',
    studentStudyRoom: 'Student Study Room',
    leaveClass: 'Leave',
    endForAll: 'End for All',
    live: 'Live',
    paused: 'Paused',
    scheduled: 'Scheduled',
    ended: 'Ended',
    canceled: 'Canceled',
    videoView: 'Cameras',
    screenShare: 'Share Screen',
    whiteboard: 'Whiteboard',
    materials: 'Materials',
    people: 'People',
    chat: 'Chat',
    polls: 'Polls & Quiz',
    breakouts: 'Groups',
    recordings: 'Recordings',
    raiseHand: 'Raise Hand',
    lowerHand: 'Lower Hand',
    lowerAllHands: 'Lower All',
    muteAll: 'Mute All',
    lockRoom: 'Lock Room',
    unlockRoom: 'Unlock Room',
    audioOnly: 'Audio Only (Low Data)',
    lowBandwidth: 'Low Bandwidth',
    standardVideo: 'Standard Video',
    micOn: 'Mic On',
    micOff: 'Mic Off',
    camOn: 'Camera On',
    camOff: 'Camera Off',
    waitingRoom: 'Waiting Room',
    admit: 'Admit',
    admitAll: 'Admit All',
    deny: 'Deny',
    remove: 'Remove',
    allowDraw: 'Allow Board',
    revokeDraw: 'Lock Board',
    boardTeacherOnly: 'Teacher Only',
    boardCollaborative: 'Collaborative',
    boardReadOnly: 'Read Only',
    requestUnmute: 'Ask Unmute',
    pinSpeaker: 'Spotlight',
    unpinSpeaker: 'Unpin',
    timer: 'Timer',
    stopwatch: 'Stopwatch',
    noClassesYet: 'No online classes scheduled yet.',
    preJoinTitle: 'Check Camera & Microphone',
    joinNowBtn: 'Enter Classroom',
    hostPermissions: 'Host Permissions',
    hidePanel: 'Hide Panel',
    showPanel: 'Panel',
    reconnecting: 'Reconnecting...',
    connected: 'Connected',
    refreshSync: 'Refresh & sync',
    directVideoMode: 'Direct Video (P2P)',
    livekitHdMode: 'LiveKit HD',
    boardChatMode: 'Board & Chat',
    waitingForOthers: 'Waiting for other participants to join...',
    waitingNoticeHost: 'student(s) waiting in the Waiting Room',
    classStartedBanner: 'Live Class Started!',
    selectStudentsOptional: 'Invite Specific Students (optional — leave empty to invite entire selected class)',
    allClassStudents: 'All students in selected class',
    reschedule: 'Reschedule',
    attendance: 'Attendance',
    recordAndShare: 'Record & Share',
    cancel: 'Cancel',
    saveChanges: 'Save Changes',
    waitingForHost: 'Waiting for host to start',
    waitingForTeacher: 'Waiting for teacher to start',
    backToPortal: 'Back to Portal',
    classEndedTitle: 'This Class Has Ended',
    classEndedDesc: 'The host has ended this virtual lesson. Attendance has been recorded.',
    removedTitle: 'Removed from Classroom',
    removedDesc: 'The host has ended your access to this session.',
    liveDrawing: 'writing...',
    noScreenShared: 'No screen is currently being shared.',
    screenShareHint: 'Click Share Screen below to present slides, PDFs, or exercises. Tab audio depends on browser support.',
    showCameras: 'Show Cameras',
    hideCameras: 'Hide Cameras',
    handQueue: 'Hand Queue',
    allowSpeak: 'Allow Speak',
    noMessagesYet: 'No messages yet.',
    everyone: 'Everyone',
    typeMessage: 'Type a message...',
    chatPaused: 'Chat paused by host',
    liveNowTab: 'Live Now',
    scheduledTab: 'Scheduled',
    pastTab: 'Past',
    savedBoardsTab: 'Saved Whiteboards',
    analyticsTab: 'Analytics',
    policyTab: 'School Policy',
  },
  fr: {
    virtualClassroom: 'Classe Virtuelle',
    startInstant: 'Démarrer le cours',
    scheduleClass: 'Planifier un cours',
    joinClass: 'Rejoindre',
    enterLiveClass: 'Entrer dans le cours',
    joinLiveNow: 'Rejoindre en direct',
    startStudyRoom: "Démarrer salle d'étude",
    scheduleStudyRoom: "Planifier salle d'étude",
    endStudyRoom: "Terminer salle d'étude",
    endClass: 'Terminer le cours',
    officialClass: 'Cours officiel',
    studentStudyRoom: "Salle d'étude élèves",
    leaveClass: 'Quitter',
    endForAll: 'Terminer pour tous',
    live: 'En direct',
    paused: 'En pause',
    scheduled: 'Planifié',
    ended: 'Terminé',
    canceled: 'Annulé',
    videoView: 'Caméras',
    screenShare: "Partager l'écran",
    whiteboard: 'Tableau blanc',
    materials: 'Supports',
    people: 'Participants',
    chat: 'Discussion',
    polls: 'Sondages & Quiz',
    breakouts: 'Groupes',
    recordings: 'Enregistrements',
    raiseHand: 'Lever la main',
    lowerHand: 'Baisser la main',
    lowerAllHands: 'Tout baisser',
    muteAll: 'Tout couper',
    lockRoom: 'Verrouiller',
    unlockRoom: 'Déverrouiller',
    audioOnly: 'Audio seul (Éco-data)',
    lowBandwidth: 'Faible débit',
    standardVideo: 'Vidéo standard',
    micOn: 'Micro actif',
    micOff: 'Micro coupé',
    camOn: 'Caméra active',
    camOff: 'Caméra coupée',
    waitingRoom: "Salle d'attente",
    admit: 'Admettre',
    admitAll: 'Tout admettre',
    deny: 'Refuser',
    remove: 'Retirer',
    allowDraw: 'Autoriser tableau',
    revokeDraw: 'Bloquer tableau',
    boardTeacherOnly: 'Prof. seul',
    boardCollaborative: 'Collaboratif',
    boardReadOnly: 'Lecture seule',
    requestUnmute: 'Demander micro',
    pinSpeaker: 'Épingler',
    unpinSpeaker: 'Détacher',
    timer: 'Minuteur',
    stopwatch: 'Chrono',
    noClassesYet: 'Aucun cours en ligne planifié pour le moment.',
    preJoinTitle: 'Vérifier caméra et micro',
    joinNowBtn: 'Entrer en classe',
    hostPermissions: "Contrôles de l'hôte",
    hidePanel: 'Masquer',
    showPanel: 'Panneau',
    reconnecting: 'Reconnexion...',
    connected: 'Connecté',
    refreshSync: 'Actualiser / synchroniser',
    directVideoMode: 'Vidéo directe (P2P)',
    livekitHdMode: 'LiveKit HD',
    boardChatMode: 'Tableau & Chat',
    waitingForOthers: 'En attente des autres participants...',
    waitingNoticeHost: "élève(s) en attente dans la salle d'attente",
    classStartedBanner: 'Cours en direct démarré !',
    selectStudentsOptional: 'Inviter des élèves précis (facultatif — vide = toute la classe sélectionnée)',
    allClassStudents: 'Tous les élèves de la classe sélectionnée',
    reschedule: 'Replanifier',
    attendance: 'Présences',
    recordAndShare: 'Enregistrer & partager',
    cancel: 'Annuler',
    saveChanges: 'Enregistrer',
    waitingForHost: "En attente du démarrage par l'hôte",
    waitingForTeacher: 'En attente du démarrage par le professeur',
    backToPortal: 'Retour au portail',
    classEndedTitle: 'Ce cours est terminé',
    classEndedDesc: "L'hôte a mis fin à cette leçon virtuelle. Les présences ont été enregistrées.",
    removedTitle: 'Retiré de la classe',
    removedDesc: "L'hôte a retiré votre accès à cette session.",
    liveDrawing: 'écrit...',
    noScreenShared: "Aucun écran n'est partagé actuellement.",
    screenShareHint: "Cliquez sur Partager l'écran ci-dessous pour présenter vos diapositives, PDF ou exercices.",
    showCameras: 'Afficher caméras',
    hideCameras: 'Masquer caméras',
    handQueue: 'Mains levées',
    allowSpeak: 'Laisser parler',
    noMessagesYet: 'Aucun message pour le moment.',
    everyone: 'Tout le monde',
    typeMessage: 'Écrire un message...',
    chatPaused: "Discussion suspendue par l'hôte",
    liveNowTab: 'En direct',
    scheduledTab: 'Planifiés',
    pastTab: 'Passés',
    savedBoardsTab: 'Tableaux sauvegardés',
    analyticsTab: 'Statistiques',
    policyTab: 'Politique école',
  },
};

export function getLevelTheme(level: string) {
  switch (level) {
    case 'nursery':
      return {
        labelEn: 'Nursery',
        labelFr: 'Maternelle',
        badge: 'bg-amber-100 text-amber-900 border-amber-300',
        btnSize: 'min-h-[52px] text-base px-5',
        accent: 'bg-amber-600 hover:bg-amber-700',
      };
    case 'primary':
      return {
        labelEn: 'Primary',
        labelFr: 'Primaire',
        badge: 'bg-emerald-100 text-emerald-900 border-emerald-300',
        btnSize: 'min-h-[46px] text-sm px-4',
        accent: 'bg-emerald-700 hover:bg-emerald-800',
      };
    default:
      return {
        labelEn: 'Secondary',
        labelFr: 'Secondaire',
        badge: 'bg-blue-100 text-blue-900 border-blue-300',
        btnSize: 'min-h-[40px] text-xs px-3.5',
        accent: 'bg-blue-700 hover:bg-blue-800',
      };
  }
}
