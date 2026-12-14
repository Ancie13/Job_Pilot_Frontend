/**
 * Central API origin configuration.
 *
 * The Vite mode selects the default backend:
 * - development / `vite build --mode development` -> local Django server
 * - production (and every other build mode) -> deployed Azure Django server
 *
 * `VITE_API_BASE_URL` may override the default, but production builds reject
 * localhost and relative values so they can never silently send API calls to
 * the static-site origin or to a developer machine.
 */

const LOCAL_API_BASE_URL = "http://localhost:8000";
const PRODUCTION_API_BASE_URL =
  "https://jobpilot-api-acbefucjfjfch9df.westeurope-01.azurewebsites.net";

function normalizeConfiguredBaseUrl(value: string | undefined) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return "";
  if (!/^https?:\/\//i.test(trimmed)) return "";
  return trimmed.replace(/\/+$/, "");
}

function isLocalhostUrl(value: string) {
  return /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(value);
}

const isDevelopmentMode =
  import.meta.env.DEV || import.meta.env.MODE === "development";
const fallbackBaseUrl = isDevelopmentMode
  ? LOCAL_API_BASE_URL
  : PRODUCTION_API_BASE_URL;
const configuredBaseUrl = normalizeConfiguredBaseUrl(
  import.meta.env.VITE_API_BASE_URL,
);
const candidateBaseUrl = configuredBaseUrl || fallbackBaseUrl;
const isSafeForMode =
  isDevelopmentMode || !isLocalhostUrl(candidateBaseUrl);

export const apiBaseUrl = isSafeForMode
  ? candidateBaseUrl
  : PRODUCTION_API_BASE_URL;

if (!isDevelopmentMode && !isSafeForMode) {
  console.warn(
    "VITE_API_BASE_URL points to localhost in a production build. " +
      "JobPilot will use the deployed API instead.",
  );
}
