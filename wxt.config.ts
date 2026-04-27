import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  manifest: {
    name: 'italki Lesson Calendar Exporter',
    description: 'Export captured italki past lessons as an ICS calendar file.',
    version: '1.0.0',
    permissions: ['downloads', 'storage'],
    host_permissions: ['https://*.italki.com/*', 'https://api.italki.com/*'],
    homepage_url: 'https://github.com/btwnbrackets/italki_calendar',
    browser_specific_settings: {
      gecko: {
        id: 'italki-calendar@btwnbrackets.github',
        data_collection_permissions: {
          required: ['none'],
        },
      },
    },
  },
});
