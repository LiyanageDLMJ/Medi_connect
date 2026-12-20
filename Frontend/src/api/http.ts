import axios from 'axios';
import { getToken, signOut } from '../auth/session';

export const API_BASE = window.location.origin.includes('localhost') ? 'http://localhost:3000' : window.location.origin;

const API_ORIGIN = new URL(API_BASE).origin;

// Not sent to /auth, so a failed sign-in (401) does not sign the user out.
const needsToken = (url: string) => {
  const target = new URL(url, window.location.href);
  return target.origin === API_ORIGIN && !target.pathname.startsWith('/auth/');
};

const requestUrl = (input: RequestInfo | URL) => (input instanceof Request ? input.url : String(input));

export const installSessionToken = () => {
  const browserFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const token = getToken();
    if (!token || !needsToken(requestUrl(input))) return browserFetch(input, init);

    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set('Authorization', `Bearer ${token}`);
    const response = await browserFetch(input, { ...init, headers });
    if (response.status === 401) signOut();
    return response;
  };

  axios.interceptors.request.use((config) => {
    const token = getToken();
    if (token && needsToken(axios.getUri(config))) config.headers.set('Authorization', `Bearer ${token}`);
    return config;
  });
  axios.interceptors.response.use(undefined, (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401 && error.config?.headers?.Authorization) signOut();
    return Promise.reject(error);
  });
};
