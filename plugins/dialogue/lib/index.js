/**
 * dsh-companion-suite-dialogue — host half (forked from our dsh-dialogue-viewer).
 *
 * The plugin has no server-side behaviour: all work happens in the browser
 * half (lib/client.js), which the client modules loader picks up from the
 * `dsh.client` declaration in package.json. This entry only exists so the
 * bundle can be inserted into a profile like any other plugin.
 */

export const name = 'dsh-companion-suite-dialogue'

export function apply() {
  // Nothing to do on the host.
}
