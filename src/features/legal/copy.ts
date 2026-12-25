// The words of the Terms and Privacy Policy pages (not drawn in the frames). Data only: replace
// the text here and the screens follow. The help pages are in ./helpCopy.ts, the facts that only
// the owner knows in ./owner.ts. copy.test.ts checks every page for banned words, em dashes and
// empty parts.
//
// Every statement is true to the app as built (December 2026). The facts come from
// supabase/migrations/, supabase/functions/, src/lib/ and package.json. Change a line, and
// `lastUpdated`, when the behaviour it describes changes.
import { owner, reportCopyDays } from './owner';

/** What a page can offer to do. The words and the action are in ./hooks.ts. */
export type LegalAction = 'write' | 'writeChildSafety' | 'deleteAccount';

/**
 * A paragraph; a list of short items (each shown with a dot); steps in order (numbered); or the
 * page's one filled button.
 */
export type LegalBlock = string | { list: readonly string[] } | { steps: readonly string[] } | { action: LegalAction };

export type LegalSection = {
  /** A heading for screen readers too (role header). */
  heading: string;
  blocks: readonly LegalBlock[];
};

export type LegalPage = {
  /** The link words on Sign in (01-Main): "Terms", "Privacy Policy". */
  title: string;
  /** Shown as "Last updated <date>" under the title. Change it with the text. Not on Help. */
  lastUpdated?: string;
  /** Under the title, before the first heading. */
  intro: readonly LegalBlock[];
  sections: readonly LegalSection[];
};

export const legalCopy = {
  back: 'Back',
  updatedLabel: 'Last updated',
  /** The button on a long page, and the title of the list it opens. */
  contents: 'On this page',
} as const;

