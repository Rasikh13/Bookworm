import axios, {
  AxiosInstance,
  InternalAxiosRequestConfig,
  AxiosResponse,
} from "axios";

// Extend AxiosResponse to hold the original API response envelope
declare module "axios" {
  export interface AxiosResponse {
    envelope?: any;
  }
}

// .NET backend
const API_BASE_URL = "http://localhost:8081/api/v1";

const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

/* ================= REQUEST INTERCEPTOR ================= */

api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    // Public authentication endpoints
    // do not require an Authorization token.
    if (
      config.url?.includes("/auth/login") ||
      config.url?.includes("/auth/register")
    ) {
      return config;
    }

    const token = sessionStorage.getItem("token");

    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

/* ================= RESPONSE INTERCEPTOR ================= */

api.interceptors.response.use(
  (response: AxiosResponse) => {
    /*
     * Backend response format:
     *
     * {
     *   success: true,
     *   message: "OK",
     *   data: {...},
     *   timestamp: "..."
     * }
     *
     * Store the original envelope and expose only `data`
     * to the frontend.
     */

    if (
      response.data &&
      typeof response.data === "object" &&
      "data" in response.data &&
      "success" in response.data
    ) {
      response.envelope = response.data;
      response.data = response.data.data;
    }

    return response;
  },
  (error) => {
    // Unauthorized
    if (error.response?.status === 401) {
      sessionStorage.removeItem("token");
      sessionStorage.removeItem("user");

      if (window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
    }

    // Use backend error message when available
    const backendMessage = error.response?.data?.message;

    if (backendMessage) {
      error.message = backendMessage;
    }

    return Promise.reject(error);
  }
);

/* ================= FILE URL ================= */

/*
 * API origin:
 *
 * http://localhost:8081
 *
 * This is used for files such as:
 *
 * /Books-images/whispering_woods.jpg
 */

const apiOrigin = API_BASE_URL.replace(/\/api\/v1\/?$/, "");

export const resolveFileUrl = (
  path?: string | null
): string => {
  if (!path) {
    return "/fallback-book.png";
  }

  // Already an absolute URL
  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  return `${apiOrigin}${path.startsWith("/") ? "" : "/"}${path}`;
};

export default api;