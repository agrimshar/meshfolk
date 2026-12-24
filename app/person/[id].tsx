import { pageMetadata } from '@/shell/pageMeta';

export { PersonScreen as default } from '@/features/profile/PersonScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/person/[id]');
