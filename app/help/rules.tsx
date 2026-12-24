import { pageMetadata } from '@/shell/pageMeta';

export { RulesScreen as default } from '@/features/legal/RulesScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/help/rules');
