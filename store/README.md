# Store listings

The texts for App Store Connect and Play Console. One file is one field, ready to paste. `src/shell/storeListing.test.ts` checks the length of each and the words we do not use.

| Field | App Store | Google Play |
| --- | --- | --- |
| Name | [`apple/name.txt`](apple/name.txt) | [`play/title.txt`](play/title.txt) |
| Subtitle, short description | [`apple/subtitle.txt`](apple/subtitle.txt) | [`play/short_description.txt`](play/short_description.txt) |
| Promotional text | [`apple/promotional_text.txt`](apple/promotional_text.txt) | |
| Description | [`apple/description.txt`](apple/description.txt) | [`play/full_description.txt`](play/full_description.txt) |
| Keywords | [`apple/keywords.txt`](apple/keywords.txt) | |
| What's new in 2.0.0 | [`apple/release_notes.txt`](apple/release_notes.txt) | [`play/release_notes.txt`](play/release_notes.txt) |

- [`privacy.md`](privacy.md): the answers for Apple's privacy labels and Google's data safety form.
- [`screenshots.md`](screenshots.md): what to show, in which order, and how to make it.
- [`review-notes.md`](review-notes.md): what to tell the reviewers, with a path through the app.

## The other fields

| Field | Value |
| --- | --- |
| Privacy policy | `<web address>/privacy` |
| Support address | `<web address>/help` |
| Delete account (Play) | `<web address>/help/delete-account` |
| Child safety standards (Play) | `<web address>/help/child-safety` |
| Terms | `<web address>/terms`, in the App Store's own licence field or at the end of the description |
| Category | Social Networking; Play: Social |
| Age | 18 and older on both. Apple's questionnaire: messages and content from users, yes; everything else none. Then raise the result to 18+ by hand. Play: target audience 18 and over only |
| Price, countries | the owner decides |

## Only the owner can fill in

- Everything in [`src/features/legal/owner.ts`](../src/features/legal/owner.ts): operator, address, help and child-safety addresses, how soon somebody answers, the law. The stores ask for the same facts; use the same words.
- The review contact in App Store Connect: a name, a phone number and an email address.
- The child-safety contact in Play Console.

## Before you send it in

- "Introduce two people you know to each other" is in both What's new texts and "Keep looking" in Apple's. Take a line out if its feature is not in the build. The Privacy Policy names both too (`src/features/legal/copy.ts`: "keep for later", "Introducing two people").
- Read each text once beside the build. It promises only what the app does.
