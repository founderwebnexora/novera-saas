import { AuthGate } from '../../../components/auth/AuthGate';
export default async function Page({ params }: { params: Promise<{ path?: string[] }> }) {
  const path = (await params).path || [];
  return <AuthGate screen="hq" section={path.join('/') || 'overview'} />;
}
