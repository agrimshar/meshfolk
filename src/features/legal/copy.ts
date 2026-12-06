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
  lastUpdated: 'December 5, 2026',
  intro: [
    'These are the rules for using meshfolk. By continuing past Sign in, you agree to them. The Privacy Policy says what the app stores and who can see it.',
  ],
  sections: [
    {
      heading: 'What meshfolk is',
      blocks: [
        'This app helps you meet people in person, then reach the people they know, with a vouch. You connect by scanning a live code face to face. When you need help, you ask a connection. They choose whom to introduce and vouch for you, and that person accepts or ignores.',
        "The app does not check who people are or what they say about themselves. A connection shows only that one of you scanned the other's live code. Use your own judgement when you meet someone.",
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
            'Vouch only for people you know. The person you introduce reads your note, and it becomes the first message in the group chat.',
            'You can pass on a request, or ignore an introduction, without giving a reason. The others see only that the request closed.',
            "An introduced person is not a full connection and cannot vouch onward. To connect fully, meet and scan each other's code.",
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
            "Unblocking does not bring the connection back. You need to scan each other's code again.",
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
  lastUpdated: 'December 5, 2026',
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
            'Your first name, picture and tags are shown only to your connections, and to the people in an introduction you are part of.',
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
            'Introduction requests: who asked whom, the ask and its tags, the vouch note, who was chosen, and each step with its time.',
            'Chats: who is in each chat, every message and when it was sent, when you last read each chat, whether you muted it, and whether you left.',
            'Blocks and reports: who you blocked and when, and each report you send, with its reason and your note.',
            'Small records that keep the app running: a one-way hash of each code you show on Meet, alerts that tell your phone about a new connection or request (ids only, no names and no text), the first-time tips you closed, and the times of your recent blocks and AI helper calls, which the app counts to apply limits.',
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
            'People you were introduced to see your first name, picture and tags. They do not see your sentence.',
            'People your connections met, but you have not, never see your name, picture or sentence. If your tags match their search, you count toward a line such as "knows 2 people who can help". Your name is not in it.',
            'If someone asks one of your connections for an introduction, that connection may see you in a private list of their own connections who match. Only they see that list.',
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
            'If they vouch, the person they chose sees your first name and picture, the ask and the vouch note.',
            'You learn who was chosen only if that person accepts. You never see who else could have been chosen.',
            'If the person accepts, a group chat opens with all three of you, and the vouch note is its first message. You and that person become introduced connections.',
            'A pass, an ignore, a block and the end of the 7 days all look the same to the others: the request shows "Closed", with no reason.',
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
          ],
        },
      ],
    },
    {
      heading: 'Blocks and reports',
      blocks: [
        {
          list: [
            'When you block someone, they are not told. You leave each other\'s network, open requests between you close, and they can no longer find you, message you, scan your code or ask you for introductions.',
            'In a group chat you both stay in, neither of you sees what the other sends.',
            "Unblocking does not bring the connection back. To connect again, you scan each other's code in person.",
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
      heading: 'Your code',
      blocks: [
        'The code on Meet is a link with a random key. It works for 60 seconds, and only once. The server keeps only a one-way hash of the key, and deletes your used and old codes when your phone asks for a new one.',
        'Anyone who scans your code while it works can connect with you. A code opened as a link asks "Connect with this person?" before it connects.',
      ],
    },
    {
      heading: 'The AI helper',
      blocks: [
        'An AI model suggests tags and drafts an ask or a vouch note. Each request goes from the meshfolk server to OpenRouter, a service that passes it to an AI model provider. What is sent, and when:',
        {
          list: [
            'When you write your one sentence, or add a tag: the sentence.',
            'When you search your network: the words you typed, and the tags held by people within two steps of you, with no names.',
            "When you ask a connection for an introduction: the ask and that connection's first name.",
            'When you vouch: the ask, the first name of the person who asked, and the first name of the person you chose.',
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
            'A few drafts: your answers while you sign up, a code link you opened before signing in, the last Connected popup, and the tips you closed.',
          ],
        },
        'Signing out clears all of it from that phone or browser, and so does deleting your account. If someone else signs in on the same phone, your copy is cleared first.',
      ],
    },
    {
      heading: 'How long things are kept',
      blocks: [
        {
          list: [
            'A code works for 60 seconds.',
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
            'Your connections are deleted, and so is every introduction request you took part in, whatever your part in it.',
            'Every message you sent is deleted, in every chat. A direct chat with you is deleted for both people, with all its messages. A group chat stays for the others, without you, your messages and the lines that name you.',
            'Blocks and reports are deleted, both the ones you made and the ones about you.',
            'The small records that keep the app running are deleted: your codes, alerts, tips and the counts for limits.',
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
            'Mute or leave a group chat.',
            'Block or report someone at any time.',
            "Turn camera access off in your phone's settings.",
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
