/**
 * For a SectionList of people, which may hold hundreds: how many rows it draws at once, and how far
 * over and under the window it keeps them. React Native's own numbers draw ten windows of them.
 */
export const longList = { initialNumToRender: 12, maxToRenderPerBatch: 8, windowSize: 7 } as const;
