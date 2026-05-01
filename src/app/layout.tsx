import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "QueueFlow - 智能排队优化系统",
  description: "基于人群压力建模的游客游玩路径优化系统",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased min-h-screen bg-gray-950 text-gray-100">
        {children}
      </body>
    </html>
  );
}