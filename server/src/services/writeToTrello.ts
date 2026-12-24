export class TrelloWriteError extends Error {
  constructor(readonly status: number) {
    super(`Trello write returned HTTP ${status}`);
  }
}

export async function writeToTrello(url: string, method: 'POST' | 'PUT' | 'DELETE'): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { method, redirect: 'error' });
  } catch {
    throw new Error('Trello did not confirm the write');
  }

  if (!response.ok) {
    throw new TrelloWriteError(response.status);
  }
  return response;
}
