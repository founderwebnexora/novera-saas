import Guide from './Guide';
import './manual.css';
export const metadata = {
  title: 'Founders’ manual',
  description: 'Follow a Novera lead from first contact to a working WhatsApp assistant.',
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Guide />;
}
