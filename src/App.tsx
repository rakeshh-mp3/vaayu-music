import React from 'react';
import { AuthModal } from './components/AuthModal';
import { BottomNav } from './components/BottomNav';
import { FullPlayer } from './components/FullPlayer';
import { MiniPlayer } from './components/MiniPlayer';
import { PlaylistModal } from './components/PlaylistModal';
import { Sidebar } from './components/Sidebar';
import { ToastStack } from './components/Toast';
import { TopBar } from './components/TopBar';
import { AppProvider, useApp } from './context/AppContext';
import { AuthProvider } from './context/AuthContext';
import { PlayerPartyProvider } from './context/PlayerPartyContext';
import { AdminView } from './views/AdminView';
import { DownloadsView } from './views/DownloadsView';
import { ExploreView } from './views/ExploreView';
import { HomeView } from './views/HomeView';
import { LibraryView } from './views/LibraryView';
import { PartyView } from './views/PartyView';
import { SearchView } from './views/SearchView';

const AppShell: React.FC = () => {
  const { page } = useApp();

  const renderPage = () => {
    switch (page) {
      case 'explore':
        return <ExploreView />;
      case 'search':
        return <SearchView />;
      case 'library':
        return <LibraryView />;
      case 'downloads':
        return <DownloadsView />;
      case 'party':
        return <PartyView />;
      case 'admin':
        return <AdminView />;
      case 'home':
      default:
        return <HomeView />;
    }
  };

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="main-area">
        <TopBar />
        <main className="page-content">{renderPage()}</main>
      </div>
      <MiniPlayer />
      <BottomNav />
      <FullPlayer />
      <AuthModal />
      <PlaylistModal />
      <ToastStack />
    </div>
  );
};

export function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <PlayerPartyProvider>
          <AppShell />
        </PlayerPartyProvider>
      </AppProvider>
    </AuthProvider>
  );
}

export default App;
