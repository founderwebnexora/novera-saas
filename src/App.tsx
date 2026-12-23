import React from 'react';
import { NoveraProvider, useNovera } from './context/NoveraContext';
import { AppShell } from './components/layout/AppShell';
import { InboxView } from './components/inbox/InboxView';
import { CatalogView } from './components/views/CatalogView';
import { LeadsView } from './components/views/LeadsView';
import { BookingsView } from './components/views/BookingsView';
import { OnboardingView } from './components/views/OnboardingView';
import { UsageView } from './components/views/UsageView';
import { SettingsView } from './components/views/SettingsView';
import { AdminHealthView } from './components/views/AdminHealthView';

const ActiveView: React.FC = () => {
  const { activeTab } = useNovera();
  switch (activeTab) {
    case 'catalog':
      return <CatalogView />;
    case 'leads':
      return <LeadsView />;
    case 'bookings':
      return <BookingsView />;
    case 'onboarding':
      return <OnboardingView />;
    case 'usage':
      return <UsageView />;
    case 'settings':
      return <SettingsView />;
    case 'admin':
      return <AdminHealthView />;
    case 'inbox':
    default:
      return <InboxView />;
  }
};

export default function App() {
  return (
    <NoveraProvider>
      <AppShell>
        <ActiveView />
      </AppShell>
    </NoveraProvider>
  );
}
