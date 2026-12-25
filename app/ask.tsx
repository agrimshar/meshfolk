import { pageMetadata } from '@/shell/pageMeta';

export { AskSomeoneScreen as default } from '@/features/inbox/AskSomeoneScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/ask');
