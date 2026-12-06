# Screens

64 screens at 390 by 844. Each has a picture in `png/` and a static HTML reference in `html/` (open it in a browser; links between screens work). The HTML is a visual reference, not code to port: rebuild each screen in React Native from the design system.

"Goes to" lists every screen a tap on this one can open in the prototype.


## Onboarding

| # | Screen | Files | Goes to |
|---|---|---|---|
| 01 | Sign in | `png/01-Main.png`, `html/Main.html` | Onboarding: first name (02) |
| 02 | Onboarding: first name | `png/02-OnbName.png`, `html/OnbName.html` | Sign in (01), Onboarding: one sentence (03) |
| 03 | Onboarding: one sentence | `png/03-OnbBio.png`, `html/OnbBio.html` | Onboarding: first name (02), Onboarding: tags (04) |
| 04 | Onboarding: tags | `png/04-OnbTags.png`, `html/OnbTags.html` | Meet: first run (05), Onboarding: one sentence (03) |
| 05 | Meet: first run | `png/05-MeetFirst.png`, `html/MeetFirst.html` | Inbox: mutual (22), Meet (15), Network (06), Scan (16) |

## Network, search and profiles

| # | Screen | Files | Goes to |
|---|---|---|---|
| 06 | Network | `png/06-Network.png`, `html/Network.html` | Inbox: mutual (22), Meet (15), All people (08), Connection profile (11), Your profile (14) |
| 07 | Network: 100 people | `png/07-NetworkMany.png`, `html/NetworkMany.html` | Inbox: mutual (22), Meet (15), Network (06), All people (08), Connection profile (11), Your profile (14) |
| 08 | All people | `png/08-People.png`, `html/People.html` | Inbox: mutual (22), Meet (15), Network (06), Network: 100 people (07), Connection profile, from All people (12) |
| 09 | Network: empty | `png/09-NetworkEmpty.png`, `html/NetworkEmpty.html` | Inbox: mutual (22), Meet (15), Network (06), Your profile (14) |
| 10 | Search: direct match | `png/10-SearchDirect.png`, `html/SearchDirect.html` | Ask for an introduction (20), Direct chat (13), Inbox: mutual (22), Meet (15), Network (06), Connection profile (11) |
| 11 | Connection profile | `png/11-PersonSheet.png`, `html/PersonSheet.html` | Ask for an introduction (20), Direct chat (13), Profile: more (38), Search: direct match (10) |
| 12 | Connection profile, from All people | `png/12-PersonFromPeople.png`, `html/PersonFromPeople.html` | Ask for an introduction (20), Direct chat (13), All people (08), Profile: more (38) |
| 13 | Direct chat | `png/13-DirectChat.png`, `html/DirectChat.html` | Network (06) |
| 14 | Your profile | `png/14-Tags.png`, `html/Tags.html` | Your profile: add a tag (44), Your profile: change avatar (43), Your profile: edit your sentence (45), Sign in (01), Network (06) |

## Meet

| # | Screen | Files | Goes to |
|---|---|---|---|
| 15 | Meet | `png/15-Meet.png`, `html/Meet.html` | Inbox: mutual (22), Network (06), Scan (16) |
| 16 | Scan | `png/16-Scan.png`, `html/Scan.html` | Connected (17), Meet (15) |
| 17 | Connected | `png/17-Connected.png`, `html/Connected.html` | Direct chat: first hello (18), Inbox: mutual (22), Meet (15), Network (06), Scan (16) |
| 18 | Direct chat: first hello | `png/18-HelloChat.png`, `html/HelloChat.html` | Meet (15) |

## Asking for an introduction

| # | Screen | Files | Goes to |
|---|---|---|---|
| 19 | Search: introduction | `png/19-SearchIntro.png`, `html/SearchIntro.html` | Ask for an introduction (20), Inbox: mutual (22), Meet (15), Network (06) |
| 20 | Ask for an introduction | `png/20-AskSheet.png`, `html/AskSheet.html` | Inbox: mutual (22), Inbox: requester, waiting (21), Meet (15), Network (06), Search: introduction (19) |
| 21 | Inbox: requester, waiting | `png/21-InboxWaiting.png`, `html/InboxWaiting.html` | Inbox: mutual (22), Inbox: chats (31), Meet (15), Network (06) |

## Vouching, answering and chats

