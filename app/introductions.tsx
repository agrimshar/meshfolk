import { pageMetadata } from '@/shell/pageMeta';

export { IntroductionsScreen as default } from '@/features/introduce/IntroductionsScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/introductions');
