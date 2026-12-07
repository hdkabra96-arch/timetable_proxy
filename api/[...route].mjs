import { createApp, ensureServerReady } from '../server/dist/index.js';

const app = createApp();

export default async function handler(req, res) {
  await ensureServerReady();
  return app(req, res);
}
