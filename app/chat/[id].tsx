import { pageMetadata } from '@/shell/pageMeta';

export { ChatScreen as default } from '@/features/chat/ChatScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/chat/[id]');