| # | Screen | Files | Goes to |
|---|---|---|---|
| 22 | Inbox: mutual | `png/22-Inbox.png`, `html/Inbox.html` | Inbox: chats (31), Meet (15), Network (06), Vouch: confirm (23) |
| 23 | Vouch: confirm | `png/23-VouchConfirm.png`, `html/VouchConfirm.html` | Inbox: mutual (22), Inbox: chats (31), Inbox: target (24), Meet (15), Network (06) |
| 24 | Inbox: target | `png/24-InboxPriya.png`, `html/InboxPriya.html` | Group chat (26), Ignore: confirm (25), Inbox: mutual (22), Inbox: chats (31), Meet (15), Network (06) |
| 25 | Ignore: confirm | `png/25-IgnoreConfirm.png`, `html/IgnoreConfirm.html` | Group chat (26), Inbox: mutual (22), Inbox: chats (31), Inbox: empty (29), Inbox: target (24), Meet (15), Network (06) |
| 26 | Group chat | `png/26-GroupChat.png`, `html/GroupChat.html` | Group chat: more (41), Inbox: target (24), Introduced contact (27) |
| 27 | Introduced contact | `png/27-IntroProfile.png`, `html/IntroProfile.html` | Group chat (26) |
| 28 | Inbox: requester, after | `png/28-InboxDone.png`, `html/InboxDone.html` | Group chat: requester (33), Inbox: mutual (22), Inbox: chats (31), Meet (15), Network (06) |
| 29 | Inbox: empty | `png/29-InboxEmpty.png`, `html/InboxEmpty.html` | Inbox: mutual (22), Inbox: no chats (32), Meet (15), Network (06) |
| 30 | Inbox: many requests | `png/30-InboxBusy.png`, `html/InboxBusy.html` | Inbox: mutual (22), Inbox: chats (31), Meet (15), Network (06), Past requests (46), Vouch: confirm (23) |
| 31 | Inbox: chats | `png/31-InboxChats.png`, `html/InboxChats.html` | Direct chat (13), Group chat: requester (33), Inbox: mutual (22), Inbox: requester, after (28), Meet (15), Network (06) |
| 32 | Inbox: no chats | `png/32-InboxChatsEmpty.png`, `html/InboxChatsEmpty.html` | Inbox: mutual (22), Inbox: empty (29), Meet (15), Network (06) |
| 33 | Group chat: requester | `png/33-GroupChatAgrim.png`, `html/GroupChatAgrim.html` | Group chat: more, requester (42), Inbox: chats (31), Introduced contact: requester (34) |
| 34 | Introduced contact: requester | `png/34-IntroPriya.png`, `html/IntroPriya.html` | Group chat: requester (33) |

## First-time tips

| # | Screen | Files | Goes to |
|---|---|---|---|
| 35 | Tip: Network | `png/35-TipNetwork.png`, `html/TipNetwork.html` | Inbox: mutual (22), Meet (15), Network (06), All people (08), Connection profile (11), Your profile (14) |
| 36 | Tip: Meet | `png/36-TipMeet.png`, `html/TipMeet.html` | Inbox: mutual (22), Meet (15), Network (06), Scan (16) |
| 37 | Tip: Inbox | `png/37-TipInbox.png`, `html/TipInbox.html` | Group chat (26), Ignore: confirm (25), Inbox: mutual (22), Inbox: chats (31), Inbox: target (24), Meet (15), Network (06) |

## Your profile and safety

| # | Screen | Files | Goes to |
|---|---|---|---|
| 38 | Profile: more | `png/38-ProfileMenu.png`, `html/ProfileMenu.html` | Ask for an introduction (20), Block: confirm (40), Direct chat (13), Connection profile (11), Report (39), Search: direct match (10) |
| 39 | Report | `png/39-ReportSheet.png`, `html/ReportSheet.html` | Ask for an introduction (20), Direct chat (13), All people (08), Connection profile (11), Profile: more (38), Search: direct match (10) |
| 40 | Block: confirm | `png/40-BlockConfirm.png`, `html/BlockConfirm.html` | Ask for an introduction (20), Direct chat (13), All people (08), Connection profile (11), Profile: more (38), Search: direct match (10) |
| 41 | Group chat: more | `png/41-ChatMenu.png`, `html/ChatMenu.html` | Group chat (26), Inbox: target (24), Introduced contact (27), Report (39) |
| 42 | Group chat: more, requester | `png/42-ChatMenuAgrim.png`, `html/ChatMenuAgrim.html` | Group chat: requester (33), Inbox: chats (31), Introduced contact: requester (34), Report (39) |
| 43 | Your profile: change avatar | `png/43-AvatarPicker.png`, `html/AvatarPicker.html` | Your profile: add a tag (44), Your profile: edit your sentence (45), Sign in (01), Network (06), Your profile (14) |
| 44 | Your profile: add a tag | `png/44-AddTag.png`, `html/AddTag.html` | Your profile: change avatar (43), Your profile: edit your sentence (45), Sign in (01), Network (06), Your profile (14) |
| 45 | Your profile: edit your sentence | `png/45-EditSentence.png`, `html/EditSentence.html` | Your profile: add a tag (44), Your profile: change avatar (43), Sign in (01), Network (06), Your profile (14) |
| 46 | Past requests | `png/46-PastRequests.png`, `html/PastRequests.html` | Group chat: requester (33), Inbox: mutual (22), Inbox: many requests (30), Meet (15), Network (06) |

