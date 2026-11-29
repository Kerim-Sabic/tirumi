import { describe, expect, it } from 'vitest';
import { categoryPath, menuHref, sectionSlug } from './menu-sections';

describe('menu sections', () => {
  it('slugs the subcategory names the restaurant uses', () => {
    expect(sectionSlug('Kids Menu')).toBe('kids-menu');
    expect(sectionSlug('Filter Coffee')).toBe('filter-coffee');
    expect(sectionSlug('Café & Tea')).toBe('cafe-tea');
    expect(sectionSlug('  Burgers ')).toBe('burgers');
  });

  it('routes the three categories to their pages', () => {
    expect(categoryPath('Drinks')).toBe('/menu/zelena-basta/drinks/');
    expect(categoryPath('Desserts')).toBe('/menu/zelena-basta/desserts/');
    expect(categoryPath('Brunch Specials')).toBe('/menu/zelena-basta/brunch-specials/');
  });

  it('keeps the table and token on the link, and drops them when absent', () => {
    expect(menuHref('Food', { section: 'Burgers', table: '7', token: 'abc' }))
      .toBe('/menu/zelena-basta/food/?section=burgers&table=7&token=abc');
    expect(menuHref('Food')).toBe('/menu/zelena-basta/food/');
  });

});
