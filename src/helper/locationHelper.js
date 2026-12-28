// locationHelper.js
import fetch from "node-fetch";
 
const API_KEY = process.env.GEOAPIFY_KEY
 
// In-memory cache (reduces API calls massively)
const cache = new Map();
 
function cleanLower(s) {
  return (s || "").trim().toLowerCase();
}
 
async function geoapifyLookup(raw) {
  if (!raw) return null;
 
  const url = `https://api.geoapify.com/v1/geocode/search?text=${encodeURIComponent(
    raw
  )}&format=json&limit=1&apiKey=${API_KEY}`;
 
  try {
    const res = await fetch(url);
 
    if (!res.ok) {
      console.warn("Geoapify Error:", res.status);
      return null;
    }
 
    const json = await res.json();
    if (!json.features || json.features.length === 0) return null;
 
    const p = json.features[0].properties;
 
    const city = cleanLower(p.city || p.town || p.village || "");
    const state = cleanLower(p.state || "");
    const country = cleanLower(p.country || "");
 
    // Build "city, state, country"
    const formatted = [city, state, country].filter(Boolean).join(", ");
 
    return {
      city,
      state,
      country,
      formatted,
      source: "geoapify",
    };
  } catch (err) {
    console.warn("Geoapify fetch failed:", err.message);
    return null;
  }
}
 
export async function normalizeLocation(raw) {
  if (!raw || !raw.trim()) return null;
 
  const key = cleanLower(raw);
 
  // Return cached if exists
  if (cache.has(key)) return cache.get(key);
 
  // Try Geoapify
  const geo = await geoapifyLookup(raw);
 
  const result =
    geo ||
    {
      city: "",
      state: "",
      country: "",
      formatted: key, //s fallback to raw lowercase
      source: "fallback",
    };
 
  // Save in cache
  cache.set(key, result);
 
  return result;
}
 
export default normalizeLocation;