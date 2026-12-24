import { Router } from 'express';
import { fetchMealPlan } from '../services/googleSheetsSync';

export const mealsRouter = Router();

mealsRouter.get('/', async (req, res) => {
  const data = await fetchMealPlan();
  if (data === null) {
    return res.status(500).json({ error: 'Failed to fetch meal plan' });
  }
  res.json(data);
});
