import { createContext, ReactNode, useContext, useState } from 'react';

type Ctx = { online: boolean; setOnline: (v: boolean) => void };

const AvailabilityContext = createContext<Ctx>({ online: false, setOnline: () => {} });

export function AvailabilityProvider({ children }: { children: ReactNode }) {
  // TODO: load from backend, and on toggle call PUT /technician/availability/:id
  // (the web app also asks for location permission before going Available)
  const [online, setOnline] = useState(false);
  return (
    <AvailabilityContext.Provider value={{ online, setOnline }}>
      {children}
    </AvailabilityContext.Provider>
  );
}

export const useAvailability = () => useContext(AvailabilityContext);