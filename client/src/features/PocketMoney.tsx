import { TILE_COLORS } from './tileColors';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { Banknote, Palette, X } from 'lucide-react';
import { clsx } from 'clsx';

interface ChildBalance {
  name: string;
  amount: number;
}

export function PocketMoney() {
  const [tileColors, setTileColors] = useState<Record<string, string>>(() => {
    const saved = localStorage.getItem('pocket-money-colors');
    return saved ? JSON.parse(saved) : {};
  });

  const [activePicker, setActivePicker] = useState<string | null>(null);

  const { data: balances, isLoading } = useQuery<ChildBalance[]>({
    queryKey: ['pocket-money'],
    queryFn: async () => {
      const res = await axios.get('/api/pocket-money');
      return res.data;
    },
    refetchInterval: 10000, // Sync every 10 seconds
  });

  const updateColor = (name: string, colorId: string) => {
    const newColors = { ...tileColors, [name]: colorId };
    setTileColors(newColors);
    localStorage.setItem('pocket-money-colors', JSON.stringify(newColors));
    setActivePicker(null);
  };

  if (!balances?.length) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Banknote size={64} className={clsx("text-primary", isLoading && "animate-pulse")} />
          <p className="text-2xl font-black text-text-primary tracking-tighter">
            {isLoading ? 'Loading Bank Data...' : balances ? 'No balances to show yet.' : 'Could not load bank data.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full p-8 bg-background overflow-y-auto custom-scrollbar touch-none" data-pan-scroll>
      <div className="grid grid-cols-3 auto-rows-fr gap-8 min-h-full w-full">
        {balances.map((child) => {
          const colorId = tileColors[child.name] || 'default';
          const colorTheme = TILE_COLORS.find(c => c.id === colorId) || TILE_COLORS[0];

          return (
            <div 
              key={child.name}
              className={clsx(
                "relative rounded-[3rem] border-4 flex flex-col items-center justify-center p-12 transition-all duration-300 shadow-sm",
                colorId === "default" ? "bg-surface" : colorTheme.class,
                colorTheme.borderClass
              )}
            >
              <button 
                aria-label={`Change tile color for ${child.name}`}
                aria-expanded={activePicker === child.name}
                onClick={() => setActivePicker(activePicker === child.name ? null : child.name)}
                className="absolute top-4 right-4 p-3 bg-surface hover:bg-surface-inset border border-border-subtle rounded-2xl text-text-secondary transition-colors"
              >
                <Palette size={28} />
              </button>

              {activePicker === child.name && (
                <div className="absolute inset-0 z-50 bg-surface rounded-[3rem] p-8 flex flex-col items-center animate-in fade-in zoom-in-95 duration-200">
                  <div className="flex justify-between items-center w-full mb-8 px-4">
                    <h3 className="text-2xl font-black text-text-primary">Pick Tile Color</h3>
                    <button aria-label="Close color picker" onClick={() => setActivePicker(null)} className="p-3 hover:bg-surface-inset rounded-full transition-colors"><X size={32} /></button>
                  </div>
                  <div className="flex flex-wrap gap-4 justify-center overflow-y-auto touch-none" data-pan-scroll>
                    {TILE_COLORS.map(color => (
                      <button
                        key={color.id}
                        aria-label={color.id}
                        aria-pressed={color.id === colorId}
                        onClick={() => updateColor(child.name, color.id)}
                        className={clsx(
                          "w-16 h-16 rounded-3xl border-4 transition-transform hover:scale-110 shadow-sm",
                          color.id === colorId ? 'border-primary' : 'border-transparent',
                          color.headerClass
                        )}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col items-center gap-2">
                <h2 className="text-4xl font-black tracking-tighter uppercase mb-4 text-text-primary">
                  {child.name}
                </h2>
                <div className="flex flex-col items-center">
                  <span className="text-sm font-black text-text-secondary uppercase tracking-[0.2em] mb-2">Available Balance</span>
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-black text-text-primary">$</span>
                    <span className="text-8xl font-black text-text-primary tracking-tighter leading-none">
                      {child.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
