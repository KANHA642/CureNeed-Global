import { all } from './server';
import { serviceCatalog } from './catalog';
export type Service = { id: string; title: string; category: string; description: string; active: number; hidden?: boolean };
export async function loadServices(): Promise<Service[]> {
  const custom = await all('SELECT id,title,category,description,active FROM services');
  const merged = new Map<string, Service>(serviceCatalog.map(service => [service.id, service]));
  for (const service of custom) merged.set(service.id, { ...merged.get(service.id), ...service });
  return [...merged.values()];
}
