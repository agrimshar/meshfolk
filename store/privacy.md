# Privacy answers for both stores

Taken from the code on 2026-12-24: the tables in `supabase/migrations/`, `supabase/functions/ai` and `push`, and what the app sends. The long version, in the same words, is the Privacy Policy (`src/features/legal/copy.ts`). When one changes, change the other.

## App Store: privacy labels

"Do you or your third-party partners collect data from this app?" **Yes.**

Every type below: linked to the person, used for **App Functionality** only, **not** used for tracking.

| Apple's type | What it is here |
| --- | --- |
| Contact Info: Name | the first name |
| Contact Info: Email Address | the sign-in address |
| Contacts | who is connected with whom. Apple counts a social graph here. The phone's address book is never read |
| User Content: Emails or Text Messages | chat messages |
| User Content: Other User Content | the sentence, tags, asks, notes, private lines and reports, and the monster a person chose with what it wears |
| Identifiers: User ID | the account's id |
| Identifiers: Device ID | the push address of a phone that allowed notifications |
| Usage Data: Product Interaction | when a chat was last read, which cards were closed, whether the tour is done, how many searches were made in the last hour and day |
| Other Data | that the person is 18 or older, the time zone, the notification choices, the days two people met; the internet address and the browser or device name of each sign-in, which Supabase Auth keeps |

Expo also receives a random number that stands for the install with each check for an update. It is a Device ID too, but not linked to the person. Apple takes one answer per type, so the answer stays "linked".

Not collected: location (the internet address is never used to find a place), the address book, photos, audio (the phone's or browser's own speech service turns speech into text; we never receive it), search history (search words are used for the answer and not stored; only how many searches there were is counted), health, money, browsing, purchases, advertising data, crash data (the last 20 error codes stay on the phone). What the app keeps on the phone to work without a connection (a copy of the lists and chats, for 30 days without use, what waits to be sent, and small notes such as "Later" to a question, who has been shown on the map and a closed card) is not collected either: it goes only to the server it came from or nowhere, and signing out clears it. Words of an ask that was not sent are in memory only. The error codes reach us only when a person copies them on Help and sends them.

Tracking: **No.** No advertising identifier, no analytics or advertising code, so the app never shows Apple's tracking question.

On Android, Google's part that reads the codes (ML Kit) would tell Google how it is used and on what phone. Our build takes out the address it reports to (`scripts/with-no-extras.js`), so none of [what Google lists for it](https://developers.google.com/ml-kit/android-data-disclosure) belongs in the Play form.

The library that notices a lost connection (NetInfo) would ask a server of Google every minute whether the internet is there. Ours asks our own server instead (`src/lib/reach.ts`), so Google does not learn when the app is open. When a call gets no answer the app asks the same question itself, with no session in it (`src/lib/lineWatch.ts`).

### Permissions and why

| Permission | When it is asked | Why |
| --- | --- | --- |
| Camera | first time Scan opens | to read another person's code; no picture is kept or sent |
| Microphone, speech recognition | first tap on the mic in a text field | to say words instead of typing them |
| Notifications | after the first connection or the first ask, never at launch | fixed lines without names |
| Motion | first tap on Bump (iPhone) | to feel the moment two phones touch |
| Face ID | when App lock is turned on | to open the app |
| Network and Wi-Fi state, vibration, sound settings, start with the phone, stay awake (Android) | never: Android grants them by itself | to know that there is no connection, to tap and chime when two people connect, to bring notifications |

## Google Play: data safety

| Question | Answer |
| --- | --- |
| Does the app collect or share the required user data types? | Yes, it collects |
| Is all of it encrypted in transit? | Yes |
| Can people ask for their data to be deleted? | Yes, in the app, and at `<web address>/help/delete-account` |
| Is any of it shared with third parties? | No. Supabase, Expo, OpenRouter and the push services handle it for us, and the AI helper runs only after the person's yes |

Collected, for **App functionality**, not processed only in passing:

| Play's type | What it is here | Can the person choose? |
| --- | --- | --- |
| Personal info: Name | the first name | required |
| Personal info: Email address | the sign-in address | required |
| Personal info: User IDs | the account's id | required |
| Messages: Other in-app messages | chat messages | optional |
| Contacts | who is connected with whom (Play counts a social graph here) | optional |
| App activity: Other user-generated content | the sentence, tags, asks, notes, private lines, reports, the monster and what it wears | optional |
| App activity: App interactions | last read, cards closed, tour done, how many searches in the last hour and day | required |
| Device or other IDs | the push address; the random number of the install that Expo receives; the internet address of each sign-in, which Supabase Auth keeps | optional for the first, required for the others |

Email address and name are also used for **Account management**. The time of an attempt (blocks, downloads, name changes, AI calls), the number of searches and the sign-in log are used for **Fraud prevention, security, and compliance**. So are two things that outlive an account: a copy of each report without names for 180 days, and, while somebody is suspended, a one-way hash of their email addresses and of the ids Google and Apple use for them.

## The AI helper

Off until the person says yes, on a screen that names the service. After that a request holds words the person typed and, for a draft, first names and tags of people in their network. It goes from our server to OpenRouter, which passes it to a model provider. Nothing is stored on our side. Everything works without it.

## For the owner to confirm

- That the OpenRouter account allows only providers that do not train on the data or keep it. The answer "not shared" rests on that. This is a setting of the account, not in the repo.
- Which region the Supabase project runs in, if a form asks where the data is.
