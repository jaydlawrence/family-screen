import { TILE_COLORS } from './tileColors';
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { Palette, Square, CheckSquare } from 'lucide-react';
import { clsx } from 'clsx';
import { useSwipeScroll } from '../hooks/useSwipeScroll';

interface Task {
  id: string;
  content: string;
  assignee?: string | null;
  order: number;
  columnId: string;
  completed: boolean;
}

interface Column {
  id: string;
  title: string;
  order: number;
  color?: string | null;
  tasks: Task[];
}

interface ChecklistBoardProps {
  boardId: string;
  syncWithTrello?: boolean;
}

export function ChecklistBoard({ boardId, syncWithTrello = false }: ChecklistBoardProps) {
  const swipeScroll = useSwipeScroll('board');
  const queryClient = useQueryClient();
  
  const [localChecked, setLocalChecked] = useState<Record<string, boolean>>(() => {
    if (syncWithTrello) return {};
    const saved = localStorage.getItem(`checklist-${boardId}`);
    return saved ? JSON.parse(saved) : {};
  });

  const { data: columns, isLoading } = useQuery<Column[]>({
    queryKey: ['kanban', boardId],
    queryFn: async () => {
      const res = await axios.get(`/api/kanban/${encodeURIComponent(boardId)}`);
      return res.data;
    },
    refetchInterval: 5000,
  });

  useEffect(() => {
    if (!syncWithTrello) {
      localStorage.setItem(`checklist-${boardId}`, JSON.stringify(localChecked));
    }
  }, [localChecked, boardId, syncWithTrello]);

  const toggleTrelloMutation = useMutation({
    mutationFn: async (payload: { id: string; completed: boolean }) => {
      await axios.put(`/api/kanban/card/${payload.id}/complete`, { completed: payload.completed });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['kanban', boardId] }),
  });

  const toggleItem = (task: Task) => {
    if (syncWithTrello) {
      toggleTrelloMutation.mutate({ id: task.id, completed: !task.completed });
    } else {
      setLocalChecked(prev => ({
        ...prev,
        [task.id]: !prev[task.id]
      }));
    }
  };

  const isTaskChecked = (task: Task) => {
    return syncWithTrello ? task.completed : !!localChecked[task.id];
  };

  const updateColumnColorMutation = useMutation({
    mutationFn: async (payload: { id: string; color: string }) => {
      await axios.put(`/api/kanban/column/${payload.id}/color`, { color: payload.color });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['kanban', boardId] }),
  });

  const [activeColorPicker, setActiveColorPicker] = useState<string | null>(null);

  if (isLoading) return <div className="p-10 text-text-primary text-xl font-bold">Loading Board...</div>;
  if (!columns) return <div className="p-10 text-text-primary text-xl font-bold">Could not load this board.</div>;
  if (columns.length === 0) return <div className="p-10 text-text-primary text-xl font-bold">No lists on this board yet.</div>;

  return (
    <div className="flex-1 p-10 h-full flex flex-col bg-background overflow-hidden">
      <div className="flex gap-8 h-full overflow-x-auto pb-6 custom-scrollbar touch-none" {...swipeScroll}>
        {columns.map((column) => {
          const colorTheme = TILE_COLORS.find(c => c.id === column.color) || TILE_COLORS[0];
          const completedCount = column.tasks.filter(t => isTaskChecked(t)).length;
          
          return (
            <div key={column.id} className={`${colorTheme.class} rounded-[2.5rem] w-[400px] flex-shrink-0 flex flex-col h-full border ${colorTheme.borderClass} transition-colors duration-300 shadow-sm`}>
              <div className={`p-8 ${colorTheme.headerClass} rounded-t-[2.5rem] border-b ${colorTheme.borderClass} flex justify-between items-center transition-colors duration-300`}>
                <div>
                  <span className="font-black text-2xl text-text-primary truncate block tracking-tight">{column.title}</span>
                  <div className="flex items-center gap-2 mt-2">
                    <div className="flex-1 h-1.5 w-32 bg-surface-inset rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-primary transition-all duration-500" 
                        style={{ width: `${(completedCount / (column.tasks.length || 1)) * 100}%` }}
                      />
                    </div>
                    <p className="text-xs font-black text-text-secondary uppercase tracking-widest">
                      {completedCount}/{column.tasks.length}
                    </p>
                  </div>
                </div>
                <div className="flex gap-1 relative">
                  <button 
                    onClick={() => setActiveColorPicker(activeColorPicker === column.id ? null : column.id)} 
                    className="p-3 text-text-secondary hover:text-primary hover:bg-primary/10 rounded-2xl transition-colors"
                  >
                    <Palette size={24} />
                  </button>
                  
                  {activeColorPicker === column.id && (
                    <div className="absolute top-16 right-0 bg-surface shadow-2xl border border-border-subtle p-6 rounded-[2rem] flex flex-wrap gap-3 z-50 w-72 justify-center animate-in fade-in zoom-in-95 duration-200">
                      {TILE_COLORS.map(color => (
                        <button
                          key={color.id}
                          onClick={() => {
                            updateColumnColorMutation.mutate({ id: column.id, color: color.id });
                            setActiveColorPicker(null);
                          }}
                          className={`w-10 h-10 rounded-full border-4 ${color.id === column.color ? 'border-primary shadow-md' : 'border-transparent'} ${color.headerClass} hover:scale-110 transition-transform flex-shrink-0`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
              
              <div className="flex-1 p-6 overflow-y-auto custom-scrollbar touch-none" data-pan-column>
                {column.tasks.map((task) => {
                  const checked = isTaskChecked(task);
                  return (
                    <div
                      key={task.id}
                      onClick={() => toggleItem(task)}
                      className={`mb-4 p-6 rounded-3xl shadow-sm border ${colorTheme.borderClass}
                        transition-all cursor-pointer flex items-center gap-5 group
                        ${checked ? 'bg-surface-inset' : 'bg-surface hover:shadow-md hover:border-primary/20'}
                      `}
                    >
                      <div className={clsx(
                        "transition-all duration-300",
                        checked ? 'text-primary' : 'text-text-secondary'
                      )}>
                        {checked ? <CheckSquare size={32} /> : <Square size={32} />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-xl font-bold break-words leading-tight tracking-tight ${checked ? 'line-through decoration-2 text-text-secondary' : ''}`}>
                          {task.content}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
