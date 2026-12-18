import { getDeviceSignals } from "./device";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function rawFetch(
  path: string,
  options: RequestInit = {},
  retryRefresh = true
): Promise<Response> {
  const { fingerprint, platform } = getDeviceSignals();
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  headers.set("X-Device-Fingerprint", fingerprint);
  headers.set("X-Device-Platform", platform);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  if (response.status === 401 && retryRefresh && !path.startsWith("/auth/")) {
    const refreshed = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: {
        "X-Device-Fingerprint": fingerprint,
        "X-Device-Platform": platform,
      },
    });

    if (refreshed.ok) {
      return rawFetch(path, options, false);
    }
  }

  return response;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await rawFetch(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data.error || "API_ERROR",
      data.message || "Error al comunicarse con el servidor."
    );
  }
  return data as T;
}

export async function apiFetchBlob(path: string, options: RequestInit = {}): Promise<Blob> {
  const res = await rawFetch(path, options);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      data.error || "API_ERROR",
      data.message || "No se pudo cargar el documento."
    );
  }
  return res.blob();
}
