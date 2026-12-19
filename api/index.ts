import { getInitializedApp } from '../server.ts';

export default async function handler(req: any, res: any) {
  const app = await getInitializedApp();
  return app(req, res);
}