export const termsPage: LegalPage = {
  title: 'Terms',
  lastUpdated: 'December 24, 2026',
  intro: [
    'These are the rules for using meshfolk. By continuing past Sign in, you agree to them. The Privacy Policy says what the app stores and who can see it.',
    `meshfolk is run by ${owner.operator}, ${owner.address}. Write to ${owner.helpEmail}.`,
  ],
  sections: [
    {
      heading: 'What meshfolk is',
      blocks: [
        'This app is for the people you have met in person, and who they can introduce you to. You connect face to face. When you need help, you ask a connection. They can introduce someone they have met, help you themselves, or pass.',
        "The app does not check who people are or what they say about themselves. A connection shows only that one of you scanned the other's live code, or that your two phones felt a bump and you both said yes. Use your own judgement when you meet someone.",
      ],
    },
    {
      heading: 'Who can use it',
      blocks: ['You must be 18 or older. The app asks you to confirm it once. If we learn that someone is younger, we close the account.'],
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
            'You can delete your account at any time, in the app or on the web. It takes effect at once and cannot be undone. The Privacy Policy says what it deletes and what is kept.',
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
            'One scan in the app connects you both. A code opened as a link connects nobody by itself: you ask, and the person whose code it was has 24 hours to say yes.',
            'A bump connects you both only after you each press "Same picture". Press it only when the other phone shows the same picture and number.',
          ],
        },
      ],
    },
    {
      heading: 'Asks and introductions',
      blocks: [
        {
          list: [
            'Ask when you need help, and say plainly what you need.',
            'Introduce only people you know. You can introduce up to three people for one ask. Each of them reads your note to them, and it becomes the first message in their group chat.',
            "You can also introduce two people you have met to each other. You write to each of them, without the other's name. They see each other only when both say yes.",
            'You can pass, ignore or stop waiting without giving a reason. The others are not told: for them it looks the same as no answer.',
            'An ask closes 7 days after you send it. You can ask each connection once at a time, and again 12 hours after your last ask. You can have 5 asks open, and send 10 in a day. The same numbers hold for introductions you start yourself.',
            "Someone you were introduced to is not a full connection yet, and cannot introduce you to others. To connect fully, meet and scan each other's code, or bump phones.",
            'The AI helper can draft an ask or a note, if you turn it on. Read the draft and change it as you like. You send it, so it is yours.',
          ],
        },
      ],
    },
    {
      heading: 'How to behave',
      blocks: [
        'The Community rules are part of these terms. In short:',
        {
          list: [
            'Do not harass, threaten or hurt anyone.',
            'Do not send spam or scams.',
            'Nothing that sexualises or endangers a child, ever.',
            'Do not try to find out who someone knows, who passed, or who was chosen for an introduction. The app keeps that private on purpose.',
            'Do not use scripts or bots. The app limits how many asks, messages, reports and blocks one person can send.',
          ],
        },
        'We can suspend an account that breaks these rules, for a while or for good. A suspended person can still sign out and delete the account. Deleting it and signing up again does not end the suspension.',
      ],
    },
    {
      heading: 'What you write',
      blocks: [
        {
          list: [
            'What you write is yours: your sentence, tags, asks, notes, private lines and messages.',
            'You let us store it, and show it to the people the Privacy Policy describes, so that the app can work. A message goes to everyone in that chat.',
            'The app does not accept some words, such as slurs, threats, crude insults and anything that sexualises children. You can change the wording.',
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
            'You can block anyone who is in your network or shares a chat with you. They are not told. They leave your network, and they can no longer message you, ask you or see you in search.',
            "Unblocking does not bring the connection back. You need to scan each other's code or bump phones again.",
            'Report a person or a message that breaks these rules. They are not told who reported. Only the meshfolk team sees a report.',
            'Leaving a group chat is final. The others see that you left.',
          ],
        },
      ],
    },
    {
      heading: 'The app itself',
      blocks: [
        'We work to keep meshfolk running, but we cannot promise that it always does. What people do with an introduction is up to them.',
        `These terms follow the law of ${owner.law}. Rights that the law where you live gives you stay as they are.`,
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
  lastUpdated: 'December 24, 2026',
  intro: [
    'This page says what meshfolk stores, who can see it, and what stays on your phone. It covers the app on iPhone, Android and the web.',
    `meshfolk is run by ${owner.operator}, ${owner.address}. For anything about your data, write to ${owner.helpEmail}.`,
  ],
  sections: [
    {
      heading: 'In short',
      blocks: [
        {
          list: [
            'There is no public page about you, no public list of your connections and no directory.',
            'Your first name and picture are shown only to your connections, and to the people in an introduction you are part of. Your tags are shown to them too. Other people see your tags only without your name, as "Who can see what" says.',
            'Your one sentence is shown only to people you connected with yourself, not to someone you were introduced to.',
            'A private line you write about someone can be read only by you, in the app.',
            'The AI helper is off until you say yes.',
            'Blocking and reporting are silent. The other person is never told.',
            'The app shows no ads, contains no analytics or ad tracking code, and never asks for your location or your address book.',
            'You can download your data and delete your account yourself, at any time.',
          ],
        },
      ],
    },
    {
      heading: 'For adults',
      blocks: [
        `meshfolk is for people who are 18 or older. You confirm that once, and the app stores when you did. If you think someone younger is using it, write to ${owner.helpEmail}.`,
      ],
    },
    {
      heading: 'What meshfolk stores',
      blocks: [
        'To run your network, the app stores:',
        {
          list: [
            'Your sign-in identity. Supabase Auth, the sign-in service the app uses, keeps your email address and the way you sign in: Apple, Google, or email and password. For a password it keeps only a one-way hash, never the password itself. It also notes when and how your address was shown to be yours.',
            'Where you are signed in. For each phone or browser, Supabase Auth keeps the time, the internet address (IP address) and what the browser or phone says about itself. It keeps a log of sign-ins with your email address and internet address as well.',
            'If you sign in with Google, Supabase Auth also keeps the details Google sends, such as your name. If you sign in with Apple, the name Apple sends stays on your phone, to fill in your first name, until you finish signing up.',
            'Your first name, the monster you chose and what it wears, your one sentence and your tags.',
            'Your choices: that you are 18 or older, whether the AI helper is on, which notifications you want, until when you take a break, and your time zone, so that a reminder does not come at night.',
            'Your connections: who they are, whether you met in person or were introduced, who introduced you, the days you met in person and whether it was by scan, bump or link.',
            'Your private lines: one line about a person, up to 280 characters, if you write one.',
            'Asks and introductions: who asked whom, the words and their tags, each person chosen with the note to them and their answer, who stopped waiting or closed it, and each step with its time.',
            'Two people you introduce to each other: who they are, what you wrote to each, and their answers.',
            'After an introduction: whether you thanked the person who made it, or said "Not now", so that you are not asked again.',
            'Asks you keep for later: up to 5, for up to 60 days.',
            'Chats: who is in each chat, every message and when it was sent, when you last read each chat, whether you muted it, whether you left, and when you last deleted a direct chat from your view.',
            'Blocks: who you blocked and when, and the first name, picture and last read time that you two saw of each other at that moment. They stay as they were, so that a later change does not tell either of you anything.',
            'Reports: each report you send, with its reason and your note. If you report a message, its words and the time it was sent are part of it. If you report a person, up to 5 things they wrote are part of it: asks, notes and introductions to you from the last 30 days, and their sentence if you met in person.',
            'Code links and bumps: who asked to connect after opening your code as a link, and the time of each bump and who it matched. "How long things are kept" says for how long.',
            'Phones that get notifications, if you allow them. "Notifications" says more.',
            'Small records that keep the app running: a one-way hash of each code you show on Meet, alerts that tell your phone about a new connection or request (ids only, no names and no text), the tips and cards you closed, when you finished or skipped the guided tour, and the times of your recent blocks, downloads, name changes and AI helper calls and how many searches you made in the last hour and day, which the app counts to apply limits. It does not keep what you searched for.',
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
            'People you connected with yourself, by scan, bump or a code opened as a link, see your first name, picture, tags, your one sentence and the days you met. They also see introductions you share: who introduced you two, and whom you introduced to them.',
            'If you remove someone from your network and leave yourself in theirs, they still see all of this, but they can no longer ask you or reach anyone through you. If you remove yourself from their network too, they no longer see you. They are not told either way.',
            'People you were introduced to see your first name, picture and tags. They do not see your sentence.',
            'People your connections met, but you have not, never see your name, picture or sentence. If your tags match their search, you count toward a line such as "Sam may know someone who can help". A tag that matched is shown with it only if someone else they can reach has it too. Your name is not in it.',
            'If someone asks one of your connections, that connection can see you in their own list of the people they have met, to choose whom to introduce. Only they see that list.',
            'Nobody else can find you in the app.',
            'The people who run meshfolk see the reports. Messages travel over an encrypted connection and are stored on our server. They are not end-to-end encrypted.',
          ],
        },
      ],
    },
    {
      heading: 'Private lines and the days you met',
      blocks: [
        'You can keep one private line about each person in your network. Only you can read it in the app. It is never sent to the AI helper, and the other person is not told that it exists. It goes when that person leaves your network.',
        'When you scan or bump with someone you already know, the app records that you met again, at most once in 12 hours. You both see those days. They are deleted when neither of you has the other in their network any more.',
      ],
    },
    {
      heading: 'Asks',
      blocks: [
        {
          list: [
            'When you ask a connection, only that connection sees the ask at first: your first name, picture, the words and their tags.',
            'They have 4 days to answer. They can introduce up to three people. Each person chosen sees your first name and picture, the ask and the note to them. They do not see who else was chosen.',
            'They can also say "I can help". Then your own chat with them opens, with the ask at the top.',
            'You read "Waiting" until someone says yes, or until the ask closes after 7 days. A pass, an ignore, a block, a removal and silence all look the same to you. The person who introduced you also cannot tell an ignore from silence.',
            'You learn who was chosen only when someone accepts, and then only who accepted. You never see who else was or could have been chosen, or how many.',
            'Each person who accepts gets a group chat with you and the connection who introduced you, and the note to them is its first message. You and that person become introduced connections.',
            'You can stop waiting at any time. Nobody is told that it was you.',
          ],
        },
        'An ask you keep for later can be read only by you. Once a day the app compares its words and tags with your network. When someone new fits, it tells you that a connection may be able to help. It never says who it is if you have not met them, and it tells nobody else.',
      ],
    },
    {
      heading: 'Introducing two people',
      blocks: [
        "Someone you both met can introduce you to another person, or you can introduce two people. Each of the two sees who introduces them and the words written to them, and nothing about the other person. The app does not send words that hold the other's first name, unless the reader has that name too. Only when both say yes do they see each other, in a group chat with the person who introduced them. If that does not happen in 7 days, it closes. Nobody is told why, and the person who introduced them does not learn who said yes.",
        'The person who introduced you keeps a private list of the introductions they made. After an introduction the app may ask you once whether you want to thank them. A thank-you is an ordinary message that you can change before you send it.',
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
            "Delete chat hides a direct chat's messages from your own view only. The other person keeps them. A new message brings the chat back.",
            "In a direct chat, you can both send while either of you has the other in their network. If neither does, the chat stays, but nobody can send until you scan each other's code or bump phones again.",
          ],
        },
      ],
    },
    {
      heading: 'Words the app does not accept',
      blocks: [
        'When you save a name, a tag or your sentence, or send an ask, a note or a message, our server compares the words with a list of slurs, threats, crude insults and phrases that sexualise children. In names and tags it also looks for links. No person and no AI model reads it, and nothing about it is kept. If something matches, it is not saved or sent, and only you are told.',
        'Your private lines are not compared with the list.',
      ],
    },
    {
      heading: 'Blocks and reports',
      blocks: [
        {
          list: [
            "When you block someone, they are not told. You leave each other's network, and they can no longer find you, message you, scan your code, match a bump with you or ask you.",
            'In a group chat you both stay in, neither of you sees what the other sends.',
            "Unblocking does not bring the connection back. To connect again, you scan each other's code or bump phones, in person.",
            'When you report a person or a message, they are not told who reported. Only the meshfolk team sees a report.',
            `Of each report the app also keeps a copy for ${reportCopyDays} days, even if one of you deletes the account in that time. The copy holds the reason, the date, your note, the words that are part of the report and when they were written, and a one-way hash of the reported person's email address. The first names of you both are taken out of the words, and the copy does not say who reported. It leads to the reported account for as long as that exists.`,
            'We can suspend an account after a report. We note the reason and until when. So that a new account does not end it, we also keep a one-way hash of the email addresses of that person, and of the ids that Google and Apple use for them, until the suspension ends.',
          ],
        },
      ],
    },
    {
      heading: 'Notifications',
      blocks: [
        'The app sends notifications only after you allow them, and only on iPhone and Android. Each one is one of a few fixed lines, such as "You have a new message". It never holds a name, a tag, a place or your words.',
        'To deliver them, our server stores an address for your phone that comes from Expo, for your 10 newest phones at most. A notification goes from our server to Expo, and from there to Apple or Google, who bring it to your phone. With it goes the kind of news and which screen to open, such as the id of a chat.',
        'You choose the kinds you want in Settings, and you can take a break until a day you pick. Nobody can see that you do. The address is deleted when you sign out on that phone or delete your account.',
      ],
    },
    {
      heading: 'The AI helper',
      blocks: [
        'The AI helper suggests tags, tidies a sentence you said with the mic, finds the tags behind a search, and drafts an ask or a note. It is off until you say yes, and you can turn it on or off in Settings at any time. Everything works without it.',
        'When it is on, each request goes from the meshfolk server to OpenRouter, a service that passes it to an AI model provider. What is sent, and when:',
        {
          list: [
            'When you write your one sentence, or add a tag: the sentence.',
            'When you say your sentence with the mic: the words your phone or browser heard, up to 1,000 characters.',
            'When you search your network: the words you typed, the tags of your connections, and tags that at least two of the people they met share. No names.',
            "When you ask a connection: the ask and that connection's first name.",
            'When you introduce someone for an ask: the ask, the first name of the person who asked, and the first name of the person you chose. Only if the person who asked has the AI helper on too, because the ask is their words.',
          ],
        },
        'So your first name or your tags can be part of a request that one of your connections makes, also when your own AI helper is off: your first name in a draft, your tags without your name in a search.',
        'Your email address, ids, pictures, chats, private lines and who knows whom are never sent.',
        'Every draft is a suggestion you can change or replace. Nothing goes to another person until you tap send. The meshfolk server does not save what it sends to the helper, or the answer. It counts your calls: up to 60 an hour, and 20 an hour on your first day.',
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
        'The text goes into the field. When you say your sentence and the AI helper is on, the text then goes to the helper to be tidied. The sentence is stored on the server only when you finish onboarding or tap Save, as a typed sentence is.',
        "You can turn microphone access off in your phone's settings. You can still type.",
      ],
    },
    {
      heading: 'Your code',
      blocks: [
        'The code on Meet is a link with a random key. It works only once. In the app it works for 60 seconds, or until 5 seconds after your phone shows a newer one. Opened as a link it works for 3 minutes, because that takes longer. The server keeps only a one-way hash of each key, to count the codes you make. A hash older than one hour is deleted the next time you show a code.',
        'Anyone who scans your code in the app while it works connects with you. Someone who opens it as a link, for example with the phone\'s own camera, connects with nobody yet. The page keeps the scan for 30 minutes on that phone or browser. When they have signed in and press Connect, you see their first name, their picture and when they asked, and you have 24 hours to say yes. If you do not, they read only that it closed.',
      ],
    },
    {
      heading: 'Bumping phones',
      blocks: [
        "Bump is a second way to connect in person, on iPhone. The app reads your phone's motion sensor only after you tap Bump on Meet, to feel the moment of the bump. It stops reading at the bump, when you tap Bump again, when you leave Meet or the app, or after 10 seconds.",
        'The readings stay on your phone. They are not saved and not sent. The server learns only that your phone felt a bump, and notes the time that message arrived.',
        'When two bumps from two people arrive within 1.5 seconds of each other, the server proposes a match. It goes by time only, not by your location. Both phones show a picture and a number, and no name. You connect only when both of you press "Same picture" within 30 seconds.',
        'You never need to bump. Scan works the same.',
      ],
    },
    {
      heading: 'On your phone',
      blocks: [
        'To open fast and work offline, the app keeps some data on your phone, or in your browser on the web:',
        {
          list: [
            'Your sign-in session, and which account the rest of this belongs to.',
            'A copy of what you last loaded, such as your network, asks, private lines and chats, so that you can read it without a connection. It is not used any more once you have not opened the app for 30 days. Your lists stay while you use the app; a page that you did not load again for 30 days goes.',
            'Answers, private lines and messages that wait to be sent while you are offline. After 7 days they are not sent any more. One that could not be sent stays on the phone, so that you can send it again.',
            'A few drafts: your answers while you sign up, the notes of an introduction you are writing, a code you opened before signing in, the last Connected popup, and for a few hours the place where you met someone. The words of an ask you have not sent are not kept.',
            'The last 20 errors the app ran into: a code, the screen, the version and the time. No names and no words. We get them only if you copy them on Help and contact and send them to us.',
            'Small notes for itself: whether you finished or skipped the guided tour, chose "Later" when we asked what people can come to you for, answered or closed our card about notifications, confirmed that you are 18 or older and turned App lock on, which people and introductions it has already shown you, how your people are sorted, and your email address while you wait for a code.',
            'Your Appearance choice: System, Light or Dark.',
          ],
        },
        'Signing out clears all of it except your Appearance choice from that phone or browser, and so does deleting your account. If you signed out everywhere from another phone, it is cleared as soon as the app has a connection here. If someone else signs in on the same phone, your copy is cleared first.',
        "If you turn on App lock, your phone checks your face, finger or code. meshfolk learns only whether it worked.",
      ],
    },
    {
      heading: 'How long things are kept',
      blocks: [
        {
          list: [
            'A code works for 60 seconds in the app, or until 5 seconds after a newer one, and for 3 minutes as a link. Its hash is deleted the next time you show a code, once it is an hour old.',
            'A scan from a link works for 30 minutes. An ask to connect that follows it is kept for 7 days. Both are deleted the next time anyone opens a code link after that.',
            'A bump is kept for 10 minutes and a proposed match for 30 minutes, then deleted the next time anyone bumps.',
            'An ask closes 7 days after it was sent. It stays in Inbox for 7 more days, then moves to Past requests.',
            'An ask you keep for later is kept for 60 days at most.',
            'Alerts about connections and requests are deleted after 90 days.',
            'That you closed a card on Network is remembered for 90 days, so that it stays closed.',
            `The copy of a report is deleted after ${reportCopyDays} days.`,
            'The hashes that go with a suspension are deleted within a day of its end.',
            'What you two saw of each other at a block is deleted when nobody blocks the other any more.',
            'The saved copy on your phone is not used any more once you have not opened the app for 30 days.',
            'Everything else is kept until you delete your account.',
          ],
        },
      ],
    },
    {
      heading: 'If someone else used your email address',
      blocks: [
        'Someone could sign up with your address and a password before you do. When you then continue with Google or Apple, that account is emptied and starts new, for you. We keep a copy of its first name, picture, sentence, tags, choices and connections, and the numbers of the reports about it, for 30 days, in case it was yours after all and you ask us to bring it back. Then the copy is deleted.',
      ],
    },
    {
      heading: 'A copy of your data',
      blocks: [
        'In Settings, "Download my data" gives you a file with what the app holds about you: your name, email address, picture, sentence, tags and choices, your connections with your private lines and the days you met, your asks and the ones you keep for later, the notes you wrote to introduce someone, the introductions you made or were part of, the messages you sent, and the people you blocked. What others wrote to you is not in it, and neither are the reports you sent. You can do this 5 times a day.',
      ],
    },
    {
      heading: 'Deleting your account',
      blocks: [
        'To delete your account, tap your own face on Network, then Settings, then Delete account. You can do it in the app or on the web. It takes effect at once and cannot be undone. Then:',
        {
          list: [
            'Your first name, picture, sentence, tags, private lines and choices are deleted.',
            'Your connections and the days you met are deleted, and so is every ask you sent, kept or were asked to answer, and every introduction you started that is still open. Where you were one of the people chosen, your part is deleted and the ask stays for the others.',
            'Every message you sent is deleted, in every chat. A direct chat with you is deleted for both people, with all its messages. A group chat stays for the others, without you, your messages and the lines that name you.',
            'Blocks and reports are deleted, both the ones you made and the ones about you.',
            'The small records that keep the app running are deleted: your codes, bumps, alerts, phones, closed cards and the counts for limits.',
            'Where you introduced two people, they stay introduced, and the app no longer says who introduced them.',
          ],
        },
        'What is kept after that:',
        {
          list: [
            `A copy of each report without names, for ${reportCopyDays} days from the report, as "Blocks and reports" says.`,
            'If your account is suspended: the hashes that "Blocks and reports" describes, until the suspension ends.',
            'What other people wrote stays theirs. A message someone else sent in a group chat stays, even if it names you.',
            'Supabase Auth keeps its own log of sign-ins, which holds your email address and the internet addresses you signed in from. Deleting your account does not delete that log.',
          ],
        },
        'Other phones and browsers where you are signed in lose access at once, and sign out the next time they reach the server. You can sign up again with the same email address. That makes a new account, with nothing from the old one.',
      ],
    },
    {
      heading: 'Your choices',
      blocks: [
        {
          list: [
            'Change your picture, sentence and tags at any time, and your first name 3 times in 30 days.',
            'Turn the AI helper, each kind of notification and App lock on or off in Settings.',
            'Pass on an ask, ignore an introduction or stop waiting. Nobody is told.',
            'Remove someone from your network, and choose whether to leave yourself in theirs. They are not told.',
            'Delete a direct chat from your own view. Mute or leave a group chat.',
            'Block or report someone at any time.',
            "Turn camera, microphone and notification access off in your phone's settings.",
            'Download your data. Sign out to clear the app from a phone or browser. Delete your account.',
          ],
        },
        `If you want to know, correct or remove something that the app does not let you change, write to ${owner.helpEmail}.`,
      ],
    },
    {
      heading: 'Services the app uses',
      blocks: [
        {
          list: [
            "Supabase stores the app's data and runs sign in. Like every server, it sees the internet address your phone or browser calls from.",
            'Expo serves the web version, brings updates to the app, and passes notifications on. It sees the internet address too when you open the web version or the app looks for an update. When the app looks for an update, Expo receives the version of the app and a random number that stands for this install. The number is not linked to your account.',
            'Apple and Google bring notifications to your phone, and sign you in if you choose them.',
            'OpenRouter passes AI helper requests to an AI model provider, only when the helper is on.',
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
