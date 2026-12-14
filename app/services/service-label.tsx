import { ChartNoAxesCombined, PenTool, Workflow, PanelsTopLeft, Layers } from 'lucide-react';
import { serviceGroups } from '@/lib/catalog';

const icons = { research: ChartNoAxesCombined, design: PenTool, automation: Workflow, web: PanelsTopLeft };

export default function ServiceLabel({ category }: { category: string }) {
  const group = serviceGroups.find(item => item.name === category);
  const Icon = group ? icons[group.slug] : Layers;
  return <span className="service-label"><Icon size={20} aria-hidden/>{category}</span>;
}
