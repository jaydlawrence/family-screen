import { useSystemStatus } from '../hooks/useSystemStatus';

export function SyncNotice({ calendar, trello }: { calendar: boolean; trello: boolean }) {
  const { data, isError } = useSystemStatus();
  if (isError) {
    return <p role="status" className="px-6 py-2 bg-warning-surface text-warning">Sync status unavailable</p>;
  }

  const messages = [
    ...(calendar && data?.googleCalendar.stale ? ['Calendar data may be out of date'] : []),
    ...(trello && data?.trello.stale ? ['Trello data may be out of date'] : []),
  ];
  return messages.length ? (
    <p role="status" className="px-6 py-2 bg-warning-surface text-warning font-semibold">{messages.join(' · ')}</p>
  ) : null;
}
