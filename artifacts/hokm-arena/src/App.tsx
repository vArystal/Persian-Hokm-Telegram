import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import { setBaseUrl, setAuthTokenGetter } from '@workspace/api-client-react';
import { AuthProvider, readStoredToken, useAuth } from '@/auth';
import { WelcomeFlow } from '@/welcome';
import { LocaleProvider, useT } from '@/i18n';
import { AccessibilitySettingsProvider } from '@/settings';
import { ErrorBoundary } from '@/components/error-boundary';
import NotFound from '@/pages/not-found';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { apiBaseUrl } from './constants';
import './index.css';
import { Home } from './screens/Home';
import { PlayPage } from './screens/PlayPage';
import { Rooms, DeepLinkHandler } from './screens/Rooms';
import { Table } from './screens/Table';
import { Replay } from './screens/Replay';
import { Profile } from './screens/Profile';
import { PassPage } from './screens/PassPage';
import { Social } from './screens/Social';
import { Rankings } from './screens/Rankings';
import { Shop } from './screens/Shop';


const queryClient = new QueryClient();
setBaseUrl(apiBaseUrl || null);
setAuthTokenGetter(() => readStoredToken());


function Router() {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}><Switch><Route path="/" component={Home} /><Route path="/play" component={PlayPage} /><Route path="/social" component={Social} /><Route path="/rooms" component={Rooms} /><Route path="/shop" component={Shop} /><Route path="/pass" component={PassPage} /><Route path="/rankings" component={Rankings} /><Route path="/profile" component={Profile} /><Route path="/table/:id" component={Table} /><Route path="/replay/:id" component={Replay} /><Route component={NotFound} /></Switch></ErrorBoundary>;
}

function Gate() {
  const t = useT();
  const { status, needsNameChoice, needsOnboarding } = useAuth();
  // Sticky while the welcome flow is mid-run: once it mounts, flag flips
  // (login success, name choice) must not unmount it, or the onboarding
  // chapter gets skipped on devices whose walkthrough flag is already set.
  const [flowActive, setFlowActive] = useState(false);
  if (status === 'connecting') {
    return (
      <div dir="rtl" className="carpet-night grain flex min-h-[100dvh] items-center justify-center text-[hsl(var(--foreground))]">
        <div className="flex flex-col items-center gap-3">
          <div className="font-display text-4xl text-[hsl(42_45%_93%)] drop-shadow-[0_4px_24px_hsl(351_60%_4%)]">{t('app.brand')}</div>
          <div className="text-xs text-[hsl(42_45%_93%/.6)]">{t('app.entering')}</div>
        </div>
      </div>
    );
  }
  // First entry: the carpet welcome — for brand-new Telegram accounts too,
  // so the first impression is the game, never a form.
  if (status === 'anonymous' || needsNameChoice || needsOnboarding || flowActive) {
    const startAt =
      status === 'authenticated' && !needsNameChoice && !flowActive ? 'onboarding' : 'intro';
    return (
      <WelcomeFlow
        startAt={startAt}
        onFlowStart={() => setFlowActive(true)}
        onFlowDone={() => setFlowActive(false)}
      />
    );
  }
  return <><DeepLinkHandler /><Router /></>;
}

function App() {
  return <QueryClientProvider client={queryClient}><TooltipProvider><AuthProvider><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><AccessibilitySettingsProvider><LocaleProvider><Gate /></LocaleProvider></AccessibilitySettingsProvider></WouterRouter></AuthProvider><Toaster /></TooltipProvider></QueryClientProvider>;
}

export default App;