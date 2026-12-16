import { pushMessage } from "./push-message.ts";

/** Push notifications (ticket #22): show them, and open their page when tapped. */
export function installPush(sw: ServiceWorkerGlobalScope) {
  sw.addEventListener("push", (event) => {
    const { title, options } = pushMessage(event.data?.text());
    event.waitUntil(sw.registration.showNotification(title, options));
  });

  sw.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const path = (event.notification.data as { url?: string } | null)?.url ?? "/";
    const url = new URL(path, sw.location.origin).href;
    event.waitUntil(
      (async () => {
        const windows = await sw.clients.matchAll({ type: "window", includeUncontrolled: true });
        const exists = windows.find((w) => new URL(w.url).origin === sw.location.origin);
        if (exists) {
          await exists.focus();
          // navigate() only works on windows this worker controls.
          if (await exists.navigate(url).catch(() => null)) return;
        }
        await sw.clients.openWindow(url);
      })(),
    );
  });
}
