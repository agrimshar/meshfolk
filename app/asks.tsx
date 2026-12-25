import { pageMetadata } from '@/shell/pageMeta';

export { KeptAsksScreen as default } from '@/features/network/KeptAsksScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/asks');
