import { spawn } from "node:child_process";

/**
 * Can a browser opened here be seen by whoever uses this terminal? Not over
 * SSH (it would open on the server's screen, if it has one), nor on a Linux
 * without a graphical session.
 */
function hasBrowser() {
  const display = !!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  if (display) return true;
  if (process.env.SSH_CONNECTION || process.env.SSH_TTY) return false;
  return process.platform === "darwin" || process.platform === "win32" || !!process.env.WSL_DISTRO_NAME;
}

/** Open `url` in the browser; false when there is none (the caller shows the URL). */
export function openUrl(url): Promise<boolean> {
  if (!hasBrowser()) return Promise.resolve(false);
  const [cmd, args] =
    process.platform === "darwin" ? ["open", [url]] :
    process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] :
    ["xdg-open", [url]];
  // A missing command is reported by the "error" event, not thrown; without
  // a listener it would end the TUI.
  return new Promise((resolve) => {
    try {
      const child = spawn(cmd, args, { stdio: "ignore", detached: true });
      child.once("error", () => resolve(false));
      child.once("spawn", () => { child.unref(); resolve(true); });
    } catch (_) {
      resolve(false);
    }
  });
}
