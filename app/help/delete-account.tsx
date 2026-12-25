import { pageMetadata } from '@/shell/pageMeta';

export { DeleteAccountHelpScreen as default } from '@/features/legal/DeleteAccountHelpScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/help/delete-account');
