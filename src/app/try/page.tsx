import { GuestPreview } from '../../components/SalesDemo';
export const metadata = {
  title: 'Customer preview · Novera',
  robots: { index: false, follow: false },
  referrer: 'no-referrer' as const,
};
export default function Page() {
  return <GuestPreview />;
}
