/** Import-free (server and client): how a page knows, before first paint, that it runs inside Jboo. */

/** Set on <html> by `embeddedDetectScript`; the login page hides its form under it. */
export const EMBEDDED_ATTR = "data-jboo-embedded";

/** The SDK's own test — Jboo desktop's preload bridge, or a parent window (CSP lets only us and Jboo frame us). */
export const embeddedDetectScript = `(function(){try{if(window.JbooAppBridge||window.parent!==window)document.documentElement.setAttribute("${EMBEDDED_ATTR}","")}catch(e){}})();`;
