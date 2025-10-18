import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AuthForm } from './components/AuthForm';
import { Dashboard } from './components/Dashboard';
import { CreateBill } from './components/CreateBill';
import { BillDetail } from './components/BillDetail';
import { PaymentPage } from './components/PaymentPage';
import { Settings } from './components/Settings';
import { PaymentLinksPage } from './components/PaymentLinksPage';

const AuthenticatedApp = () => {
  const { user, loading } = useAuth();
  const [route, setRoute] = useState(window.location.pathname);

  useEffect(() => {
    const handleRouteChange = () => {
      setRoute(window.location.pathname);
    };

    window.addEventListener('popstate', handleRouteChange);
    return () => window.removeEventListener('popstate', handleRouteChange);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-500"></div>
      </div>
    );
  }

  if (!user) {
    return <AuthForm />;
  }

  if (route === '/create') {
    return <CreateBill />;
  }

  if (route === '/settings') {
    return <Settings />;
  }

  if (route.startsWith('/bill/')) {
    const parts = route.split('/');
    const billId = parts[2];

    if (parts[3] === 'payment-links') {
      return <PaymentLinksPage billId={billId} />;
    }

    return <BillDetail billId={billId} />;
  }

  return <Dashboard />;
};

function App() {
  const [route, setRoute] = useState(window.location.pathname);

  useEffect(() => {
    const handleRouteChange = () => {
      setRoute(window.location.pathname);
    };

    window.addEventListener('popstate', handleRouteChange);
    return () => window.removeEventListener('popstate', handleRouteChange);
  }, []);

  if (route.startsWith('/pay/')) {
    const token = route.split('/pay/')[1];
    return <PaymentPage token={token} />;
  }

  return (
    <AuthProvider>
      <AuthenticatedApp />
    </AuthProvider>
  );
}

export default App;
