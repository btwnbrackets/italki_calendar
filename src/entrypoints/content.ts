export default defineContentScript({
  matches: ['https://*.italki.com/*'],
  runAt: 'document_start',
  main() {
    window.addEventListener('message', (event) => {
      if (event.source !== window) return;

      const message = event.data;
      if (!message || message.type !== 'ITALKI_CALENDAR_LESSONS_CAPTURED') return;

      browser.runtime.sendMessage({
        type: 'CALENDAR_LESSONS_CAPTURED',
        payload: message.payload,
        capturedAt: new Date().toISOString(),
      });
    });
  },
});
