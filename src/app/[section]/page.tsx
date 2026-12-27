import { notFound, redirect } from 'next/navigation';
import { Site } from '../../components/Site';
import { AuthGate } from '../../components/auth/AuthGate';
import { routes, authPages } from '../../lib/business';
type Props = { params: Promise<{ section: string }> };
export async function generateMetadata({ params }: Props) {
  const { section } = await params;
  return { title: section.replaceAll('-', ' ').replace(/^./, (s) => s.toUpperCase()) };
}
export default async function Page({ params }: Props) {
  const { section } = await params;
  if (authPages.includes(section)) return <AuthGate screen={section} />;
  if (section === 'app') redirect('/app/inbox');
  if (!routes.includes(section)) notFound();
  return <Site page={section} />;
}
