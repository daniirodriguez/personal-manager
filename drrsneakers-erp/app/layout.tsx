import type { Metadata } from "next";
import { Inter } from "next/font/google"; // 1. IMPORTAMOS LA FUENTE
import "./globals.css";

import { AuthGuard } from "@/components/auth-guard"

// 2. CONFIGURAMOS LA FUENTE
const inter = Inter({ subsets: ["latin"] }); 

export const metadata: Metadata = {
  title: "drrsneakers ERP",
  description: "ERP para reventa de zapatillas",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        {/* Envolvemos toda la aplicación con el guardia */}
        <AuthGuard>
          {children}
        </AuthGuard>
      </body>
    </html>
  )
}
  return (
    <html lang="es" suppressHydrationWarning>
      {/* 3. AÑADIMOS inter.className AL BODY JUNTO CON antialiased */}
      <body className={`${inter.className} antialiased`}>
        {/* Aquí dentro probablemente tengas tu ThemeProvider o directamente los children */}
        {children}
      </body>
    </html>
  );
}