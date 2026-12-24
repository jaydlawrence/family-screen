import { Router } from 'express';
import { constants } from 'node:fs';
import { open, readdir, type FileHandle } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import 'dotenv/config';

const photosDirectory = path.resolve(__dirname, '../../../client/photos', process.env.PHOTOS_DIR || '.');
const extensions = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

function isPhoto(name: string) {
  return !name.startsWith('.') && !/[\\/\0]/.test(name) && extensions.has(path.extname(name).toLowerCase());
}

export async function listPhotos() {
  try {
    const entries = await readdir(photosDirectory, { withFileTypes: true });
    return entries.filter(entry => entry.isFile() && isPhoto(entry.name)).map(entry => entry.name).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export const photosRouter = Router();
photosRouter.get('/:filename', async (req, res) => {
  const { filename } = req.params;
  if (!isPhoto(filename)) {
    res.sendStatus(404);
    return;
  }

  let file: FileHandle | undefined;
  try {
    file = await open(path.join(photosDirectory, filename),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    if (!(await file.stat()).isFile()) {
      res.sendStatus(404);
      return;
    }
    res.type(path.extname(filename)).setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    await pipeline(file.createReadStream(), res);
  } catch {
    if (!res.headersSent && !res.destroyed) res.sendStatus(404);
  } finally {
    await file?.close();
  }
});
