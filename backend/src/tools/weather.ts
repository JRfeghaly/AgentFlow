import { ToolResult } from "./types.js";

type GeocodeResult = {
  results?: Array<{
    name: string;
    latitude: number;
    longitude: number;
    country: string;
  }>;
};

type ForecastResult = {
  current?: {
    temperature_2m?: number;
    wind_speed_10m?: number;
  };
};

export async function runWeatherLookup(
  payload?: Record<string, unknown>
): Promise<ToolResult> {
  const location = typeof payload?.location === "string" ? payload.location : "";

  if (!location) {
    return {
      tool: "weather.lookup",
      success: false,
      error: "Missing location"
    };
  }

  const geoUrl = new URL("https://geocoding-api.open-meteo.com/v1/search");
  geoUrl.searchParams.set("name", location);
  geoUrl.searchParams.set("count", "1");
  geoUrl.searchParams.set("language", "en");
  geoUrl.searchParams.set("format", "json");

  const geoRes = await fetch(geoUrl);
  const geoData = (await geoRes.json()) as GeocodeResult;

  const hit = geoData.results?.[0];
  if (!hit) {
    return {
      tool: "weather.lookup",
      success: false,
      error: `No results for "${location}"`
    };
  }

  const forecastUrl = new URL("https://api.open-meteo.com/v1/forecast");
  forecastUrl.searchParams.set("latitude", String(hit.latitude));
  forecastUrl.searchParams.set("longitude", String(hit.longitude));
  forecastUrl.searchParams.set("current", "temperature_2m,wind_speed_10m");

  const forecastRes = await fetch(forecastUrl);
  const forecast = (await forecastRes.json()) as ForecastResult;

  return {
    tool: "weather.lookup",
    success: true,
    data: {
      location: `${hit.name}, ${hit.country}`,
      temperatureC: forecast.current?.temperature_2m ?? null,
      windKph: forecast.current?.wind_speed_10m ?? null
    }
  };
}
