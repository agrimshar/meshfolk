// The words of the help pages (/help and what it links to). Open to everyone, also without an
// account: both stores ask for a public page on deleting an account, and Google Play for one on
// child safety. Data only, like ./copy.ts, and checked by the same test. The facts that only the
// owner knows come from ./owner.ts.
import type { LegalPage } from './copy';
import { owner, reportCopyDays } from './owner';

export const helpPage: LegalPage = {
  title: 'Help and contact',
  intro: [
    `Something not working, or something not right? Write to ${owner.helpEmail}. We answer within ${owner.answersWithin}.`,
    { action: 'write' },
  ],
  sections: [
    {
      heading: 'I cannot sign in',
      blocks: [
        'Use the same way as last time: Apple, Google or email. Another way can open a second, empty account.',
        'If you forgot your password, choose "Forgot password?" on the email screen.',
      ],
    },
    {
      heading: 'The code did not connect us',
      blocks: [
        'A code works only once, and for 60 seconds. Scan it with the app, while it is on the other screen.',
        "The phone's own camera opens the code as a page instead. That works for 3 minutes. Sign in there and press Connect. The other person then has 24 hours to say yes.",
      ],
    },
    {
      heading: 'My ask still says "Waiting"',
      blocks: ['It says so until someone says yes, or until it closes after 7 days. You can stop waiting and ask someone else.'],
    },
    {
      heading: 'Someone bothers me',
      blocks: ['Open their page or your chat with them. In the menu at the top you find Report and Block. They are told about neither.'],
    },
    {
      heading: 'I want a copy of my data',
      blocks: ['On Network, tap your own face, then Settings, then Download my data.'],
    },
  ],
};

/** On Help: what the app wrote down when something failed (src/lib/report.ts), for a message to us. */
export const supportCopy = {
  label: 'Copy details for support',
  about: 'Something keeps failing? Put these in your message. They are the last errors of the app: a code, the screen and the time. No names and no words.',
  copied: 'Copied.',
} as const;

export const rulesPage: LegalPage = {
  title: 'Community rules',
  lastUpdated: 'December 24, 2026',
  intro: [
    'meshfolk works because people introduce each other with care. These rules keep an introduction worth something. They hold for your name, your sentence and tags, and for everything you write to someone.',
  ],
  sections: [
    {
      heading: 'Be yourself',
      blocks: [
        {
          list: [
            'Use your own first name, and say only what is true about what you can help with.',
            'You must be 18 or older.',
            'Connect with people you have really met. Do not post your code or send a picture of it.',
          ],
        },
      ],
    },
    {
      heading: 'Be kind',
      blocks: [
        {
          list: [
            'No threats, no harassment, no hate against anyone for who they are.',
            'No sexual messages to someone who did not ask for them.',
            'A pass or no answer is an answer. Leave it there.',
          ],
        },
      ],
    },
    {
      heading: 'Ask and introduce with care',
      blocks: [
        {
          list: [
            'Say plainly what you need. No spam, no scams, no selling to people who did not ask.',
            'Introduce only people you know.',
            'Leave out what someone told you in private.',
            'Do not try to find out who passed, or who else was asked. The app keeps that private on purpose.',
          ],
        },
      ],
    },
    {
      heading: 'Never',
      blocks: [
        'Nothing that sexualises, harms or puts at risk a child. Nothing that helps someone hurt another person or themselves. We act on this first, before anything else.',
      ],
    },
    {
      heading: 'When someone breaks a rule',
      blocks: [
        'Report the person, or one message, from the menu on their page or in the chat. Do it before you block them, because a block hides the messages. Only the meshfolk team reads a report. The other person is not told.',
        'We read what was reported and can suspend the account, for a while or for good. A suspended person can still sign out and delete the account. Deleting it and signing up again does not end the suspension.',
        `If you think we got it wrong, write to ${owner.helpEmail}.`,
      ],
    },
  ],
};

export const childSafetyPage: LegalPage = {
  title: 'Child safety',
  lastUpdated: 'December 24, 2026',
  intro: [
    `meshfolk is an app for adults, run by ${owner.operator}. We do not allow child sexual abuse and exploitation in any form. This page says what that covers, how to report it and what we do.`,
    'If a child is in danger now, call the emergency number where you are first.',
  ],
  sections: [
    {
      heading: 'What is never allowed',
      blocks: [
        {
          list: [
            'Anything that shows or describes a child in a sexual way, also when it is drawn or made by a computer.',
            'Trying to win the trust of a child for sex, or asking a child for pictures.',
            'Threatening a child, or someone who was a child then, with pictures or messages.',
            'Offering, asking for or sharing any of this, or a way to find it.',
            'Using meshfolk to reach anyone under 18. Nobody under 18 may have an account.',
          ],
        },
      ],
    },
    {
      heading: 'How to report it',
      blocks: [
        'In the app, open the person\'s page or the chat, choose Report in the menu, and pick "Harm to a child". You can report one message as well.',
        `Without an account, or from outside the app, write to ${owner.childSafetyEmail}. Say what you saw and where. Do not send the pictures themselves.`,
        { action: 'writeChildSafety' },
      ],
    },
    {
      heading: 'What we do',
      blocks: [
        {
          list: [
            'We read a report about a child before all others.',
            'We suspend the account, and keep what the authorities need.',
            'We report child sexual abuse material to the authority that the law names, such as the National Center for Missing and Exploited Children in the United States.',
            'The app refuses words that sexualise children, in names, sentences, tags, asks, notes and messages. Nobody has a public page, and nobody can upload a picture.',
          ],
        },
      ],
    },
    {
      heading: 'Who answers for this',
      blocks: [`${owner.operator}, ${owner.address}. Write to ${owner.childSafetyEmail}.`],
    },
  ],
};

export const deleteAccountPage: LegalPage = {
  title: 'Delete your account',
  intro: [
    'You can delete your meshfolk account and your data yourself, in the app or here on the web. It takes effect at once and cannot be undone.',
  ],
  sections: [
    {
      heading: 'How to do it',
      blocks: [
        {
          steps: [
            'Sign in, the same way as always.',
            'On Network, tap your own face, then Settings.',
            'Choose Delete account and confirm.',
          ],
        },
        { action: 'deleteAccount' },
        `If you cannot sign in any more, write to ${owner.helpEmail} from the email address of the account.`,
      ],
    },
    {
      heading: 'What is deleted at once',
      blocks: [
        {
          list: [
            'Your sign-in, first name, picture, sentence and tags.',
            'Your connections, the days you met and your private lines.',
            'Your asks, your answers and the notes you wrote.',
            'Every message you sent, and your direct chats for both people.',
            'Your blocks, your settings and the phones that get notifications.',
          ],
        },
      ],
    },
    {
      heading: 'What is kept',
      blocks: [
        {
          list: [
            `If someone reported you, or you reported someone: a copy of that report without names, for ${reportCopyDays} days from the report.`,
            'If your account is suspended: a one-way hash of the email address and of the Google or Apple id you signed in with, until the suspension ends.',
            'What other people wrote. Their messages in a group chat stay theirs.',
            'The sign-in log of Supabase Auth, the service that runs sign in. It holds your email address and the internet addresses you signed in from.',
          ],
        },
        'The Privacy Policy has the full list.',
      ],
    },
    {
      heading: 'If you want to delete only a part',
      blocks: [
        'You do not need to delete the account for that. In the app you can change your sentence and tags, clear a private line, remove a connection, delete a direct chat from your view, and turn the AI helper and notifications off.',
      ],
    },
  ],
};
