import { TILE_COLORS } from './tileColors';
import { useState } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import type { DropResult } from '@hello-pangea/dnd';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { Plus, Trash2, Edit2, X, Check, Palette, GripVertical } from 'lucide-react';
import { useSwipeScroll } from '../hooks/useSwipeScroll';

interface Task {
  id: string;
  content: string;
  assignee?: string | null;
  order: number;
  columnId: string;
}

interface Column {
  id: string;
  title: string;
  order: number;
  color?: string | null;
  tasks: Task[];
}

export function KanbanBoard({ boardId }: { boardId: string }) {
  const swipeScroll = useSwipeScroll('board');
  const queryClient = useQueryClient();
  const [optimisticColumns, setOptimisticColumns] = useState<Column[] | null>(null);

  const { data: serverColumns, isLoading } = useQuery<Column[]>({
    queryKey: ['kanban', boardId],
    queryFn: async () => {
      const res = await axios.get(`/api/kanban/${encodeURIComponent(boardId)}`);
      return res.data;
    },
    refetchInterval: 5000,
  });

  const [previousServerColumns, setPreviousServerColumns] = useState(serverColumns);
  if (serverColumns !== previousServerColumns) {
    setPreviousServerColumns(serverColumns);
    setOptimisticColumns(null);
  }
  const columns = optimisticColumns ?? serverColumns;

  const moveMutation = useMutation({
    mutationFn: async (payload: { taskId: string; destinationColumnId: string; newOrder: number }) => {
      await axios.put('/api/kanban/move', payload);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['kanban', boardId] }),
    onError: () => setOptimisticColumns(null),
  });

  const addCardMutation = useMutation({
    mutationFn: async (payload: { columnId: string; content: string }) => {
      await axios.post('/api/kanban/card', payload);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['kanban', boardId] }),
    onError: () => setOptimisticColumns(null),
  });

  const updateCardMutation = useMutation({
    mutationFn: async (payload: { id: string; content: string }) => {
      await axios.put(`/api/kanban/card/${payload.id}`, { content: payload.content });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['kanban', boardId] }),
  });

  const deleteCardMutation = useMutation({
    mutationFn: async (id: string) => {
      await axios.delete(`/api/kanban/card/${id}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['kanban', boardId] }),
  });

  const deleteColumnMutation = useMutation({
    mutationFn: async (id: string) => {
      await axios.delete(`/api/kanban/column/${id}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['kanban', boardId] }),
  });

  const updateColumnColorMutation = useMutation({
    mutationFn: async (payload: { id: string; color: string }) => {
      await axios.put(`/api/kanban/column/${payload.id}/color`, { color: payload.color });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['kanban', boardId] }),
  });

  const [newCardColumn, setNewCardColumn] = useState<string | null>(null);
  const [newCardContent, setNewCardContent] = useState('');
  const [editingCard, setEditingCard] = useState<{ id: string; content: string } | null>(null);
  const [activeColorPicker, setActiveColorPicker] = useState<string | null>(null);

  const onDragEnd = (result: DropResult) => {
    const { destination, source, draggableId } = result;
    if (!destination || !columns) return;
    if (destination.droppableId === source.droppableId && destination.index === source.index) return;

    const startColumn = columns.find(c => c.id === source.droppableId);
    const finishColumn = columns.find(c => c.id === destination.droppableId);
    if (!startColumn || !finishColumn) return;

    const newColumns = [...columns];
    const startIndex = newColumns.findIndex(c => c.id === startColumn.id);
    const finishIndex = newColumns.findIndex(c => c.id === finishColumn.id);

    if (startColumn === finishColumn) {
      const newTasks = Array.from(startColumn.tasks);
      const [moved] = newTasks.splice(source.index, 1);
      newTasks.splice(destination.index, 0, moved);
      newColumns[startIndex] = { ...startColumn, tasks: newTasks };
      setOptimisticColumns(newColumns);
    } else {
      const startTasks = Array.from(startColumn.tasks);
      const [moved] = startTasks.splice(source.index, 1);
      const finishTasks = Array.from(finishColumn.tasks);
      finishTasks.splice(destination.index, 0, moved);
      newColumns[startIndex] = { ...startColumn, tasks: startTasks };
      newColumns[finishIndex] = { ...finishColumn, tasks: finishTasks };
      setOptimisticColumns(newColumns);
    }

    moveMutation.mutate({
      taskId: draggableId,
      destinationColumnId: finishColumn.id,
      newOrder: destination.index,
    });
  };

  const handleAddCard = (columnId: string) => {
    if (!columns || !newCardContent.trim()) {
      setNewCardColumn(null);
      return;
    }
    const tempId = `temp-${crypto.randomUUID()}`;
    const newCols = columns.map(c => {
      if (c.id === columnId) {
        return { ...c, tasks: [...c.tasks, { id: tempId, content: newCardContent, order: 9999, columnId }] };
      }
      return c;
    });
    setOptimisticColumns(newCols);
    
    addCardMutation.mutate({ columnId, content: newCardContent });
    setNewCardColumn(null);
    setNewCardContent('');
  };

  if (isLoading) return <div className="p-8 text-text-primary">Loading Board...</div>;
  if (!columns) return <div className="p-8 text-text-primary">Could not load this board.</div>;
  if (columns.length === 0) return <div className="p-8 text-text-primary">No lists on this board yet.</div>;

  return (
    <div className="flex-1 p-8 h-full flex flex-col bg-background overflow-hidden">
      <DragDropContext onDragEnd={onDragEnd}>
        <div className="flex gap-6 h-full overflow-x-auto pb-4 custom-scrollbar touch-none" {...swipeScroll}>
          {columns.map((column) => {
            const colorTheme = TILE_COLORS.find(c => c.id === column.color) || TILE_COLORS[0];
            
            return (
              <div key={column.id} className={`${colorTheme.class} rounded-2xl w-[400px] flex-shrink-0 flex flex-col h-full border ${colorTheme.borderClass} transition-colors duration-300`}>
                <div className={`p-4 ${colorTheme.headerClass} rounded-t-2xl border-b ${colorTheme.borderClass} flex justify-between items-center transition-colors duration-300`}>
                  <span className="font-semibold text-xl text-text-primary truncate pr-2">{column.title}</span>
                  <div className="flex gap-1 relative">
                    <span className="bg-surface text-text-secondary text-sm py-1 px-3 rounded-full flex items-center">{column.tasks.length}</span>
                    
                    <button 
                      onClick={() => setActiveColorPicker(activeColorPicker === column.id ? null : column.id)} 
                      className="p-2 text-text-secondary hover:text-primary hover:bg-primary/10 rounded-full transition-colors active:scale-95"
                    >
                      <Palette size={20} />
                    </button>
                    
                    <button onClick={() => deleteColumnMutation.mutate(column.id)} className="p-2 text-text-secondary hover:text-danger hover:bg-danger-surface rounded-full transition-colors active:scale-95">
                      <Trash2 size={20} />
                    </button>
                    
                    {activeColorPicker === column.id && (
                      <div className="absolute top-12 right-0 bg-surface shadow-xl border border-border-subtle p-4 rounded-3xl flex flex-wrap gap-3 z-50 w-64 justify-center">
                        {TILE_COLORS.map(color => (
                          <button
                            key={color.id}
                            onClick={() => {
                              const newCols = columns.map(c => c.id === column.id ? { ...c, color: color.id } : c);
                              setOptimisticColumns(newCols);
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
                
                <Droppable droppableId={column.id}>
                  {(provided, snapshot) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.droppableProps}
                      data-pan-column
                      className={`flex-1 p-4 overflow-y-auto touch-none transition-colors ${snapshot.isDraggingOver ? 'bg-primary/5' : ''}`}
                    >
                      {column.tasks.map((task, index) => (
                        <Draggable key={task.id} draggableId={task.id} index={index}>
                          {(provided, snapshot) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                              className={`mb-4 p-5 bg-surface rounded-xl shadow-sm border ${colorTheme.borderClass}
                                transition-all active:scale-[0.98]
                                ${snapshot.isDragging ? 'shadow-md ring-2 ring-primary border-transparent z-50' : 'hover:shadow-md'}
                              `}
                            >
                              {editingCard?.id === task.id ? (
                                <div className="flex flex-col gap-3">
                                  <textarea
                                    autoFocus
                                    className="w-full p-3 border border-border-subtle rounded-lg text-lg bg-surface text-text-primary"
                                    value={editingCard.content}
                                    onChange={(e) => setEditingCard({ ...editingCard, content: e.target.value })}
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button onClick={() => setEditingCard(null)} className="p-3 bg-surface border border-border-subtle rounded-lg text-text-primary"><X size={20} /></button>
                                    <button onClick={() => { updateCardMutation.mutate({ id: task.id, content: editingCard.content }); setEditingCard(null); }} className="p-3 bg-success-surface text-success border border-success/25 rounded-lg"><Check size={20} /></button>
                                  </div>
                                </div>
                              ) : (
                                <div className="group">
                                  <div className="mb-4 flex items-start gap-2">
                                    <p className="min-w-0 flex-1 break-words text-xl leading-relaxed text-text-primary">{task.content}</p>
                                    <span
                                      {...provided.dragHandleProps}
                                      data-pan-ignore
                                      aria-label="Move card"
                                      className="shrink-0 cursor-grab rounded p-2 text-text-secondary active:cursor-grabbing"
                                    >
                                      <GripVertical size={20} aria-hidden="true" />
                                    </span>
                                  </div>
                                  <div className="flex justify-end gap-2 opacity-100 md:opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button onClick={() => setEditingCard({ id: task.id, content: task.content })} className="p-2 bg-surface border border-border-subtle text-text-secondary rounded-lg active:scale-95"><Edit2 size={20} /></button>
                                    <button onClick={() => deleteCardMutation.mutate(task.id)} className="p-2 bg-danger-surface text-danger border border-danger/25 rounded-lg active:scale-95"><Trash2 size={20} /></button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </Draggable>
                      ))}
                      {provided.placeholder}
                      
                      {newCardColumn === column.id ? (
                        <div className="mt-4 p-4 bg-surface rounded-xl shadow-sm border border-border-subtle">
                          <textarea
                            autoFocus
                            placeholder="Card title..."
                            className="w-full p-3 border border-border-subtle rounded-lg text-lg bg-surface text-text-primary"
                            value={newCardContent}
                            onChange={(e) => setNewCardContent(e.target.value)}
                          />
                          <div className="flex justify-end gap-2 mt-3">
                            <button onClick={() => setNewCardColumn(null)} className="p-3 bg-surface border border-border-subtle rounded-lg text-text-primary"><X size={20} /></button>
                            <button onClick={() => handleAddCard(column.id)} className="p-3 bg-primary text-on-primary rounded-lg"><Check size={20} /></button>
                          </div>
                        </div>
                      ) : (
                        <button 
                          onClick={() => setNewCardColumn(column.id)}
                          className="w-full py-4 mt-2 border-2 border-dashed border-border-subtle rounded-xl text-text-secondary hover:bg-surface hover:text-text-primary transition-colors flex items-center justify-center gap-2 active:scale-95"
                        >
                          <Plus size={24} /> Add Item
                        </button>
                      )}
                    </div>
                  )}
                </Droppable>
              </div>
            );
          })}          
        </div>
      </DragDropContext>
    </div>
  );
}
