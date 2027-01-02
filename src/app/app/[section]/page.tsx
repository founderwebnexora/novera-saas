import { notFound } from 'next/navigation';
import { AuthGate, type DashboardPage } from '../../../components/auth/AuthGate';
export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!['inbox', 'customers', 'team', 'catalogue', 'settings', 'bookings', 'analytics', 'leads'].includes(section))
    notFound();
  return (
    <AuthGate screen="workspace" page={section === 'customers' ? 'leads' : (section as DashboardPage)} />
  );
}
