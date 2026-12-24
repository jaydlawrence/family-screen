import { useState, useEffect } from 'react';
import { Sidebar } from './components/Sidebar';
import { SyncNotice } from './components/SyncNotice';
import { TopHeader } from './components/TopHeader';
import { KanbanBoard } from './features/KanbanBoard';
import { Dashboard } from './features/Dashboard';
import { CalendarView } from './features/CalendarView';
import { SystemSettings } from './features/SystemSettings';
import { ChecklistBoard } from './features/ChecklistBoard';
import { MealPlan } from './features/MealPlan';
import { PocketMoney } from './features/PocketMoney';
import { Screensaver } from './features/Screensaver';
import { TailwindSafelist } from './components/TailwindSafelist';
import { useBoardIds } from './hooks/useBoardIds';
import { useSwipeScroll } from './hooks/useSwipeScroll';
import { hiddenTabsKey, readHiddenTabs, type OptionalTab } from './sidebarTabs';

const boardByTab = {
  lists: 'shopping', todo: 'todo', chores: 'chores', homeschool: 'homeschool',
} as const;

function BoardPanel({ tab }: { tab: keyof typeof boardByTab }) {
  const { data, isPending, isError } = useBoardIds();
  const id = data?.[boardByTab[tab]];
  if (isPending || isError || !id) {
    return (
      <p role="status" className="p-10 text-text-secondary font-semibold">
        {isPending ? 'Loading board…' : isError ? 'Board configuration unavailable' : 'No Trello board configured for this screen'}
      </p>
    );
  }
  return tab === 'chores' || tab === 'homeschool'
    ? <ChecklistBoard key={id} boardId={id} syncWithTrello />
    : <KanbanBoard key={id} boardId={id} />;
}

function App() {
  const swipeScroll = useSwipeScroll('regions');
  const [activeTab, setActiveTab] = useState('home');
  const [hiddenTabs, setHiddenTabs] = useState(() => readHiddenTabs());
  const [pendingTabs, setPendingTabs] = useState(new Map<OptionalTab, boolean>());

  useEffect(() => {
    function syncTabs(event: StorageEvent) {
      if (event.storageArea !== localStorage || (event.key !== hiddenTabsKey && event.key !== null)) return;
      const next = readHiddenTabs(pendingTabs);
      setHiddenTabs(next);
      setActiveTab(current => next.some(id => id === current) ? 'home' : current);
    }
    window.addEventListener('storage', syncTabs);
    return () => window.removeEventListener('storage', syncTabs);
  }, [pendingTabs]);

  function toggleTab(id: OptionalTab) {
    // Retry only unsaved choices so another window's changes survive recovery.
    const edits = new Map(pendingTabs).set(id, !hiddenTabs.includes(id));
    const next = readHiddenTabs(edits);
    setHiddenTabs(next);
    try {
      localStorage.setItem(hiddenTabsKey, JSON.stringify(next));
      if (pendingTabs.size) setPendingTabs(new Map());
    } catch {
      setPendingTabs(edits);
    }
  }

  const [screensaverActive, setScreensaverActive] = useState(false);
  const [inactivityTimeout, setInactivityTimeout] = useState(() => {
    const saved = localStorage.getItem('screensaver-timeout');
    return saved ? Number(saved) * 60 * 1000 : 15 * 60 * 1000;
  });

  useEffect(() => {
    const handleTrigger = () => setScreensaverActive(true);
    window.addEventListener('trigger-screensaver', handleTrigger);

    const handleStorage = () => {
      const saved = localStorage.getItem('screensaver-timeout');
      if (saved) {
        setInactivityTimeout(Number(saved) * 60 * 1000);
      }
    };
    const storageInterval = setInterval(handleStorage, 2000);

    let timeoutId: number | undefined;
    const resetTimer = () => {
      clearTimeout(timeoutId);
      if (!screensaverActive) {
        timeoutId = window.setTimeout(() => {
          setScreensaverActive(true);
        }, inactivityTimeout);
      }
    };

    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart', 'click'];
    events.forEach(event => window.addEventListener(event, resetTimer));

    resetTimer();

    return () => {
      window.removeEventListener('trigger-screensaver', handleTrigger);
      clearInterval(storageInterval);
      clearTimeout(timeoutId);
      events.forEach(event => window.removeEventListener(event, resetTimer));
    };
  }, [screensaverActive, inactivityTimeout]);

  const calendar = ['home', 'calendar'].includes(activeTab);
  const boardTab = Object.hasOwn(boardByTab, activeTab) ? activeTab as keyof typeof boardByTab : undefined;
  const trello = activeTab === 'home' || !!boardTab;

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-background">
      <TailwindSafelist />

      {/* Global Top Header */}
      <TopHeader activeTab={activeTab} setActiveTab={setActiveTab} />

      <div className="flex flex-1 overflow-hidden" {...swipeScroll}>
        {/* Navigation Sidebar */}
        <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} hiddenTabs={hiddenTabs} />

        {/* Main Content Area */}
        <main className="flex flex-col flex-1 h-full min-w-0 relative overflow-hidden bg-background">
          {(calendar || trello) && <SyncNotice calendar={calendar} trello={trello} />}
          <div className="flex-1 min-h-0 relative overflow-hidden">
            {activeTab === 'home' && <Dashboard />}

            {activeTab === 'calendar' && <CalendarView />}

            {boardTab && <BoardPanel tab={boardTab} />}

            {activeTab === 'meals' && <MealPlan />}

            {activeTab === 'money' && <PocketMoney />}

            {activeTab === 'system' && (
              <SystemSettings hiddenTabs={hiddenTabs} toggleTab={toggleTab} tabsSaved={pendingTabs.size === 0} />
            )}
          </div>
        </main>
      </div>

      {/* Screensaver Component */}
      {screensaverActive && <Screensaver onDismiss={() => setScreensaverActive(false)} />}
    </div>
  );
}

export default App;