## When something goes wrong

| # | Screen | Files | Goes to |
|---|---|---|---|
| 47 | Scan: no camera access | `png/47-CameraOff.png`, `html/CameraOff.html` | Meet (15), Scan (16) |
| 48 | Scan: code expired | `png/48-ScanExpired.png`, `html/ScanExpired.html` | Connected (17), Meet (15), Scan (16) |
| 49 | Direct chat: not sent | `png/49-MessageFailed.png`, `html/MessageFailed.html` | Direct chat (13), Network (06) |
| 50 | Inbox: offline | `png/50-Offline.png`, `html/Offline.html` | Group chat (26), Ignore: confirm (25), Inbox: mutual (22), Inbox: chats (31), Inbox: target (24), Meet (15), Network (06) |

## Dark mode

| # | Screen | Files | Goes to |
|---|---|---|---|
| 51 | Dark: Sign in | `png/51-MainDark.png`, `html/MainDark.html` | Onboarding: first name (02) |
| 52 | Dark: Network | `png/52-NetworkDark.png`, `html/NetworkDark.html` | Inbox: mutual (22), Dark: Meet (54), All people (08), Dark: Connection profile (60), Dark: Your profile (62) |
| 53 | Dark: Search: direct match | `png/53-SearchDirectDark.png`, `html/SearchDirectDark.html` | Dark: Ask for an introduction (61), Direct chat (13), Inbox: mutual (22), Dark: Meet (54), Dark: Network (52), Dark: Connection profile (60) |
| 54 | Dark: Meet | `png/54-MeetDark.png`, `html/MeetDark.html` | Inbox: mutual (22), Dark: Network (52), Scan (16) |
| 55 | Dark: Connected | `png/55-ConnectedDark.png`, `html/ConnectedDark.html` | Direct chat: first hello (18), Inbox: mutual (22), Dark: Meet (54), Dark: Network (52), Scan (16) |
| 56 | Dark: Inbox: target | `png/56-InboxPriyaDark.png`, `html/InboxPriyaDark.html` | Dark: Group chat (57), Ignore: confirm (25), Inbox: mutual (22), Inbox: chats (31), Dark: Meet (54), Dark: Network (52) |
| 57 | Dark: Group chat | `png/57-GroupChatDark.png`, `html/GroupChatDark.html` | Group chat: more (41), Dark: Inbox: target (56), Dark: Introduced contact (63) |
| 58 | Dark: Inbox: empty | `png/58-InboxEmptyDark.png`, `html/InboxEmptyDark.html` | Inbox: mutual (22), Dark: Inbox: no chats (64), Dark: Meet (54), Dark: Network (52) |
| 59 | Dark: Network: empty | `png/59-NetworkEmptyDark.png`, `html/NetworkEmptyDark.html` | Inbox: mutual (22), Dark: Meet (54), Dark: Network (52), Dark: Your profile (62) |
| 60 | Dark: Connection profile | `png/60-PersonSheetDark.png`, `html/PersonSheetDark.html` | Dark: Ask for an introduction (61), Direct chat (13), Profile: more (38), Dark: Search: direct match (53) |
| 61 | Dark: Ask for an introduction | `png/61-AskSheetDark.png`, `html/AskSheetDark.html` | Inbox: mutual (22), Inbox: requester, waiting (21), Dark: Meet (54), Dark: Network (52), Search: introduction (19) |
| 62 | Dark: Your profile | `png/62-TagsDark.png`, `html/TagsDark.html` | Your profile: add a tag (44), Your profile: change avatar (43), Your profile: edit your sentence (45), Dark: Sign in (51), Dark: Network (52) |
| 63 | Dark: Introduced contact | `png/63-IntroProfileDark.png`, `html/IntroProfileDark.html` | Dark: Group chat (57) |
| 64 | Dark: Inbox: no chats | `png/64-InboxChatsEmptyDark.png`, `html/InboxChatsEmptyDark.html` | Inbox: mutual (22), Dark: Inbox: empty (58), Dark: Meet (54), Dark: Network (52) |
