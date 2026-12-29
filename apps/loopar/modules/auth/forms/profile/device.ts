/** A place where a user is signed in, as it is told to the page (controllers/auth/devices.ts). */
export interface Device { id: string; browser: string; system: string; phone: boolean; ip: string; at: number; seen: number; mine: boolean }
