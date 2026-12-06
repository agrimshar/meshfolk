// The words of the Terms and Privacy Policy pages (not drawn in the frames). Data only: replace
// the text here and the screens follow. copy.test.ts checks every page for banned words, em
// dashes and empty parts.
//
// Every statement is true to the app as built (December 2026). The facts come from
// supabase/migrations/, supabase/functions/ai/, src/lib/ and package.json. Change a line when
// the behaviour it describes changes.

/** A paragraph, or a list of short items (each shown with a dot). */
export type LegalBlock = string | { list: readonly string[] };

export type LegalSection = {
  /** A heading for screen readers too (role header). */
  heading: string;
  blocks: readonly LegalBlock[];
};

export type LegalPage = {
  /** The link words on Sign in (01-Main): "Terms", "Privacy Policy". */
  title: string;
  /** Shown as "Last updated <date>" under the title. Change it with the text. */
  lastUpdated: string;
  /** Paragraphs under the title, before the first heading. */
  intro: readonly string[];
  sections: readonly LegalSection[];
};

export const legalCopy = {
  back: 'Back',
  updatedLabel: 'Last updated',
} as const;

export const termsPage: LegalPage = {
  title: 'Terms',
  lastUpdated: 'December 6, 2026',
  intro: [
    'These are the rules for using meshfolk. By continuing past Sign in, you agree to them. The Privacy Policy says what the app stores and who can see it.',
  ],
  sections: [
    {
      heading: 'What meshfolk is',
      blocks: [
        'This app helps you meet people in person, then reach the people they know, with a vouch. You connect face to face, by scanning a live code or by bumping phones. When you need help, you ask a connection. They choose whom to introduce and vouch for you, and that person accepts or ignores.',
        "The app does not check who people are or what they say about themselves. A connection shows only that one of you scanned the other's live code, or that your two phones felt a bump at the same moment. Use your own judgement when you meet someone.",
      ],
    },
    {
      heading: 'Your account',
      blocks: [
        {
          list: [
            'Sign in with Apple, Google, or email and password. Use the same way each time. Another way can make a second account.',
            'Use your own first name. Do not pretend to be someone else.',
            'Your sentence and your tags say what people can come to you for. Keep them honest.',
            'Keep your sign-in details to yourself.',
            'You can delete your account at any time in the app. It takes effect at once and cannot be undone. The Privacy Policy says what it deletes.',
          ],
        },
      ],
    },
    {
      heading: 'Connecting',
      blocks: [
        {
          list: [
            'Connect only with people you meet in person.',
            'Show your code only to the person in front of you. Do not post it or send a picture of it.',
            'One scan connects you both. A code opened as a link asks first, and connects only when you tap Connect.',
            'A bump connects you both when you each tap Bump and then bump fists, phone in hand. The app pairs two bumps by time only, so bump only with the person in front of you.',
          ],
        },
      ],
    },
    {
      heading: 'Introductions and vouches',
      blocks: [
        {
          list: [
            'Ask for an introduction when you need help, and say plainly what you need.',
            'Vouch only for people you know. You can introduce someone to up to three people at once. Each of them reads your note to them, and it becomes the first message in their group chat.',
            'You can pass on a request, ignore an introduction, or cancel your own request while it waits, without giving a reason. The others see only that the request closed.',
            'You can ask each connection once at a time, and again 12 hours after your last ask. You can have 5 requests open, and make 10 in a day.',
            "An introduced person is not a full connection and cannot vouch onward. To connect fully, meet and scan each other's code, or bump phones.",
            'The AI helper can draft an ask or a note. Read the draft and change it as you like. You send it, so it is yours.',
          ],
        },
      ],
    },
    {
      heading: 'How to behave',
      blocks: [
        {
          list: [
            'Do not harass or threaten anyone.',
            'Do not send spam or scams.',
            'Do not try to find out who someone knows, or who was chosen for an introduction. The app keeps that private on purpose.',
            'Do not use scripts or bots. The app limits how many requests, messages, reports and blocks one person can send.',
          ],
        },
      ],
    },
    {
      heading: 'What you write',
      blocks: [
        {
          list: [
            'What you write is yours: your sentence, tags, asks, notes and messages.',
            'The app stores it and shows it only to the people the Privacy Policy describes. A message goes to everyone in that chat.',
            'You cannot edit or delete one message after you send it. Deleting your account deletes all of them.',
          ],
        },
      ],
    },
    {
      heading: 'Blocking and reporting',
      blocks: [
        {
          list: [
            'You can block anyone, at any time. They are not told. They leave your network, open requests between you close, and they can no longer message you, ask you for introductions or see you in search.',
            "Unblocking does not bring the connection back. You need to scan each other's code or bump phones again.",
            'Report anyone who breaks these rules. They are not told who reported. Only the meshfolk team sees a report.',
            'Leaving a group chat is final. The others see that you left.',
          ],
        },
      ],
    },
    {
      heading: 'Changes to these terms',
      blocks: ['The date at the top shows when these terms last changed.'],
    },
  ],
};

