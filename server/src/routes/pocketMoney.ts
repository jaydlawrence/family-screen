import { Router } from 'express';
import { fetchPocketMoney } from '../services/googleSheetsSync';

export const pocketMoneyRouter = Router();

pocketMoneyRouter.get('/', async (req, res) => {
  const data = await fetchPocketMoney();
  if (data === null) {
    return res.status(500).json({ error: 'Failed to fetch pocket money' });
  }
  res.json(data);
});
