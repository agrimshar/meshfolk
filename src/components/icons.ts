// Every Lucide icon the design uses, under the name of what it does. Import icons from
// here, not from lucide-react-native, so the set stays the one in the screens.
// (Icons identified from the inline SVGs in mf/.../screens/html.)
import {
  ArrowLeft,
  Ban,
  Bell,
  BellOff,
  CameraOff,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Contrast,
  CircleExclamationPoint,
  CircleHelp,
  Clock,
  Ellipsis,
  Flag,
  Flashlight,
  FlashlightOff,
  Handshake,
  Inbox,
  List,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Mic,
  Moon,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  Share2,
  Sparkles,
  Square,
  Sun,
  SunMoon,
  Trash2,
  User,
  UserMinus,
  WifiOff,
  X,
} from 'lucide-react-native';

export const icons = {
  /** Tab: Network. */
  tabNetwork: Share2,
  /** Tab: Meet. */
  tabMeet: QrCode,
  /** Tab: Inbox. */
  tabInbox: Inbox,
  /** Back in a glass icon button: chats, onboarding, All people, Past requests. */
  back: ArrowLeft,
  /** Back as a plain chevron: Your profile, Connection profile, Introduced contact. */
  backChevron: ChevronLeft,
  /** Close a popup, the camera, clear the search, remove a tag. */
  close: X,
  /** Search bar. */
  search: Search,
  /** End of a plain list row (All people, chats, compact requests). */
  rowChevron: ChevronRight,
  /** More menu on a profile or a group chat. */
  more: Ellipsis,
  /** "Names stay private." caption. */
  private: Lock,
  /** Add chip ("+ Add"). */
  add: Plus,
  /** "Change avatar". */
  changeAvatar: RefreshCw,
  /** Edit your sentence; drafted text marker. */
  edit: Pencil,
  /** Sign out. */
  signOut: LogOut,
  /** Your profile: Appearance (System, Light, Dark). Not in the frames' icon set (handoff F1). */
  appearance: SunMoon,
  /** Your profile: the Appearance choices, one icon before each label (frame 2.5). */
  appearanceLight: Sun,
  appearanceDark: Moon,
  appearanceSystem: Contrast,
  /** Menu: Leave chat. */
  leaveChat: LogOut,
  /** Send a message; "Send to Sam". */
  send: Send,
  /** "Message" button; "Open group chat". */
  message: MessageCircle,
  /** "Scan" button. */
  scan: ScanLine,
  /** "Sam can introduce you" note card. */
  introduce: Share2,
  /** "Not connected yet" note card (scan each other's code). */
  notConnected: QrCode,
  /** Status pill: Accepted. */
  accepted: Check,
  /** Status pill: Waiting. */
  waiting: Clock,
  /** Menu: View profile. */
  viewProfile: User,
  /** Menu: Mute. */
  mute: BellOff,
  /** Menu: Unmute. */
  unmute: Bell,
  /** Menu: Report. */
  report: Flag,
  /** Menu: Block. */
  block: Ban,
  /** "All people" pill. */
  allPeople: List,
  /** Offline banner. */
  offline: WifiOff,
  /** "Not sent. Tap to try again." */
  notSent: CircleExclamationPoint,
  /** "Camera access is off". */
  cameraOff: CameraOff,
  /** AI behind the search: in the search bar, its panel and "Refining" (fixes handoff F8). */
  ai: Sparkles,
  /** Scan: the flashlight is off; a press turns it on (F11). */
  torchOff: FlashlightOff,
  /** Scan: the flashlight is on; a press turns it off. */
  torchOn: Flashlight,
  /** Voice input in a text field: MicButton at rest (fixes handoff F5). */
  mic: Mic,
  /** Stop voice input: MicButton while it listens. */
  stop: Square,
  /** Your profile: "Signed in with email" (fixes handoff F4; Google and Apple use their brand marks). */
  signInEmail: Mail,
  /** Your profile: "Delete account", in `error` (fixes handoff F4). */
  deleteAccount: Trash2,
  /** Direct chat menu: "Delete chat", in `error` (fixes handoff F14). */
  deleteChat: Trash2,
  /** Profile and direct chat menus: "Remove from network" (fixes handoff F20). */
  removeConnection: UserMinus,
  /** Report popup: "Report sent", in `accent` (fixes handoff F6). */
  reportSent: CircleCheck,
  /** Your profile: Replay tour (handoff F17). Not in the frames' icon set. */
  replayTour: CircleHelp,
  /** Meet: the Bump pill (bump handoff). Not in the frames' icon set. */
  bump: Handshake,
} as const;

export type IconName = keyof typeof icons;
