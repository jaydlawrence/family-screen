import { Home } from 'lucide-react';
import { optionalTabs, type OptionalTab } from '../sidebarTabs';
import { clsx } from 'clsx';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  hiddenTabs: OptionalTab[];
}

export function Sidebar({ activeTab, setActiveTab, hiddenTabs }: SidebarProps) {
  const navItems = [
    { id: 'home', icon: Home, label: 'Home' },
    ...optionalTabs.filter(tab => !hiddenTabs.includes(tab.id)),
  ];

  return (
    <div className="w-24 h-full bg-surface border-r border-border-subtle flex flex-col items-center py-6 shadow-sm flex-shrink-0 z-50 overflow-y-auto custom-scrollbar touch-none" data-pan-scroll>
      <div className="flex flex-col gap-6 w-full px-2">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => {
              if (item.id === 'photos') {
                window.dispatchEvent(new CustomEvent('trigger-screensaver'));
              } else {
                setActiveTab(item.id);
              }
            }}
            className={clsx(
              "flex flex-col items-center justify-center gap-1.5 py-4 rounded-2xl w-full transition-all duration-200 active:scale-90",
              activeTab === item.id 
                ? "bg-primary/10 text-primary" 
                : "text-text-secondary hover:bg-surface-inset hover:text-text-primary"
            )}
            aria-label={item.label}
          >
            <item.icon size={28} strokeWidth={activeTab === item.id ? 2.5 : 2} />
            <span className="text-[10px] font-black uppercase tracking-tight">
              {item.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
