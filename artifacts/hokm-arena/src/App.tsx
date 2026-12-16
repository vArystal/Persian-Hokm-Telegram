import { useEffect, useState } from 'react';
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
import { GameLoadingScreen } from '@/components/GameLoading';
import { ChannelGate } from '@/components/ChannelGate';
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

/**
 * Minimum time the boot card-fan stays on screen, counted from the Gate's
 * first mount. The last fan card finishes dealing at ~1.33s; this gives the
 * fan another beat to breathe (title shimmer, float, motes) before the app
 * reveals itself, so a warm session cache can't cut the moment short.
 */
const BOOT_MIN_DWELL_MS = 2200;

function Gate() {
  const { status, needsNameChoice, needsOnboarding } = useAuth();
  // Sticky while the welcome flow is mid-run: once it mounts, flag flips
  // (login success, name choice) must not unmount it, or the onboarding
  // chapter gets skipped on devices whose walkthrough flag is already set.
  const [flowActive, setFlowActive] = useState(false);
  // The boot loading moment must play out fully: even once auth answers,
  // hold the fan until the minimum dwell has elapsed (timer starts at the
  // Gate's mount, i.e. the first paint of the connecting screen).
  const [bootDwellDone, setBootDwellDone] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setBootDwellDone(true), BOOT_MIN_DWELL_MS);
    return () => clearTimeout(timer);
  }, []);
  if (status === 'connecting' || !bootDwellDone) {
    // First page: the «میدان حکم» dealing-fan boot screen (same moment as
    // entering a table, full-bleed since the Gate renders outside the Shell).
    return (
      <div dir="rtl" className="grain text-[hsl(var(--foreground))]">
        <GameLoadingScreen fullscreen />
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
  return <QueryClientProvider client={queryClient}><TooltipProvider><AuthProvider><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><AccessibilitySettingsProvider><LocaleProvider><Gate /><ChannelGate /></LocaleProvider></AccessibilitySettingsProvider></WouterRouter></AuthProvider><Toaster /></TooltipProvider></QueryClientProvider>;
}

export default App;