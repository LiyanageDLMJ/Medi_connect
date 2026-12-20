import { io, Socket } from "socket.io-client";
import { API_BASE } from "../../api/http";
import { getToken, signOut } from "../../auth/session";

let socket: Socket | null = null;

export const initiateSocket = () => {
  const token = getToken();
  if (socket || !token) return;
  socket = io(API_BASE, { auth: { token } });
  socket.on("connect_error", (err) => {
    if (err.message === "unauthorized") signOut();
  });
  // The server disconnects when the token expires.
  socket.on("disconnect", (reason) => {
    if (reason === "io server disconnect") signOut();
  });
};

export const getSocket = () => socket;

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};
