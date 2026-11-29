export const defaults = Object.freeze({
  theme: 'reference', art: 'on', language: 'en', format: 'natural', detail: 'balanced',
});

const allowed = {
  theme: ['reference', 'light', 'dark'],
  art: ['on', 'off'],
  language: ['en', 'ru'],
  format: ['natural', 'sections'],
  detail: ['brief', 'balanced', 'detailed'],
};

export function registerPreferences(app, { store, invalid }) {
  const reply = res => res.json({ settings: store.settings(), directory: store.directory });
  app.get('/api/settings', (req, res) => reply(res));
  app.patch('/api/settings', (req, res) => {
    const patch = req.body;
    if (!patch || Array.isArray(patch) || Object.entries(patch).some(([key, value]) => !Object.hasOwn(allowed, key) || !allowed[key].includes(value))) {
      invalid('Недопустимое значение настройки.');
    }
    store.patchSettings(patch);
    reply(res);
  });
  app.delete('/api/settings', (req, res) => {
    store.patchSettings(defaults);
    reply(res);
  });
}
