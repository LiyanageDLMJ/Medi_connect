const TOKEN_KEY = 'token';
const USER_ID_KEY = 'userId';
const USER_TYPE_KEY = 'userType';

export interface SignInResult {
  token: string;
  user: { id: string; userType: string };
}

export const saveSession = ({ token, user }: SignInResult) => {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_ID_KEY, user.id);
  localStorage.setItem(USER_TYPE_KEY, user.userType);
};

export const getToken = () => localStorage.getItem(TOKEN_KEY);

// A full reload drops the old session's state and socket.
export const signOut = () => {
  localStorage.clear();
  window.location.assign('/login');
};
