import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Image as ImageIcon } from 'lucide-react';

interface ScreensaverProps {
  onDismiss: () => void;
}

const GUIDE_TIMEOUT_MS = 10_000;

export function Screensaver({ onDismiss }: ScreensaverProps) {
  const [photos, setPhotos] = useState<string[]>([]);
  const [currentPhoto, setCurrentPhoto] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [showGuides, setShowGuides] = useState(false);
  const guideTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(guideTimer.current), []);

  useEffect(() => {
    const controller = new AbortController();
    axios.get<string[]>('/api/system/photos', { signal: controller.signal })
      .then(({ data }) => {
        setPhotos(data);
        if (data.length > 0) {
          const randomImg = data[Math.floor(Math.random() * data.length)];
          setCurrentPhoto(randomImg);
          setHistory([randomImg]);
          setHistoryIndex(0);
        }
      })
      .catch(err => {
        if (!axios.isCancel(err)) console.error('[Screensaver] Failed to load photos:', err);
      });
    return () => controller.abort();
  }, []);

  const showNextPhoto = useCallback(() => {
    if (photos.length === 0) return;
    
    // Pick a random photo
    const randomImg = photos[Math.floor(Math.random() * photos.length)];
    
    // Update history (keep track of up to 5 previous images shown)
    const newHistory = [...history.slice(0, historyIndex + 1), randomImg];
    if (newHistory.length > 6) {
      newHistory.shift(); // Keep max 5 items in history plus the current one
    }
    
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
    setCurrentPhoto(randomImg);
  }, [photos, history, historyIndex]);

  const showPrevPhoto = () => {
    if (historyIndex > 0) {
      const prevIndex = historyIndex - 1;
      setHistoryIndex(prevIndex);
      setCurrentPhoto(history[prevIndex]);
    }
  };

  const [displayDurationSeconds, setDisplayDurationSeconds] = useState(() => {
    const saved = localStorage.getItem('screensaver-interval');
    return saved ? Number(saved) : 15;
  });

  // Listen for slider storage changes from settings
  useEffect(() => {
    const handleStorage = () => {
      const saved = localStorage.getItem('screensaver-interval');
      if (saved) {
        setDisplayDurationSeconds(Number(saved));
      }
    };
    window.addEventListener('storage', handleStorage);
    const interval = setInterval(handleStorage, 2000);
    return () => {
      window.removeEventListener('storage', handleStorage);
      clearInterval(interval);
    };
  }, []);

  // Restart the timer after manual navigation.
  useEffect(() => {
    if (photos.length === 0) return;
    const interval = window.setInterval(showNextPhoto, displayDurationSeconds * 1000);
    return () => window.clearInterval(interval);
  }, [photos.length, showNextPhoto, displayDurationSeconds]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const position = e.clientX / window.innerWidth;
    if (position > 0.1 && position < 0.9) {
      onDismiss();
      return;
    }

    e.stopPropagation();
    if (photos.length === 0) return;

    if (position <= 0.1) showPrevPhoto();
    else showNextPhoto();

    setShowGuides(true);
    window.clearTimeout(guideTimer.current);
    guideTimer.current = window.setTimeout(() => setShowGuides(false), GUIDE_TIMEOUT_MS);
  };

  return (
    <div 
      onClick={handleClick}
      className="fixed inset-0 z-[9999] bg-black flex items-center justify-center cursor-pointer select-none"
    >
      {currentPhoto ? (
        <img 
          src={`/photos/${encodeURIComponent(currentPhoto)}`}
          alt="Screensaver"
          className="w-full h-full object-contain pointer-events-none"
        />
      ) : (
        <div className="flex flex-col items-center gap-4 text-white/70">
          <ImageIcon size={64} className="animate-pulse" />
          <p className="text-xl font-bold tracking-wider">No photos found</p>
        </div>
      )}
      
      {showGuides && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-between text-white/80 text-5xl font-black">
          <div className="flex w-[10%] justify-center"><span className="grid size-16 place-items-center rounded-full bg-black/55">⟨</span></div>
          <div className="flex w-[10%] justify-center"><span className="grid size-16 place-items-center rounded-full bg-black/55">⟩</span></div>
        </div>
      )}
    </div>
  );
}
