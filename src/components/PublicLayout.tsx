import React, { useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

export type PublicRoute =
  | '/'
  | '/features'
  | '/solutions'
  | '/how-it-works'
  | '/demo'
  | '/contact'
  | '/login'
  | '/register';

interface PublicLayoutProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

export function PublicLayout({ currentPath, onNavigate, children }: PublicLayoutProps) {
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: { label: string; path: PublicRoute }[] = [
    { label: 'Features', path: '/features' },
    { label: 'Solutions', path: '/solutions' },
    { label: 'How It Works', path: '/how-it-works' },
    { label: 'Live Demo', path: '/demo' },
    { label: 'Contact', path: '/contact' },
  ];

  const handleNav = (path: string) => {
    setMobileOpen(false);
    onNavigate(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => handleNav('/')}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            SupportFlow AI
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            {navItems.map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => handleNav(item.path)}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 border-b-2 ${
                  currentPath === item.path
                    ? 'text-slate-900 dark:text-white border-blue-600'
                    : 'border-transparent hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleNav(user ? '/dashboard' : '/demo')}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-slate-900 text-white dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? 'Open Dashboard' : 'Explore Demo'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            className="md:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-6 py-4 space-y-2">
            {navItems.map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => handleNav(item.path)}
                className="block w-full text-left py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                {item.label}
              </button>
            ))}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleNav('/login')}
                className="flex-1 py-2 text-sm font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => handleNav(user ? '/dashboard' : '/demo')}
                className="flex-1 py-2 text-sm font-semibold bg-slate-900 dark:bg-blue-600 text-white rounded-lg"
              >
                {user ? 'Dashboard' : 'Explore Demo'}
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="max-w-7xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="space-y-3">
            <div className="text-base font-bold text-slate-900 dark:text-white">
              SupportFlow AI
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Portfolio demonstration of a text-based AI customer support, CRM, ticketing, and workflow automation platform.
            </p>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Platform</div>
            <div className="flex flex-col items-start gap-2 text-sm text-slate-600 dark:text-slate-400">
              <button type="button" onClick={() => handleNav('/features')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Features</button>
              <button type="button" onClick={() => handleNav('/solutions')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Solutions</button>
              <button type="button" onClick={() => handleNav('/how-it-works')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">How It Works</button>
              <button type="button" onClick={() => handleNav('/demo')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Live Demo</button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Workspace & Contact</div>
            <div className="flex flex-col items-start gap-2 text-sm text-slate-600 dark:text-slate-400">
              <button type="button" onClick={() => handleNav('/login')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Log In</button>
              <button type="button" onClick={() => handleNav('/register')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Create Workspace</button>
              <button type="button" onClick={() => handleNav('/contact')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">Contact Us</button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Portfolio Scope</div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Interactive demonstration project featuring sample customer records and live AI workflow capabilities.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-500">
              Languages: English, Spanish, French, German
            </p>
          </div>
        </div>
        <div className="border-t border-slate-200 dark:border-slate-800 py-5 px-6 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>SupportFlow AI · Portfolio Demonstration Project</span>
          <span>Text-based AI customer operations platform.</span>
        </div>
      </footer>
    </div>
  );
}
