import type { Metadata } from "next";
import AppHeader from "@/components/AppHeader";
import AuthProvider, { AuthGate } from "@/components/AuthProvider";
import "@/styles/index.css";

export const metadata: Metadata = {
  title: "Sri Mariyamma Temple ERP",
  description:
    "Sri Mariyamma Temple management workspace for seva bookings and temple operations.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <div className="app-shell">
          <AuthProvider>
            <AppHeader />
            <AuthGate>{children}</AuthGate>
            <footer className="app-footer">
              <span>Sri Mariyamma Temple ERP</span>
              <span>Urwa, Mangaluru</span>
            </footer>
          </AuthProvider>
        </div>
      </body>
    </html>
  );
}
