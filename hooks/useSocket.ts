import { useEffect, useRef, useState } from 'react';
import { connectSocket, disconnectSocket, emitEvent, onEvent } from '../services/socketService';
import { getToken } from '../services/storageService';

type Handlers = Record<string, (payload: any) => void>;

// Connects while the component is mounted and subscribes to the given events.
// Example: useSocket({ newJob: (job) => ..., jobUpdated: (job) => ... })
// Event names must match what your backend emits.
export default function useSocket(handlers: Handlers = {}) {
  const [connected, setConnected] = useState(false);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    let cleanups: Array<() => void> = [];
    let cancelled = false;

    (async () => {
      const token = await getToken();
      if (!token || cancelled) return;

      const socket = connectSocket(token);
      const onConnect = () => setConnected(true);
      const onDisconnect = () => setConnected(false);
      socket.on('connect', onConnect);
      socket.on('disconnect', onDisconnect);
      if (socket.connected) setConnected(true);

      cleanups.push(() => socket.off('connect', onConnect));
      cleanups.push(() => socket.off('disconnect', onDisconnect));

      Object.keys(handlersRef.current).forEach((event) => {
        cleanups.push(onEvent(event, (payload: any) => handlersRef.current[event]?.(payload)));
      });
    })();

    return () => {
      cancelled = true;
      cleanups.forEach((fn) => fn());
      disconnectSocket();
      setConnected(false);
    };
  }, []);

  return { connected, emit: emitEvent };
}