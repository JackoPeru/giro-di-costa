// Shared by the race, garage and server. Data lives in garage-data.js so the old-phone controller can load it too.
import './garage-data.js';
const {VEHICLES, ENGINES, TIRES, normalizeLoadout, vehicleStats} = globalThis.GIRO_GARAGE_DATA;
export {VEHICLES, ENGINES, TIRES, normalizeLoadout, vehicleStats};
