// Same table as technician-dashboard.js (used on the request cards)
export const TECHNICIAN_EARNINGS = {
  Painter: 400,
  Electrician: 400,
  Plumber: 300,
  Carpenter: 350,
  "AC Repair": 650,
  "Appliance Repair": 450,
  Cleaner: 250,
  Mechanic: 500,
  "Pest Control": 550,
  "CCTV Repair": 550,
  "Lock Repair": 300,
  Housemaid: 350,
};

export function earningForService(service) {
  const name = String(service || "").trim().toLowerCase();
  const key = Object.keys(TECHNICIAN_EARNINGS).find(
    (k) => k.toLowerCase() === name
  );
  return key ? TECHNICIAN_EARNINGS[key] : 0;
}
