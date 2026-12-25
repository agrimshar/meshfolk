import { pageMetadata } from '@/shell/pageMeta';

export { SettingsScreen as default } from '@/features/settings/SettingsScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/settings');