export const privacyPage: LegalPage = {
  title: 'Privacy Policy',
  lastUpdated: 'December 6, 2026',
  intro: [
    'This page says what meshfolk stores, who can see it, and what stays on your phone. It covers the app on iPhone, Android and the web.',
  ],
  sections: [
    {
      heading: 'In short',
      blocks: [
        {
          list: [
            'There is no public page about you, no public list of your connections and no directory.',
            'Your first name and picture are shown only to your connections, and to the people in an introduction you are part of. Your tags are shown to them too. Other people see your tags only without your name, as "Who can see what" says.',
            'Your one sentence is shown only to people you met in person.',
            'Blocking and reporting are silent. The other person is never told.',
            'The app shows no ads and contains no analytics or ad tracking code.',
            'You can delete your account and your data in the app, at any time.',
          ],
        },
      ],
    },
    {
      heading: 'What meshfolk stores',
      blocks: [
        'To run your network, the app stores:',
        {
          list: [
            'Your sign-in identity. Supabase Auth, the sign-in service the app uses, keeps your email address and the way you sign in: Apple, Google, or email and password. For a password it keeps only a one-way hash, never the password itself.',
            'If you sign in with Google, Supabase Auth also keeps the details Google sends, such as your name. If you sign in with Apple, the name Apple sends stays on your phone, to fill in your first name, until you finish signing up.',
            'Your first name, the monster picture you chose, your one sentence and your tags.',
            'Your connections: who they are, whether you met in person or were introduced, who introduced you, and when.',
            'Introduction requests: who asked whom, the ask and its tags, each person chosen with their vouch note and their answer, who cancelled or closed it, and each step with its time.',
            'Chats: who is in each chat, every message and when it was sent, when you last read each chat, whether you muted it, whether you left, and when you last deleted a direct chat from your view.',
            'Blocks and reports: who you blocked and when, and each report you send, with its reason and your note.',
            'Bumps: the time each of your bumps reached the server and, when it found a match, who it matched. "Bumping phones" says how long.',
            'Small records that keep the app running: a one-way hash of each code you show on Meet, alerts that tell your phone about a new connection or request (ids only, no names and no text), the first-time tips you closed, when you finished or skipped the guided tour, and the times of your recent blocks and AI helper calls, which the app counts to apply limits.',
          ],
        },
        'Your email address is never shown to other people.',
      ],
    },
    {
      heading: 'Who can see what',
      blocks: [
        {
          list: [
            'People you met in person see your first name, picture, tags, your one sentence and the day you met.',
            'If you remove someone from your network and leave yourself in theirs, they still see all of this, but they can no longer ask you for introductions or reach anyone through you. If you remove yourself from their network too, they no longer see you. They are not told either way.',
            'People you were introduced to see your first name, picture and tags. They do not see your sentence.',
            'People your connections met, but you have not, never see your name, picture or sentence. If your tags match their search, you count toward a line such as "knows 2 people who can help". Your name is not in it.',
            'If someone asks one of your connections for an introduction, that connection may see you in a private list of their own connections who match. Only they see that list.',
            'When someone asks one of your connections for an introduction, the app may suggest what to ask from the tags of that connection\'s contacts, yours included, with no names. It suggests nothing when there are fewer than two such contacts.',
            'Nobody else can find you in the app.',
          ],
        },
      ],
    },
    {
      heading: 'Introduction requests',
      blocks: [
        {
          list: [
            'When you ask a connection for an introduction, only that connection sees the request at first: your first name, picture, the ask and its tags.',
            'If they vouch, they may choose up to three people. Each person chosen sees your first name and picture, the ask and their own vouch note. They do not see who else was chosen.',
            'You learn who was chosen only when someone accepts, and then only who accepted. You never see who else was or could have been chosen, or how many.',
            'Each person who accepts gets a group chat with you and the connection who vouched, and their vouch note is its first message. You and that person become introduced connections.',
            'You can cancel your request while it waits. The connection you asked, and anyone chosen who has not answered, see only that it closed.',
            'A pass, an ignore, a cancel, a block, a removal from a network and the end of the 7 days all look the same to the others: the request shows "Closed", with no reason.',
          ],
        },
      ],
    },
    {
      heading: 'Chats',
      blocks: [
        {
          list: [
            'Only the people in a chat can see it. In a group chat, everyone in it sees every message.',
            'When you open a chat, the people in it can see that you read it, and when.',
            'While you type, they see typing dots. What you type is sent only when you tap send.',
            'If you leave a group chat, the others see that you left. You can still read what was sent before you left.',
            'You cannot edit or delete one message after you send it. Deleting your account deletes all of them.',
            'Delete chat hides a direct chat\'s messages from your own view only. The other person keeps them. A new message brings the chat back.',
            'In a direct chat, you can both send while either of you has the other in their network. If neither does, the chat stays, but nobody can send until you scan each other\'s code or bump phones again.',
          ],
        },
      ],
    },
    {
      heading: 'Blocks and reports',
      blocks: [
        {
          list: [
            'When you block someone, they are not told. You leave each other\'s network, open requests between you close, and they can no longer find you, message you, scan your code, match a bump with you or ask you for introductions.',
            'In a group chat you both stay in, neither of you sees what the other sends.',
            "Unblocking does not bring the connection back. To connect again, you scan each other's code or bump phones, in person.",
            'When you report someone, they are not told who reported. Only the meshfolk team sees a report.',
          ],
        },
      ],
    },
    {
      heading: 'The camera',
      blocks: [
        "The app uses the camera only on Scan, to read another person's code. It asks for access the first time you open Scan.",
        'The code is read on your phone. No picture or video is saved or sent. Only the code goes to the server, and only when it is a meshfolk code.',
        "You can turn camera access off in your phone's settings. You can still show your own code.",
      ],
    },
    {
      heading: 'The microphone',
      blocks: [
        'The app uses the microphone only after you tap the mic in a text field, so you can say the words instead of typing them. It stops when you tap stop, 2 seconds after you stop talking, after 6 seconds if it hears nothing, or after 30 seconds. On iPhone and Android it asks for access the first time you tap the mic.',
        "Your phone or your browser turns the speech into text, not meshfolk. On iPhone and Android, the phone does it on the phone when it can. When it cannot, it sends the audio to its own speech service: Apple's on iPhone, and on Android usually Google's. In a browser, the browser's maker does it, for example Google for Chrome and Apple for Safari. meshfolk never receives, saves or sends the audio.",
        'The text goes into the field. When you say your sentence, the text then goes to the AI helper to be tidied (see The AI helper). The sentence is stored on the server only when you finish onboarding or tap Save, as a typed sentence is.',
        "You can turn microphone access off in your phone's settings. You can still type.",
      ],
    },
    {
      heading: 'Bumping phones',
      blocks: [
        "Bump is a second way to connect in person, on iPhone. The app reads your phone's motion sensor only after you tap Bump on Meet, to feel the moment of the bump. It stops reading at the bump, when you tap Bump again, when you leave Meet or the app, or after 10 seconds.",
        'The readings stay on your phone. They are not saved and not sent. The server learns only that your phone felt a bump, and notes the time that message arrived.',
        'The server pairs two bumps from two people that arrive within 1.5 seconds of each other, and connects those two people as a scan does. It pairs them by time only. It does not use your location or anything else about where you are, so bump only with the person in front of you.',
        "If someone else's bump reaches the server at the same moment, it can be matched with yours in place of the one you meant. The Connected popup shows who you connected with, and you can remove or block them.",
        'The server keeps the time of each bump, and who it matched, to pair bumps and to count them (60 in 10 minutes at most). Each time anyone bumps, it deletes the bump records older than 10 minutes.',
        'You never need to bump. Scan works the same as before.',
      ],
    },
    {
      heading: 'Your code',
      blocks: [
        'The code on Meet is a link with a random key. It works for 60 seconds, and only once. When your phone shows a newer code, the older one stops working 5 seconds later. The server keeps only a one-way hash of each key, for one hour, to count the codes you make (90 an hour at most).',
        'Anyone who scans your code while it works can connect with you. A code opened as a link asks "Connect with this person?" before it connects.',
      ],
    },
    {
      heading: 'The AI helper',
      blocks: [
        'An AI model suggests tags, tidies a sentence you said with the mic, and drafts an ask or a vouch note. Each request goes from the meshfolk server to OpenRouter, a service that passes it to an AI model provider. What is sent, and when:',
        {
          list: [
            'When you write your one sentence, or add a tag: the sentence.',
            'When you say your sentence with the mic: the words your phone or browser heard, up to 1,000 characters.',
            'When you search your network: the words you typed, and the tags held by people within two steps of you, with no names.',
            "When you ask a connection for an introduction: the ask and that connection's first name.",
            'When you vouch: the ask, the first name of the person who asked, and the first name of the person you chose.',
            'When you ask a connection for an introduction, for suggested asks: their first name, your one sentence, and the tags of the people they can introduce you to, with no names.',
          ],
        },
        'Your email address, ids, pictures, chats and who knows whom are never sent.',
        'You do not need the helper. Keyword results show first, without it, and every draft is a suggestion you can change or replace. Nothing goes to another person until you tap send. If the helper is slow or off, the app works the same. The app has no setting to stop these requests.',
        'The meshfolk server does not save what it sends to the helper, or the answer. It counts your calls, up to 60 an hour.',
      ],
    },
    {
      heading: 'On your phone',
      blocks: [
        'To open fast and work offline, the app keeps some data on your phone, or in your browser on the web:',
        {
          list: [
            'Your sign-in session.',
            'A copy of what you last loaded, such as your network, requests and chats. A copy older than one day is not used.',
            'Answers and messages that wait to send while you are offline.',
            'A few drafts: your answers while you sign up, a code link you opened before signing in, and the last Connected popup.',
            'Whether you finished or skipped the guided tour, so it does not start again.',
            'Your Appearance choice: System, Light or Dark.',
          ],
        },
        'Signing out clears all of it except your Appearance choice from that phone or browser, and so does deleting your account. If someone else signs in on the same phone, your copy is cleared first.',
      ],
    },
    {
      heading: 'How long things are kept',
      blocks: [
        {
          list: [
            'A code works for 60 seconds, or until 5 seconds after a newer one. Its hash is kept for one hour.',
            'A bump record is kept for 10 minutes, then deleted the next time anyone bumps.',
            'An open request closes 7 days after it was asked.',
            'A finished request stays in Inbox for 7 days, then moves to Past requests.',
            'A saved copy on your phone is used for one day at most.',
            'Everything else is kept until you delete your account.',
          ],
        },
      ],
    },
    {
      heading: 'Deleting your account',
      blocks: [
        'To delete your account, tap your face at the top of Network, then Delete account. It takes effect at once and cannot be undone. Then:',
        {
          list: [
            'Your first name, picture, sentence and tags are deleted.',
            'Your connections are deleted, and so is every introduction request you made or were asked to vouch on. Where you were one of the people chosen, your part is deleted and the request stays for the others.',
            'Every message you sent is deleted, in every chat. A direct chat with you is deleted for both people, with all its messages. A group chat stays for the others, without you, your messages and the lines that name you.',
            'Blocks and reports are deleted, both the ones you made and the ones about you.',
            'The small records that keep the app running are deleted: your codes, bump records, alerts, tips and the counts for limits.',
            'Where you introduced two people, they stay introduced, and the app no longer says who introduced them.',
          ],
        },
        'What other people wrote stays theirs. A message someone else sent in a group chat stays, even if it names you.',
        'Other phones and browsers where you are signed in lose access at once, and sign out the next time they reach the server.',
        'Supabase Auth keeps its own log of sign-ins, which holds your email address. Deleting your account does not delete that log.',
        'You can sign up again with the same email address. That makes a new account, with nothing from the old one.',
      ],
    },
    {
      heading: 'Your choices',
      blocks: [
        {
          list: [
            'Change your picture, sentence and tags at any time. Tap your face at the top of Network.',
            'Pass on a request or ignore an introduction. Nobody is told why.',
            'Cancel your own request while it waits.',
            'Remove someone from your network, and choose whether to leave yourself in theirs. They are not told.',
            'Delete a direct chat from your own view.',
            'Mute or leave a group chat.',
            'Block or report someone at any time.',
            "Turn camera access off in your phone's settings.",
            "Turn microphone access off in your phone's settings.",
            'Sign out to clear the app from a phone or browser.',
            'Delete your account and your data. Tap your face at the top of Network, then Delete account.',
          ],
        },
      ],
    },
    {
      heading: 'Services the app uses',
      blocks: [
        {
          list: [
            "Supabase stores the app's data and runs sign in.",
            'OpenRouter passes AI helper requests to an AI model provider.',
            'Apple and Google, if you choose to sign in with them.',
            "The speech service of your phone or your browser (for example Apple's or Google's), when you use the mic and your speech is not turned into text on your device.",
          ],
        },
      ],
    },
    {
      heading: 'Changes to this page',
      blocks: ['The date at the top shows when this page last changed.'],
    },
  ],
};
