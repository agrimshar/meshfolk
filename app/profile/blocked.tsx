import { pageMetadata } from '@/shell/pageMeta';

export { BlockedScreen as default } from '@/features/safety/BlockedScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/profile/blocked');
