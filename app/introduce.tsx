import { pageMetadata } from '@/shell/pageMeta';

export { IntroduceScreen as default } from '@/features/introduce/IntroduceScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/introduce');
