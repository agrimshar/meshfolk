import { pageMetadata } from '@/shell/pageMeta';

export { PickScreen as default } from '@/features/inbox/PickScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/pick/[id]');
