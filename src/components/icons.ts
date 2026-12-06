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
  CircleExclamationPoint,
  Clock,
  Ellipsis,
  Flag,
  Inbox,
  List,
  Lock,
  LogOut,
  MessageCircle,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  Share2,
  User,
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
} as const;

export type IconName = keyof typeof icons;
