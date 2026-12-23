import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { registerSW } from 'virtual:pwa-register';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { Dashboard } from './components/Dashboard';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminPinModal } from './components/AdminPinModal';
import { CustomerSenderPage } from './components/CustomerSenderPage';
import { AccessCodeLoginModal } from './components/AccessCodeLoginModal';
import { OfflineIndicator } from './components/PWAInstallButton';
import {
  auth,
  completeGoogleRedirectSignIn,
  loadOrCreateUserShop,
  setCustomSessionToken,
  signInWithGoogleAccount,
  signOutAccount,
} from './lib/firebase';
import { sqlSyncOrLoadOwnerShop, type AccessCodeSignInResult } from './lib/sql-api';
import { PLATFORM_ADMIN_EMAIL } from './lib/plans';
import { DEMO_SHOP, type Shop } from './types';

const DEMO_FULL_SHOP: Shop = {
  id: DEMO_SHOP.shopId,
  ownerId: DEMO_SHOP.ownerId,
  shopCode: DEMO_SHOP.shopCode,
  name: DEMO_SHOP.name,
  city: DEMO_SHOP.city,
  district: DEMO_SHOP.district,
  pin: DEMO_SHOP.pin,
  phoneDisplay: '+226 70 00 00 00',
  autoDeleteAfterPrint: true,
  bwA4Price: DEMO_SHOP.bwA4Price,
  colorA4Price: DEMO_SHOP.colorA4Price,
  bwA3Price: DEMO_SHOP.bwA3Price,
  colorA3Price: DEMO_SHOP.colorA3Price,
  idPhotoPrice: DEMO_SHOP.idPhotoPrice,
  laminationPrice: DEMO_SHOP.laminationPrice,
  bindingPrice: DEMO_SHOP.bindingPrice,
};

