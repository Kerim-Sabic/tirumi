/** Inventory: its admin navigation entry (src/components/admin/nav/admin-nav.ts NavPage). */
import { Warehouse } from 'lucide-react';
import type { NavPage } from '@/components/admin/nav/admin-nav';

const navPages: NavPage[] = [
  {
    label: 'Inventory', path: '/admin/inventory', icon: Warehouse, area: 'menu',
    about: 'Ingredients, recipes, goods in, counts',
    keywords: ['inventory', 'stock', 'ingredients', 'ingredient', 'recipe', 'recipes', 'normativ', 'normativi', 'goods in', 'goods receipt', 'delivery',
      'primka', 'supplier', 'suppliers', 'count', 'stocktake', 'popis', 'shortage', 'surplus', 'manjak', 'višak', 'write off', 'otpis', 'breakage', 'spoilage',
      'food cost', 'cost', 'margin', 'waste', 'kalkulacija', 'zalihe', 'skladište', 'nabavka', 'low stock', 'storno', 'accountant', 'csv'],
  },
];

export default navPages;
