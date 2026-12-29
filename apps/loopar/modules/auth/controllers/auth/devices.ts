/** Where a user is signed in, as it is told: the browser and the system, not what the browser says of itself. */
import { deviceOf, loopar } from "loopar";
import type { Device } from "../../forms/profile/device.ts";

export const devices = (user?: string): Device[] => loopar.auth.signedIn(user).map(({ id, agent, ip, at, seen, mine }) => ({ id, ...deviceOf(agent), ip, at, seen, mine }));
