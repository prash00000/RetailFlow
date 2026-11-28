import { useEffect, Suspense, lazy } from 'react';
import { useStore } from './store/index.js';
import AppShell from './components/layout/AppShell.jsx';
import { ToastProvider, Loading } from './components/ui/index.jsx';
import InvoiceMode from './features/invoice/InvoiceMode.jsx';
import { initAutoExportScheduler } from './engine/autoExportScheduler.js';

function lazyWithRetry(importer) {
  return lazy(async () => {
    try {
      const mod = await importer();
      sessionStorage.removeItem('rf_chunk_retry');
      return mod;
    } catch (err) {
      const msg = String(err?.message || err || '');
      const isChunkError =
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('Importing a module script failed') ||
        msg.includes('Loading chunk');
      if (isChunkError && !sessionStorage.getItem('rf_chunk_retry')) {
        sessionStorage.setItem('rf_chunk_retry', '1');
        window.location.reload();
        return new Promise(() => {});
      }
      throw err;
    }
  });
}

const BusinessMode        = lazyWithRetry(()=>import('./features/business/BusinessMode.jsx'));
const MyBusinessMode      = lazyWithRetry(()=>import('./features/business-hub/MyBusinessMode.jsx'));
const GSTMode             = lazyWithRetry(()=>import('./features/gst/GSTMode.jsx'));
const InventoryMode       = lazyWithRetry(()=>import('./features/inventory/InventoryMode.jsx'));
const AccountsMode        = lazyWithRetry(()=>import('./features/accounts/AccountsMode.jsx'));
const RecordPurchaseModal = lazyWithRetry(()=>import('./features/business/RecordPurchaseModal.jsx'));
const SetupWizardL        = lazyWithRetry(()=>import('./features/settings/index.jsx').then(m=>({default:m.SetupWizard})));
const AuthScreenL         = lazyWithRetry(()=>import('./features/settings/index.jsx').then(m=>({default:m.AuthScreen})));

function AppInner() {
  const { mode, firm, auth, load, initCloud, goOffline, dark, purchaseModalOpen, patch } = useStore();

  useEffect(()=>{
    (async()=>{
      await load();
      try {
        await initCloud();
      } catch {
        goOffline();
      }
    })();
  }, [load, initCloud, goOffline]);

  useEffect(()=>{
    document.documentElement.classList.toggle('dark',dark);
  },[dark]);

  useEffect(() => {
    const cleanupScheduler = initAutoExportScheduler(useStore);
    return () => {
      cleanupScheduler?.();
    };
  }, []);

  useEffect(()=>{
    const on  = ()=>useStore.setState(s=>({auth:{...s.auth, offline: s.auth.isGuest ? true : false}}));
    const off = ()=>useStore.setState(s=>({auth:{...s.auth, offline:true}}));
    window.addEventListener('online',on);
    window.addEventListener('offline',off);
    return ()=>{ window.removeEventListener('online',on); window.removeEventListener('offline',off); };
  },[]);

  if(auth.loading) return (
    <div style={{minHeight:'100dvh',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',background:'var(--bg)',gap:20}}>
      <div style={{fontSize:28,fontWeight:600,color:'var(--tx)',letterSpacing:'-0.03em'}}>Retail<span style={{color:'var(--acc)'}}>Flow</span></div>
      <div className="skeleton" style={{width:160,height:6,borderRadius:99}} />
      <div style={{color:'var(--tx2)',fontSize:13,fontWeight:500}}>Connecting to workspace</div>
      <button onClick={goOffline} className="btn btn-ghost"
        style={{marginTop:8,padding:'8px 20px',fontSize:13,fontWeight:500}}>
        Continue Offline
      </button>
    </div>
  );

  if(!auth.offline && !auth.user) return (
    <Suspense fallback={<Loading msg="Loading authentication" />}>
      <AuthScreenL />
    </Suspense>
  );

  if(!firm) return (
    <Suspense fallback={<Loading msg="Loading workspace setup" />}>
      <SetupWizardL />
    </Suspense>
  );

  return (
    <AppShell>
      <Suspense fallback={<Loading msg="Loading module" />}>
        {mode === 'invoice'     && <InvoiceMode />}
        {mode === 'business'    && <BusinessMode />}
        {mode === 'my-business' && <MyBusinessMode />}
        {mode === 'gst'         && <GSTMode />}
        {mode === 'inventory'   && <InventoryMode />}
        {mode === 'accounts'    && <AccountsMode />}
        {purchaseModalOpen && (
          <RecordPurchaseModal
            isOpen={purchaseModalOpen}
            onClose={() => patch({ purchaseModalOpen: false })}
          />
        )}
      </Suspense>
    </AppShell>
  );
}

export default function App() {
  const dark = useStore(s => s.dark);
  return (
    <>
      <ToastProvider dark={dark} />
      <AppInner />
    </>
  );
}
