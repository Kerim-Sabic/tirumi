/**
 * The sign-in pages in the demo (demo mode only): /admin/login and
 * /waiter/login. Nobody has a password to type, so instead of the forms they
 * offer each demo account as one tap. Normally these pages are never seen —
 * a staff screen signs its account in by itself (src/demo/session.ts) — only
 * after someone signs out.
 */
import { useEffect } from 'react';
import { ChefHat, LayoutDashboard, MonitorPlay, UserRound } from 'lucide-react';
import { ACCOUNTS, PRODUCT, RESTAURANT, type DemoArea } from '../brand';
import { clearSignedOut } from '../session';
import { DemoMonogram, TirumiLogo } from './Brand';
import { useStaffChrome } from '@/components/staff/useStaffDocument';
import './demo.css';

const CHOICES: { area: DemoArea; href: string; title: string; note: string; icon: typeof UserRound }[] = [
  { area: 'admin', href: '/admin', title: 'Owner', note: 'The admin: sales, menu, team', icon: LayoutDashboard },
  { area: 'waiter', href: '/waiter', title: 'Waiter', note: 'Amra’s phone, on the terrace', icon: UserRound },
  { area: 'kitchen', href: '/kitchen', title: 'Kitchen', note: 'The kitchen display', icon: ChefHat },
  { area: 'monitor', href: '/waiter/monitor', title: 'Floor monitor', note: `Waiters tap their name and PIN ${RESTAURANT.floorPin}`, icon: MonitorPlay },
];

const DemoLogin = () => {
  useStaffChrome('product');
  useEffect(() => {
    document.title = `${RESTAURANT.name} — sign in · ${PRODUCT.name} demo`;
    document.documentElement.setAttribute('dir', 'ltr');
    document.documentElement.setAttribute('lang', 'en');
  }, []);

  return (
    <div className="demo-surface relative flex min-h-screen items-center justify-center overflow-hidden px-6 py-10 font-sans antialiased">
      <span aria-hidden className="demo-orb demo-orb--tomato -right-12 bottom-[5%] h-32 w-32 sm:bottom-auto sm:right-[8%] sm:top-[12%] sm:h-44 sm:w-44" />
      <span aria-hidden className="demo-orb demo-orb--butter left-[6%] top-[68%] hidden h-16 w-16 sm:block" />
      <span aria-hidden className="demo-orb demo-orb--mint -left-6 top-[8%] h-20 w-20 sm:left-[12%]" />
      <div className="relative w-full max-w-sm">
        <div className="flex flex-col items-center text-center">
          <DemoMonogram className="h-20 w-20 rounded-[22px] shadow-[0_18px_30px_-16px_rgba(51,71,59,0.7)]" />
          <h1 className="demo-h2 mt-5 text-[2.3rem] text-[#1F2A3B]">{RESTAURANT.name}</h1>
          <p className="mt-2 text-[13px] font-bold uppercase tracking-[0.08em] text-[#A93516]">{RESTAURANT.tagline}</p>
        </div>
        <p className="mt-8 text-center text-[15px] font-medium text-[#4A5466]">This is a demo: choose who to sign in as. No password needed.</p>
        <div className="mt-5 space-y-3">
          {CHOICES.map((choice) => (
            <a
              key={choice.area}
              href={choice.href}
              onClick={() => clearSignedOut(choice.area)}
              className="demo-card group flex items-center gap-4 rounded-[22px] px-4 py-3.5 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#C23E1C]"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#EDE2D6] text-[#1F2A3B] transition-colors group-hover:bg-[#C23E1C] group-hover:text-white">
                <choice.icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-extrabold leading-tight tracking-[-0.02em] text-[#1F2A3B]">{choice.title}</span>
                <span className="block text-xs font-medium text-[#5B6474]">{choice.note} · {ACCOUNTS[choice.area].label}</span>
              </span>
            </a>
          ))}
        </div>
        <a href="/" className="mt-7 block text-center text-sm font-bold text-[#1F2A3B] underline decoration-[1.5px] underline-offset-4 hover:decoration-[#C23E1C]">
          All demo screens
        </a>
        <p className="mt-8 flex items-center justify-center gap-2 text-xs font-semibold text-[#5B6474]">
          <TirumiLogo size={18} wordClassName="text-[0.95rem] text-[#1F2A3B]" /> demo
        </p>
      </div>
    </div>
  );
};

export default DemoLogin;
