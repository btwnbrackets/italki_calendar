export default defineContentScript({
  matches: ['https://*.italki.com/*'],
  runAt: 'document_start',
  world: 'MAIN',
  main() {
    const targetPath = '/api/v2/user/my_calendar';
    const messageType = 'ITALKI_CALENDAR_LESSONS_CAPTURED';

    const isCalendarUrl = (url: unknown) => {
      if (typeof url !== 'string') return false;

      try {
        return new URL(url, window.location.origin).pathname.includes(targetPath);
      } catch {
        return url.includes(targetPath);
      }
    };

    const publish = (payload: unknown) => {
      window.postMessage({ type: messageType, payload }, window.location.origin);
    };

    const originalFetch = window.fetch;
    window.fetch = async (...args) => {
      const response = await originalFetch(...args);

      try {
        const request = args[0];
        const url =
          typeof request === 'string' || request instanceof URL
            ? String(request)
            : request?.url;

        if (isCalendarUrl(url)) {
          response
            .clone()
            .json()
            .then(publish)
            .catch((error) => {
              console.warn('italki exporter could not read fetch response', error);
            });
        }
      } catch (error) {
        console.warn('italki exporter fetch hook failed', error);
      }

      return response;
    };

    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSend = XMLHttpRequest.prototype.send;
    const xhrUrls = new WeakMap<XMLHttpRequest, string>();

    XMLHttpRequest.prototype.open = function (
      method: string,
      url: string | URL,
      async = true,
      username?: string | null,
      password?: string | null,
    ) {
      xhrUrls.set(this, String(url));

      return Reflect.apply(originalOpen, this, [method, url, async, username, password]);
    };

    XMLHttpRequest.prototype.send = function (...args) {
      this.addEventListener('load', function () {
        try {
          const url = xhrUrls.get(this);
          if (!isCalendarUrl(url)) return;

          publish(JSON.parse(this.responseText));
        } catch (error) {
          console.warn('italki exporter could not read XHR response', error);
        }
      });

      return originalSend.apply(this, args);
    };
  },
});
