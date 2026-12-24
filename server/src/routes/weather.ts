import { Router } from 'express';
import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

export const weatherRouter = Router();

const API_KEY = process.env.OPENWEATHER_API_KEY;
const CITY = process.env.WEATHER_CITY || 'Austin,TX,US';

weatherRouter.get('/current', async (req, res) => {
  try {
    if (!API_KEY) {
      throw new Error('OpenWeather API Key not configured');
    }

    // Fetch 5-day forecast (includes current and future)
    const response = await axios.get(`https://api.openweathermap.org/data/2.5/forecast`, {
      timeout: 10_000,
      params: {
        q: CITY,
        appid: API_KEY,
        units: 'imperial',
      }
    });

    const data = response.data;
    const current = data.list[0];
    
    // Group by day for forecast
    const dailyData: Record<string, any> = {};
    const hourlyTrend: any[] = [];
    
    for (const item of data.list) {
      const date = new Date(item.dt * 1000).toLocaleDateString();
      
      // Hourly trend for the next 24 hours
      if (hourlyTrend.length < 12) { // Next 36 hours (3h * 12)
        hourlyTrend.push({
          time: new Date(item.dt * 1000).toLocaleTimeString([], { hour: 'numeric' }),
          temp: Math.round(item.main.temp),
          precip: Math.round((item.pop || 0) * 100),
        });
      }

      if (!dailyData[date]) {
        const dt = new Date(item.dt * 1000);
        dailyData[date] = {
          dayName: dt.toLocaleDateString([], { weekday: 'long' }),
          dayNumber: dt.getDate(),
          temps: [],
          conditions: [],
          icons: [],
        };
      }
      dailyData[date].temps.push(item.main.temp);
      dailyData[date].conditions.push(item.weather[0].main);
      dailyData[date].icons.push(item.weather[0].icon);
    }

    const forecast = Object.values(dailyData).map(day => ({
      dayName: day.dayName,
      dayNumber: day.dayNumber,
      min: Math.round(Math.min(...day.temps)),
      max: Math.round(Math.max(...day.temps)),
      condition: day.conditions[0],
      icon: day.icons[0],
    })).slice(1, 5);

    res.json({
      city: data.city.name,
      temperature: Math.round(current.main.temp),
      condition: current.weather[0].main,
      description: current.weather[0].description,
      high: Math.round(Math.max(...data.list.slice(0, 8).map((i: any) => i.main.temp_max))),
      low: Math.round(Math.min(...data.list.slice(0, 8).map((i: any) => i.main.temp_min))),
      precipitation: `${Math.round((current.pop || 0) * 100)}%`,
      humidity: current.main.humidity,
      wind: Math.round(current.wind.speed),
      sunrise: new Date(data.city.sunrise * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      sunset: new Date(data.city.sunset * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
      solarTimes: { sunrise: data.city.sunrise, sunset: data.city.sunset },
      icon: current.weather[0].icon,
      forecast,
      hourlyTrend,
    });
  } catch (error: any) {
    console.error('[Weather] Forecast request failed');
    res.status(500).json({ error: 'Failed to fetch weather data' });
  }
});
