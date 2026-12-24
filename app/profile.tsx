import { pageMetadata } from '@/shell/pageMeta';

export { MyProfileScreen as default } from '@/features/profile/me/MyProfileScreen';
export { RouteError as ErrorBoundary } from '@/shell/ErrorScreen';

export const generateMetadata = () => pageMetadata('/profile');
