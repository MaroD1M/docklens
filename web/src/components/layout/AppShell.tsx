import { useCallback, useEffect, useState } from "react";
import { Outlet } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { CommandPalette } from "./CommandPalette";
import { ToastProvider } from "../ui/Toast";

export function AppShell() {
  const [navOpen, setNavOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const closeNav = useCallback(() => setNavOpen(false), []);
  const openNav = useCallback(() => setNavOpen(true), []);
  const closeCommand = useCallback(() => setCommandOpen(false), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <ToastProvider>
      <div className="app-bg" aria-hidden="true" />
      <div className="app-shell">
        <Sidebar open={navOpen} onClose={closeNav} />
        <div className="main-shell">
          <TopBar onMenu={openNav} navOpen={navOpen} />
          <main className="main-content">
            <Outlet />
          </main>
        </div>
      </div>
      <CommandPalette open={commandOpen} onClose={closeCommand} />
    </ToastProvider>
  );
}
