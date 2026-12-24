// Onboarding, one file per step: the name (useNameStep.ts), what people can come to you for
// (useSentenceStep.ts), the tags and the first question about AI (useTagsStep.ts). When the last
// two are asked: about.ts, useAboutAfterConnecting.ts.
export { onboardingDraft } from './about';
export { useNameStep } from './useNameStep';
export { useSentenceStep } from './useSentenceStep';
export { useOnboardingAddTag, useTagsStep } from './useTagsStep';
