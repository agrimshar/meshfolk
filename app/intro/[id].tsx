import { pageMetadata } from '@/shell/pageMeta';

export { IntroducedContactScreen as default } from '@/features/profile/IntroducedContactScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/intro/[id]');
