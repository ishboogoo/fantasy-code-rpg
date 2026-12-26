const OPENS = 9;
const CLOSES = 17;

export function isOpen(hour, day) {
  if (day === "sun") return false;
  return hour >= OPENS && hour <= CLOSES;
}

export function signText(hour, day) {
  return isOpen(hour, day) ? "Open" : "Closed";
}