function getInitialRoute(): { mode: 'app' | 'sender' | 'admin'; shopCode: string } {
  const pathname = window.location.pathname;
  if (/^\/admin\/?$/.test(pathname)) {
    return { mode: 'admin', shopCode: DEMO_SHOP.shopCode };
  }
  const pathMatch = pathname.match(/^\/s\/([A-Za-z0-9-]+)\/?$/);
  if (pathMatch) {
    return { mode: 'sender', shopCode: pathMatch[1].toUpperCase() };
  }
  const params = new URLSearchParams(window.location.search);
  const queryCode = (params.get('s') || '').trim().toUpperCase();
  if (/^[A-Z0-9-]{4,24}$/.test(queryCode)) {
    return { mode: 'sender', shopCode: queryCode };
  }
  const hashMatch = window.location.hash.match(/^#\/s\/([A-Za-z0-9-]+)\/?$/);
  if (hashMatch) {
    return { mode: 'sender', shopCode: hashMatch[1].toUpperCase() };
  }
  return { mode: 'app', shopCode: DEMO_SHOP.shopCode };
}

function FasoPrintApp() {
  const [route, setRoute] = useState(getInitialRoute);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [shop, setShop] = useState<Shop | null>(null);
  const [shopLoading, setShopLoading] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [demoShop, setDemoShop] = useState<Shop>(DEMO_FULL_SHOP);
  const [codeSession, setCodeSession] = useState<{
    code: string;
    shop: Shop;
  } | null>(null);
  const [codeLoginOpen, setCodeLoginOpen] = useState(false);
  const [adminUnlocked, setAdminUnlocked] = useState(() => {
    try {
      return sessionStorage.getItem('fasoprint_admin_unlocked') === '1';
    } catch {
      return false;
    }
  });
  const [pinModalOpen, setPinModalOpen] = useState(false);

  useEffect(() => {
    const onPopState = () => setRoute(getInitialRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    try {
      const isStandalone =
        typeof window !== 'undefined' &&
        (window.matchMedia('(display-mode: standalone)').matches ||
          (window.navigator as { standalone?: boolean }).standalone === true);
      const updateSW = registerSW({
        immediate: isStandalone,
        onNeedReload() {
          if (isStandalone) {
            void updateSW(true);
          }
        },
        onRegisterError(err) {
          console.warn('Service worker non enregistre:', err);
        },
      });
    } catch {
      // Service worker ignore si indisponible
    }
  }, []);

  useEffect(() => {
    completeGoogleRedirectSignIn().catch((err) => {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          host
            ? `Ce domaine (${host}) n’est pas encore autorisé pour la connexion Google. Ajoutez ce nom exact dans Firebase > Authentication > Settings > Authorized domains, ou utilisez « Entrer avec un code ».`
            : 'Ce domaine n’est pas autorisé pour la connexion Google.'
        );
      } else if (code && code !== 'auth/popup-closed-by-user') {
        setAuthError('La connexion Google n’a pas pu aboutir. Réessayez.');
      }
    });
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setCustomSessionToken(null);
        setCodeSession(null);
        setShopLoading(true);
        try {
          const firestoreShop = await loadOrCreateUserShop(
            nextUser.uid,
            nextUser.displayName
          ).catch(() => null);
          const sqlShop = await sqlSyncOrLoadOwnerShop(firestoreShop ?? undefined).catch(
            () => null
          );
          const resolved = sqlShop || firestoreShop;
          if (!resolved) {
            throw new Error('Impossible de charger le secrétariat.');
          }
          setShop(resolved);
          setDemoMode(false);
        } catch (err) {
          console.error('Erreur chargement secrétariat:', err);
          setAuthError('Impossible de charger votre secrétariat pour le moment.');
        } finally {
          setShopLoading(false);
        }
      } else {
        setShop(null);
      }
    });
    return unsubscribe;
  }, []);

  const navigateToSender = (shopCode: string) => {
    window.history.pushState({}, '', `/s/${shopCode}`);
    setRoute({ mode: 'sender', shopCode });
  };

  const requestAdminAccess = () => {
    if (adminUnlocked) {
      window.history.pushState({}, '', '/admin');
      setRoute({ mode: 'admin', shopCode: DEMO_SHOP.shopCode });
      return;
    }
    setPinModalOpen(true);
  };

  const handleAdminPinSuccess = () => {
    try {
      sessionStorage.setItem('fasoprint_admin_unlocked', '1');
    } catch {
      // Ignorer si sessionStorage indisponible
    }
    setAdminUnlocked(true);
    setPinModalOpen(false);
    window.history.pushState({}, '', '/admin');
    setRoute({ mode: 'admin', shopCode: DEMO_SHOP.shopCode });
  };

  const handleAdminLock = () => {
    try {
      sessionStorage.removeItem('fasoprint_admin_unlocked');
    } catch {
      // Ignorer si sessionStorage indisponible
    }
    setAdminUnlocked(false);
    setPinModalOpen(false);
    window.history.pushState({}, '', '/');
    setRoute({ mode: 'app', shopCode: DEMO_SHOP.shopCode });
  };

  const navigateToHome = () => {
    window.history.pushState({}, '', '/');
    setRoute({ mode: 'app', shopCode: DEMO_SHOP.shopCode });
  };

  const handleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogleAccount();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Connexion annulée.');
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          host
            ? `Ce domaine (${host}) n’est pas encore autorisé pour la connexion Google. Ajoutez ce nom exact dans Firebase > Authentication > Settings > Authorized domains, ou utilisez « Entrer avec un code ».`
            : 'Ce domaine n’est pas encore autorisé pour la connexion Google. Ouvrez l’app depuis le lien principal ou contactez l’administrateur.'
        );
      } else if (code === 'auth/network-request-failed') {
        setAuthError('Connexion internet interrompue. Vérifiez votre réseau et réessayez.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'La fenêtre Google a été bloquée par l’appareil. Autorisez les pop-ups ou ouvrez FasoPrint dans le navigateur.'
        );
      } else {
        setAuthError('Impossible d’ouvrir la connexion Google. Réessayez.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCodeLoginSuccess = (result: AccessCodeSignInResult) => {
    setCustomSessionToken(result.token);
    setCodeSession({ code: result.code, shop: result.shop });
    setDemoMode(false);
    setCodeLoginOpen(false);
    setAuthError(null);
    navigateToHome();
  };

  const handleSignOut = async () => {
    if (codeSession && !user) {
      setCustomSessionToken(null);
      setCodeSession(null);
      setDemoMode(false);
      navigateToHome();
      return;
    }
    if (demoMode && !user) {
      setDemoMode(false);
      navigateToHome();
      return;
    }
    await signOutAccount();
    setCustomSessionToken(null);
    setCodeSession(null);
    setShop(null);
    setDemoMode(false);
    navigateToHome();
  };

  // Route publique mobile QR client (/s/:shopCode) — zéro connexion requise
  if (route.mode === 'sender') {
    return (
      <CustomerSenderPage
        shopCode={route.shopCode}
        onBack={navigateToHome}
      />
    );
  }

  if (!authReady || shopLoading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="font-display text-xl font-bold text-slate-900">FasoPrint</p>
          <p className="text-sm text-slate-500">Chargement de votre espace...</p>
        </div>
      </div>
    );
  }

  // Console d'administration des abonnements & codes d'accès (/admin) protégée par PIN
  if (route.mode === 'admin') {
    if (!adminUnlocked) {
      return (
        <AdminPinModal
          isStandalone
          onSuccess={handleAdminPinSuccess}
          onCancel={navigateToHome}
        />
      );
    }
    const isAdminUser = Boolean(
      user && (user.email || '').toLowerCase() === PLATFORM_ADMIN_EMAIL
    );
    return (
      <AdminDashboard
        user={isAdminUser ? user : null}
        isDemo={!isAdminUser}
        onBack={navigateToHome}
        onLock={handleAdminLock}
        onSignInAdmin={handleSignIn}
      />
    );
  }

  if (user && shop) {
    return (
      <>
        <Dashboard
          user={user}
          shop={shop}
          isDemo={false}
          onShopUpdated={setShop}
          onSignOut={handleSignOut}
          onSignInFromDemo={handleSignIn}
          onOpenAdmin={requestAdminAccess}
        />
        {pinModalOpen && (
          <AdminPinModal
            onSuccess={handleAdminPinSuccess}
            onCancel={() => setPinModalOpen(false)}
          />
        )}
      </>
    );
  }

  if (codeSession) {
    return (
      <>
        <Dashboard
          user={null}
          shop={codeSession.shop}
          isDemo={false}
          sessionCode={codeSession.code}
          onShopUpdated={(nextShop) =>
            setCodeSession((prev) => (prev ? { ...prev, shop: nextShop } : null))
          }
          onSignOut={handleSignOut}
          onSignInFromDemo={handleSignIn}
          onOpenAdmin={requestAdminAccess}
        />
        {pinModalOpen && (
          <AdminPinModal
            onSuccess={handleAdminPinSuccess}
            onCancel={() => setPinModalOpen(false)}
          />
        )}
      </>
    );
  }

  if (demoMode) {
    return (
      <>
        <Dashboard
          user={null}
          shop={demoShop}
          isDemo
          onShopUpdated={setDemoShop}
          onSignOut={handleSignOut}
          onSignInFromDemo={handleSignIn}
          onOpenAdmin={requestAdminAccess}
        />
        {pinModalOpen && (
          <AdminPinModal
            onSuccess={handleAdminPinSuccess}
            onCancel={() => setPinModalOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <LandingPage
        onSignIn={handleSignIn}
        onOpenCodeLogin={() => setCodeLoginOpen(true)}
        onEnterDemo={() => setDemoMode(true)}
        onOpenCustomerDemo={() => navigateToSender(DEMO_SHOP.shopCode)}
        onOpenAdmin={requestAdminAccess}
        authLoading={authLoading}
        authError={authError}
      />
      {codeLoginOpen && (
        <AccessCodeLoginModal
          onSuccess={handleCodeLoginSuccess}
          onClose={() => setCodeLoginOpen(false)}
        />
      )}
      {pinModalOpen && (
        <AdminPinModal
          onSuccess={handleAdminPinSuccess}
          onCancel={() => setPinModalOpen(false)}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FasoPrintApp />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
