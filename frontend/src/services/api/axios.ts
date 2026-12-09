import axios, { AxiosRequestConfig } from "axios";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

const instance = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(
        `${API_BASE_URL}/auth/refresh`,
        {},
        { withCredentials: true }
      )
      .then((res) => {
        const token = res.data?.data?.token ?? res.data?.token ?? null;
        if (token && typeof window !== "undefined") {
          try {
            localStorage.setItem("auth_token", token);
            document.cookie = `auth_token=${token}; path=/; max-age=${60 * 60 * 24 * 7}; SameSite=Lax`;
          } catch {}
        }
        return token;
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

instance.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    try {
      const token = localStorage.getItem("auth_token");
      if (token && !config.headers?.Authorization) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch {}
  }
  return config;
});

function formatApiError(error: any): Error {
  const data = error.response?.data;
  let message = data?.message || data?.error || error.message || "An unexpected error occurred";

  // Extract detailed Zod validation messages if present
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    const fieldMessages = data.errors
      .map((e: any) => {
        if (typeof e === "string") return e;
        if (e?.field && /^(required|invalid)/i.test(String(e.message || ""))) {
          return `${e.field}: ${e.message}`;
        }
        return e?.message;
      })
      .filter(Boolean);
    if (fieldMessages.length > 0) {
      message = fieldMessages.join(". ");
    }
  }

  if (message === "Endpoint not found") {
    message =
      "The server is out of date and is missing this feature. Restart the backend (run npm run dev in the backend folder), then try again.";
  }

  return new Error(message);
}

instance.interceptors.response.use(
  (response) => response.data?.data ?? response.data,
  async (error) => {
    const originalRequest = error.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;
    const status = error.response?.status;
    const reqUrl = String(originalRequest?.url || "");

    const isAuthEndpoint =
      reqUrl.includes("/auth/login") ||
      reqUrl.includes("/auth/register") ||
      reqUrl.includes("/auth/refresh") ||
      reqUrl.includes("/auth/logout");

    if (status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return instance(originalRequest);
      }

      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem("auth_token");
          document.cookie = "auth_token=; path=/; max-age=0";
        } catch {}
      }
    }

    // The server refused a change because the free trial expired: tell the app so it can explain
    if (status === 403 && error.response?.data?.code === "TRIAL_EXPIRED" && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("trial-expired", { detail: { message: error.response.data.message } }));
    }

    return Promise.reject(formatApiError(error));
  }
);

export const api = {
  get: <T = any>(url: string, config?: any): Promise<T> =>
    instance.get(url, config) as unknown as Promise<T>,
  post: <T = any>(url: string, data?: any, config?: any): Promise<T> =>
    instance.post(url, data, config) as unknown as Promise<T>,
  put: <T = any>(url: string, data?: any, config?: any): Promise<T> =>
    instance.put(url, data, config) as unknown as Promise<T>,
  patch: <T = any>(url: string, data?: any, config?: any): Promise<T> =>
    instance.patch(url, data, config) as unknown as Promise<T>,
  delete: <T = any>(url: string, config?: any): Promise<T> =>
    instance.delete(url, config) as unknown as Promise<T>,
};

export default api;
