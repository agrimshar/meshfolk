import { pageMetadata } from '@/shell/pageMeta';

export { ConnectLinkScreen as default } from '@/features/meet/ConnectLinkScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/c/[token]');
