/**
 * The setup every pack starts from: nothing but its venues' names. A pack
 * without a setup.ts of its own gets a database with its venues, tickets that
 * carry each venue's name, ordering on, no reservations, no floor and no
 * menu; the owner draws the floor and enters the menu in the admin.
 */
import { defineSetup } from '../types-data';

export default defineSetup({ venues: {} });
