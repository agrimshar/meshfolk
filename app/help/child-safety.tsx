import { pageMetadata } from '@/shell/pageMeta';

export { ChildSafetyScreen as default } from '@/features/legal/ChildSafetyScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/help/child-safety');
