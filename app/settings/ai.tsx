import { pageMetadata } from '@/shell/pageMeta';

export { AiHelperScreen as default } from '@/features/settings/AiHelperScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/settings/ai');
