// Every Lucide icon the design uses, under the name of what it does. Import icons from here, so
// the set stays the one in the screens. Each comes from its own file: the package itself, or its
// 'icons' folder, would put all 2,000 and more into every build (lint refuses both).
// (Icons identified from the inline SVGs in mf/.../screens/html.)
import ArrowDown from 'lucide-react-native/icons/arrow-down';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import Ban from 'lucide-react-native/icons/ban';
import Bell from 'lucide-react-native/icons/bell';
import BellOff from 'lucide-react-native/icons/bell-off';
import CalendarDays from 'lucide-react-native/icons/calendar-days';
import CameraOff from 'lucide-react-native/icons/camera-off';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import CircleExclamationPoint from 'lucide-react-native/icons/circle-exclamation-point';
import CircleHelp from 'lucide-react-native/icons/circle-help';
import Clock from 'lucide-react-native/icons/clock';
import Contrast from 'lucide-react-native/icons/contrast';
import Copy from 'lucide-react-native/icons/copy';
import Ellipsis from 'lucide-react-native/icons/ellipsis';
import ExternalLink from 'lucide-react-native/icons/external-link';
import Eye from 'lucide-react-native/icons/eye';
import EyeOff from 'lucide-react-native/icons/eye-off';
import Flag from 'lucide-react-native/icons/flag';
import Flashlight from 'lucide-react-native/icons/flashlight';
import FlashlightOff from 'lucide-react-native/icons/flashlight-off';
import Hand from 'lucide-react-native/icons/hand';
import Handshake from 'lucide-react-native/icons/handshake';
import Inbox from 'lucide-react-native/icons/inbox';
import List from 'lucide-react-native/icons/list';
import Lock from 'lucide-react-native/icons/lock';
import LogOut from 'lucide-react-native/icons/log-out';
import Mail from 'lucide-react-native/icons/mail';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import Mic from 'lucide-react-native/icons/mic';
import Moon from 'lucide-react-native/icons/moon';
import Pencil from 'lucide-react-native/icons/pencil';
import Plus from 'lucide-react-native/icons/plus';
import QrCode from 'lucide-react-native/icons/qr-code';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import ScanLine from 'lucide-react-native/icons/scan-line';
import Search from 'lucide-react-native/icons/search';
import Send from 'lucide-react-native/icons/send';
import Settings from 'lucide-react-native/icons/settings';
import Share2 from 'lucide-react-native/icons/share-2';
import Sparkles from 'lucide-react-native/icons/sparkles';
import Square from 'lucide-react-native/icons/square';
import Sun from 'lucide-react-native/icons/sun';
import SunMoon from 'lucide-react-native/icons/sun-moon';
import Trash2 from 'lucide-react-native/icons/trash-2';
import User from 'lucide-react-native/icons/user';
import UserMinus from 'lucide-react-native/icons/user-minus';
import Users from 'lucide-react-native/icons/users';
import WifiOff from 'lucide-react-native/icons/wifi-off';
import X from 'lucide-react-native/icons/x';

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
  /** Menu of a message: Copy. */
  copy: Copy,
  /** Menu of a message: Open link. */
  openLink: ExternalLink,
  /** "All people" pill. */
  allPeople: List,
  /** Offline banner. */
  offline: WifiOff,
  /** "Not sent.", and the icon of every line in `danger`. */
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
  /** A password field: show what was typed, and hide it again. */
  showPassword: Eye,
  hidePassword: EyeOff,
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
  /** DateField. */
  date: CalendarDays,
  /** TimeField. */
  time: Clock,
  /** Your profile: the row that opens Settings. */
  settings: Settings,
  /** A field that opens under itself: DateField, TimeField. */
  expand: ChevronDown,
  /** A thread scrolled up: back to its newest message. */
  newest: ArrowDown,
  /** A new chat: "Wave to Priya". */
  wave: Hand,
  /** Group chat menu: "People in this chat". */
  people: Users,
} as const;

export type IconName = keyof typeof icons;
