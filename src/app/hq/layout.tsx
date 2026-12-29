import { AuthGate } from '../../components/auth/AuthGate';
import './hq.css';
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AuthGate screen="hq" />
      {children}
    </>
  );
}
