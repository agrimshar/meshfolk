import { pageMetadata } from '@/shell/pageMeta';

export { HelpScreen as default } from '@/features/legal/HelpScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/help');
